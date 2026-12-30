import {DomainError} from '../../server/collections.mjs';
import {phoneInfo,todayCL} from '../calculations.mjs';
import {templateText,reminderValues,upcomingMonthly} from '../monthly-template.mjs';

// Reserved fictional numbers. Upgrade existing browsers once without replacing edited contacts.
export async function prepareContacts(tx){
 await tx.exec('CREATE TABLE IF NOT EXISTS preview_manual(invoice text PRIMARY KEY, month text NOT NULL)');
 for(const [batch,pattern] of [
  ['manual-contacts','^qa-demo-0(1[7-9]|2[0-8]|4[1-9]|5[0-2])$'],
  ['overdue-contacts','^qa-demo-0(0[5-9]|1[0-5])$'] // 016 remains email-only for the correction tab.
 ]){
 const result=await tx.query("INSERT INTO preview_batches VALUES($1) ON CONFLICT DO NOTHING RETURNING id",[batch]);
 if(result.rows.length)await tx.query(`UPDATE clients SET whatsapp='+120255501'||right(id,2),delivery_method='both'
  WHERE id ~ $1 AND version=0
  AND delivery_method='email' AND coalesce(whatsapp,'')='' AND coalesce(phone,'')=''
  AND email=right(id,3)||'@example.invalid'`,[pattern]);
 }
}

const reviews=new Map();
export async function localReminder(db,{action,id,data}){
 return db.transaction(async tx=>{
  if((await tx.query('SELECT 1 FROM preview_manual WHERE invoice=$1',[id])).rows.length)return {status:'simulated'};
  const b=(await tx.query(`SELECT i.*,c.name,c.whatsapp,c.phone,c.active,c.lifecycle,c.admin_status,
   c.delivery_method,c.contact_review,c.version AS client_version FROM invoices i
   JOIN clients c ON i."clientId"=c.id WHERE i.id=$1`,[id])).rows[0];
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
  const month=todayCL().slice(0,7);
  const quota={used:(await tx.query('SELECT count(*)::int AS used FROM preview_manual WHERE month=$1',[month])).rows[0].used,limit:500};
  if(quota.used>=quota.limit)throw new DomainError('Cupo mensual agotado.',429);
  const values=reminderValues(b.name,b);
  const body=templateText.replace(/\{\{(\d)\}\}/g,(_,i)=>values[Number(i)-1]);
  const snapshot=JSON.stringify([b.clientId,b.version,b.client_version,phone.normalized,body]);
  if(action==='manualPreview'){
   const expires=Date.now()+300000,signature=crypto.randomUUID();
   reviews.set(id,{snapshot,signature,expires});
   return {to:phone.normalized,body,expires,signature,quota};
  }
  const review=reviews.get(id);
  if(action!=='manualSend'||data?.approved!==true||!review||review.snapshot!==snapshot||
     review.expires<=Date.now()||review.expires!==data.expires||review.signature!==data.signature)
   throw new DomainError('La revisión venció o cambió la ficha. Vuelve a revisar.',409);
  await tx.query('INSERT INTO preview_manual VALUES($1,$2)',[id,month]);
  reviews.delete(id);
  return {status:'simulated'};
 });
}
