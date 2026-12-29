import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {transaction} from './transactions.mjs';
import {DomainError} from './collections.mjs';
import {dispatch,monthlyQuota,reminderState} from './test-reminders.mjs';
import {phoneInfo} from '../cobranza/calculations.mjs';
import {templateName,templateText,reminderValues,upcomingMonthly} from '../cobranza/monthly-template.mjs';

export const manualEnabled=c=>Boolean(c.NODE_ENV==='production'&&!c.VERCEL_ENV&&
  c.HOSTGATOR_MANUAL_WHATSAPP==='true'&&c.WHATSAPP_ACCESS_TOKEN&&c.SESSION_SECRET?.length>=32);

export async function manualReminder(db,config,id,session,proof,transport=fetch){
  if(!manualEnabled(config)||!session)throw new DomainError('Envío manual deshabilitado.',403);
  const result=await transaction(db,async tx=>{
    await tx.query('LOCK TABLE whatsapp_test_reminders IN SHARE ROW EXCLUSIVE MODE');
    const state=await reminderState(tx,id);
    if(state.status!=='none')return {status:state.status};
    const b=(await tx.query(`SELECT i.*,c.name,c.whatsapp,c.phone,c.active,c.lifecycle,c.admin_status,
      c.delivery_method,c.contact_review,c.version AS client_version FROM invoices i
      JOIN clients c ON i."clientId"=c.id WHERE i.id=$1 FOR UPDATE OF i,c`,[id])).rows[0];
    if(!b?.active||b.lifecycle!=='active'||['DESACTIVADO','ELIMINADO','EXONERADO','AÑO COMPLETO'].includes(b.admin_status)||!upcomingMonthly(b))
      throw new DomainError('Se requiere un cliente activo y una mensualidad revisada con saldo y sin vencer.',409);
    if((await tx.query("SELECT 1 FROM reported_payments WHERE status='pending' AND ((target_kind='invoice' AND target_id=$1) OR (target_kind='advance' AND target_id=$2))",[id,b.clientId])).rows.length)
      throw new DomainError('Valida el pago pendiente antes de cobrar.',409);
    const phone=phoneInfo(b.whatsapp||b.phone);
    if(b.contact_review||!phone.valid||!['whatsapp','both'].includes(b.delivery_method))
      throw new DomainError('Revisa y guarda el número y el canal de contacto en la ficha.',409);
    const others=await tx.query('SELECT whatsapp,phone FROM clients WHERE id<>$1',[b.clientId]);
    if(others.rows.some(c=>[c.whatsapp,c.phone].some(n=>phoneInfo(n).normalized===phone.normalized)))
      throw new DomainError('Este teléfono figura en otra ficha. Revisa ambos contactos.',409);
    const quota=await monthlyQuota(tx);
    if(quota.used>=quota.limit)throw new DomainError('Cupo mensual agotado.',429);
    const values=reminderValues(b.name,b);
    const body=templateText.replace(/\{\{(\d)\}\}/g,(_,i)=>values[Number(i)-1]);
    const expires=proof?.expires??Date.now()+300000;
    const signature=createHmac('sha256',config.SESSION_SECRET).update(JSON.stringify([
      'manual',session,id,b.clientId,b.version,b.client_version,phone.normalized,templateName,body,expires
    ])).digest('hex');
    if(!proof)return {to:phone.normalized,body,expires,signature,quota};
    if(!proof.approved||expires<=Date.now()||proof.signature?.length!==64||
      !timingSafeEqual(Buffer.from(signature),Buffer.from(proof.signature)))
      throw new DomainError('La revisión venció o cambió la ficha. Vuelve a revisar.',409);
    const to=phone.normalized.slice(1),correlation=randomUUID();
    await tx.query(`INSERT INTO whatsapp_test_reminders(invoice_id,correlation,recipient,body,sent_at,quota_month,send_key)
      VALUES($1,$2,$3,$4,now(),date_trunc('month',now() AT TIME ZONE 'America/Santiago')::date,'')`,[id,correlation,to,body]);
    return {messaging_product:'whatsapp',to,biz_opaque_callback_data:correlation,type:'template',
      template:{name:templateName,language:{code:'es'},components:[{type:'body',parameters:values.map(text=>({type:'text',text}))}]}};
  });
  if(!result.biz_opaque_callback_data)return result;
  return dispatch(db,config.WHATSAPP_ACCESS_TOKEN,transport,result,result.biz_opaque_callback_data,id);
}
