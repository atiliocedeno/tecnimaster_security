import {safeReason} from './movements.mjs';
import {z} from 'zod';
import {createHash,randomUUID} from 'node:crypto';
import {datesFor,tax,todayCL} from '../cobranza/calculations.mjs';
import {issuePlan} from '../cobranza/review-rules.mjs';

const pesos=z.number().int().min(0).max(1_000_000_000);
const period=z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/);
const request=z.object({
 record:z.string().uuid(),clientId:z.string().min(1).max(100),mode:z.enum(['apply','waive','none']),
 reason:z.string().trim().min(5).max(2000),owner:z.string().trim().min(1).max(100),
 paidOn:z.string().max(10),reference:z.string().trim().max(200),total:pesos,
 lines:z.array(z.object({period,fee:pesos,pay:pesos,taxMode:z.enum(['included','exempt','existing'])}).strict()).max(24)
}).strict();
const confirmation=z.object({request,approved:z.literal(true),digest:z.string().length(64)}).strict();
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const source=`SELECT m.id,m.period,m.source_row,m.original,m.client_id,m.review_version,c.name,c.active,
 l.detail->'findings' AS findings FROM monthly_records m JOIN clients c ON c.id=m.client_id
 JOIN monthly_review_log l ON l.record_id=m.id AND l.revision=m.review_version
 WHERE m.resolved_at IS NOT NULL AND l.detail->>'stage'='Resuelto'
 AND NOT EXISTS(SELECT 1 FROM customer_events e WHERE e.id='finance-'||m.id)`;
export async function financialQueue(db){
 return (await db.query(source+' ORDER BY m.period DESC,m.source_row')).rows;
}
const indexOfMonth=s=>Number(s.slice(0,4))*12+Number(s.slice(5));
function validateEvidence(r,d,lines,ensure){
 const current=lines.find(l=>l.period===r.period);
 let span=false,waiver=false;
 for(const f of r.findings){
  const {code,options}=issuePlan(f.issue),x=f.values;
  if((code==='coverage'||code==='exempt')&&f.option===options[0]){
   span=true;
   const length=indexOfMonth(x.end)-indexOfMonth(x.start)+1;
   ensure(lines.length===length&&lines.every(l=>l.period>=x.start&&l.period<=x.end),'Usa exactamente los meses de vigencia confirmados.');
   if(code==='exempt')waiver=true;
   else ensure(lines.every(l=>l.after===0),'La cobertura confirmada debe dejar los meses cubiertos sin saldo.');
  }
  if(code==='partial'){
   ensure(lines.every(l=>l.pay>0),'Incluye solo los meses que reciben parte del abono.');
   ensure(d.total===Number(x.paid)&&(current?.pay??0)===Number(x.applied),'La distribución no coincide con el abono verificado.');
   span=true;
  }
  if(code==='balance')ensure(current?.after===Number(x.balance),'El saldo final debe coincidir con el saldo confirmado.');
  if(code==='payment'){
   ensure(current&&d.total===Number(x.paid),'El pago debe coincidir con el comprobante verificado.');
   if(f.option!==options[2])ensure(current.pay===d.total,'Aplica el pago al período revisado.');
   else span=true;
  }
  if(x.fee!==undefined&&current&&d.mode!=='waive')ensure(current.fee===Number(x.fee),'La tarifa debe coincidir con el monto confirmado.');
 }
 ensure((d.mode==='waive')===waiver,'La exoneración requiere una vigencia aprobada en el expediente.');
 ensure(span||(lines.length===1&&current),'La operación debe corresponder al período del expediente.');
}

// Called inside the same transaction for preview and confirmation. The browser never supplies the prior balance.
export async function monthlyFinance(tx,body,actor,{ensure,event,lockedClient}){
 const apply=body.action==='monthlyFinanceApply';
 const approval=apply?confirmation.parse(body.data):null;
 const d=approval?.request??request.parse(body.data);
 const c=await lockedClient(tx,d.clientId);
 const [r]=(await tx.query(source+' AND m.id=$1 AND m.client_id=$2 FOR UPDATE OF m',[d.record,c.id])).rows;
 ensure(r,'Expediente abierto, de otra ficha o ya regularizado. Actualiza la lista.',409);
 ensure((d.mode==='none')===(d.lines.length===0),'Revisa los períodos de la regularización.');
 ensure(d.mode==='none'||c.active===1,'No se generan movimientos en una ficha inactiva.');
 ensure(new Set(d.lines.map(l=>l.period)).size===d.lines.length,'Hay meses repetidos.');
 ensure(d.total===d.lines.reduce((n,l)=>n+l.pay,0),'La suma distribuida debe coincidir con el total del pago.');
 if(d.total){
  ensure(/^20\d\d-\d\d-\d\d$/.test(d.paidOn)&&Number.isFinite(Date.parse(d.paidOn))&&new Date(d.paidOn).toISOString().slice(0,10)===d.paidOn&&d.paidOn<=todayCL(),'Indica una fecha de pago válida que no sea futura.');
  ensure(d.reference.length>=3,'Indica la referencia del comprobante.');
  const existing=await tx.query(`SELECT 1 FROM payments p JOIN invoices i ON i.id=p.invoice_id
   WHERE i."clientId"=$1 AND lower(trim(p.reference))=lower($2) LIMIT 1`,[c.id,d.reference]);
  ensure(!existing.rows.length,'Esta referencia ya se registró para el cliente. Revisa su historial.',409);
 }else ensure(!d.reference&&!d.paidOn,'Quita los datos del comprobante cuando no hay pago.');
 const invoices=(await tx.query(`SELECT i.*,EXISTS(SELECT 1 FROM payments p WHERE p.invoice_id=i.id) AS has_payments FROM invoices i WHERE "clientId"=$1 AND kind='monthly' AND NOT voided ORDER BY id FOR UPDATE`,[c.id])).rows;
 const lines=d.lines.map(l=>{
  const matched=invoices.filter(i=>i.period===l.period),i=matched[0];
  ensure(matched.length<=1,'Existen varios cargos para '+l.period+'. Revisa la ficha.');
  ensure(d.mode==='waive'?l.fee===0&&l.pay===0:l.fee>0,'Revisa la tarifa y el pago de '+l.period+'.');
  const changed=!!i&&(i.amount!==l.fee||!!i.review||(d.mode==='waive'&&!i.lines?.[0]?.exonerated));
  if(i?.lines?.[0]?.exonerated&&i.amount===0)ensure(d.mode==='waive','El período ya está exonerado. Revisa la ficha antes de crear deuda.');
  if(changed)ensure(!i.has_payments,'Hay movimientos históricos para '+l.period+'. Revisa el cargo manualmente.');
  if(changed)ensure(!i.paid&&!i.document_ref&&!i.delivered_on&&i.delivery_status==='pending'&&i.tax_mode!=='mixed',
   'No se puede modificar un cargo con pagos, documento, entrega o tarifas mixtas en '+l.period+'.');
  ensure(l.taxMode!=='existing'||(i&&!changed&&!i.review),'Selecciona el IVA de la nueva tarifa.');
  ensure(!i||changed||i.tax_mode===l.taxMode||l.taxMode==='existing'||d.mode==='waive','El tratamiento de IVA difiere del cargo de '+l.period+'.');
  const before=i&&!i.review?i.amount-i.paid:0,after=l.fee-(i?.paid||0)-l.pay;
  ensure(after>=0,'El pago supera el saldo de '+l.period+'.');
  const dates=i?{due:i.due,grace_until:i.grace_until,suspension_on:i.suspension_on}:datesFor(c,l.period);
  ensure(!dates.suspension_on||dates.suspension_on>=dates.grace_until,'Revisa las fechas de suspensión y gracia.');
  return {...l,...dates,before,after,previousFee:i?.amount??null,alreadyPaid:i?.paid??0,invoiceId:i?.id??null,
   version:i?.version??null,review:!!i?.review,operation:!i?'Crear':changed?'Ajustar':'Conservar'};
 });
 if(lines.length)validateEvidence(r,d,lines,ensure);
 const plan={client:c.name,clientVersion:c.version,revision:r.review_version,period:r.period,row:r.source_row,lines,
  before:lines.reduce((n,l)=>n+l.before,0),after:lines.reduce((n,l)=>n+l.after,0),total:d.total};
 const key=await digest({d,plan});
 if(!apply)return {...plan,digest:key};
 ensure(key===approval.digest,'Cambió la vista previa. Revisa nuevamente los saldos.',409);
 const allocations=[];
 for(const l of lines){
  const invoiceId=l.invoiceId||randomUUID(),price=l.taxMode==='existing'?null:tax(l.fee,l.taxMode);
  const items=JSON.stringify([{exonerated:d.mode==='waive',label:d.mode==='waive'?'Mensualidad exonerada':'Mensualidad regularizada',price:l.fee,tax_mode:l.taxMode,...price}]);
  if(!l.invoiceId){
   await tx.query(`INSERT INTO invoices(id,"clientId",period,due,amount,paid,review,kind,issued_on,grace_until,suspension_on,tax_mode,tax_net,tax_iva,lines,dedupe_key,delivery_channel)
    VALUES($1,$2,$3,$4,$5,0,0,'monthly',$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [invoiceId,c.id,l.period,l.due,l.fee,todayCL(),l.grace_until,l.suspension_on,l.taxMode,price.net,price.iva,items,JSON.stringify([c.id,'monthly',l.period]),c.delivery_method]);
  }else if(l.operation==='Ajustar'){
   await tx.query('UPDATE invoices SET amount=$2,review=0,tax_mode=$3,tax_net=$4,tax_iva=$5,lines=$6,version=version+1 WHERE id=$1',
    [invoiceId,l.fee,l.taxMode,price.net,price.iva,items]);
  }
  if(l.operation==='Ajustar')await event(tx,c.id,'invoice_adjusted',d.reason,{before:invoices.find(i=>i.id===invoiceId),newAmount:l.fee,record:r.id},actor);
  if(l.operation==='Crear')await event(tx,c.id,'invoice_created',d.reason,{id:invoiceId,period:l.period,amount:l.fee,record:r.id},actor);
  const paymentId=l.pay?randomUUID():null;
  if(l.pay){
   await tx.query('INSERT INTO payments(id,invoice_id,amount,paid_on,reference,note,actor) VALUES($1,$2,$3,$4,$5,$6,$7)',
    [paymentId,invoiceId,l.pay,d.paidOn,d.reference,d.reason,actor]);
   await tx.query('UPDATE invoices SET paid=paid+$2,version=version+1 WHERE id=$1',[invoiceId,l.pay]);
   await event(tx,c.id,'payment',d.reason,{id:paymentId,invoiceId,amount:l.pay,before:{paid:l.alreadyPaid},after:{paid:l.alreadyPaid+l.pay},record:r.id},actor,d.paidOn);
  }
  allocations.push({invoiceId,paymentId,period:l.period,amount:l.pay});
 }
 if(r.findings.some(f=>issuePlan(f.issue).code==='coverage'&&f.values.start)&&d.total>0){
  await event(tx,c.id,'advance_payment',d.reason,{operationId:r.id,request:d,total:d.total,allocations:allocations.filter(a=>a.paymentId)},actor,d.paidOn);
 }
 await tx.query(`INSERT INTO customer_events(id,client_id,type,event_date,reason,payload,actor) VALUES($1,$2,'monthly_finance',$3,$4,$5,$6)`,
  ['finance-'+r.id,c.id,todayCL(),safeReason(d.reason),JSON.stringify({request:d,plan,allocations,digest:key}),actor]);
}
