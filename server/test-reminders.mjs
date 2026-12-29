import {transaction} from './transactions.mjs';
import {randomUUID} from 'node:crypto';
import {phoneInfo} from '../cobranza/calculations.mjs';
import {DomainError} from './collections.mjs';

import {templateText,templateName,upcomingMonthly,reminderValues} from '../cobranza/monthly-template.mjs';

const sender = '1565326460317190';
const ranks = {sent: 2, failed: 3, delivered: 4, read: 5};
const monthlyLimit = 500;
const monthInChile = "date_trunc('month', now() AT TIME ZONE 'America/Santiago')::date";

export async function monthlyQuota(db) {
  const result = await db.query(`SELECT (
    (SELECT count(*) FROM whatsapp_test_reminders WHERE quota_month=${monthInChile} AND status<>'rejected') +
    (SELECT count(*) FROM whatsapp_failed_attempts WHERE quota_month=${monthInChile})
  )::int AS used`);
  return {used:result.rows[0].used, limit:monthlyLimit};
}
export function sandboxEnabled(config) {
  return config.WHATSAPP_TEST_ENABLED === 'true';
}
function metaError(error) {
  if (!error) return null;
  const code = Number.isSafeInteger(error.code) ? error.code : null;
  const description = [error.error_data?.details,error.message,error.title]
    .find(value=>typeof value==='string' && value.trim());
  if (code===null && !description) return null;
  return JSON.stringify({code,description:description?.trim().slice(0,600) || null});
}
export async function reminderState(db, id, key='') {
  const result = await db.query('SELECT status, wamid, meta_error FROM whatsapp_test_reminders WHERE invoice_id=$1 AND send_key=$2',[id,key]);
  if (!result.rows.length) return {status:'none'};
  const {status,wamid,meta_error}=result.rows[0];
  return meta_error ? {status,wamid,metaError:meta_error} : {status,wamid};
}
export async function sendReminder(db, config, id, transport=fetch, message, template=false, requestId) {
  if (!sandboxEnabled(config)) throw new DomainError('Prueba deshabilitada',403);
  const to = config.WHATSAPP_TEST_RECIPIENT;
  if (!/^[1-9]\d{7,14}$/.test(to ?? '') || !config.WHATSAPP_TEST_ACCESS_TOKEN)
    throw new DomainError('Falta configurar el destinatario autorizado o el token de prueba.',503);
  const bill = (await db.query('SELECT i.*,c.whatsapp,c.phone,c.name,c.active,c.delivery_method FROM invoices i JOIN clients c ON c.id=i."clientId" WHERE i.id=$1',[id])).rows[0];
  if(bill&&!bill.active)throw new DomainError('No se permiten mensajes a clientes inactivos.',403);
  const matchesRecipient = bill && phoneInfo(bill.whatsapp || bill.phone || '').normalized === '+' + to;
  const demo = bill && /^demo-full-v1-\d{3}$/.test(bill.clientId);
  if ((!matchesRecipient && (!demo || message !== undefined)) || bill.review || bill.voided || bill.amount<=bill.paid)
    throw new DomainError('Se requiere un cargo revisado con saldo y un destinatario autorizado para pruebas.',400);
  if (template && (!matchesRecipient || !bill.active || !['whatsapp','both'].includes(bill.delivery_method || 'whatsapp') || !upcomingMonthly(bill)))
    throw new DomainError('Elige una mensualidad vigente del destinatario autorizado para esta prueba.',400);
  const key = !template && message !== undefined ? (requestId ?? randomUUID()) : '';
  const correlation = randomUUID();
  const envelope={messaging_product:'whatsapp',to,biz_opaque_callback_data:correlation};
  const payload = template ? {...envelope,type:'template',template:{name:templateName,language:{code:'es'},
    components:[{type:'body',parameters:reminderValues(bill.name,bill).map(text=>({type:'text',text}))}]}} : {...envelope,type:'text',
    text:{body:message !== undefined ? '[Prueba TecniMaster] '+message : 'Prueba TecniMaster. Recordatorio de cobro ficticio del periodo '+bill.period+' por '+(bill.amount-bill.paid)+' CLP. No requiere pago.'}};
  const body=template ? templateText.replace(/\{\{(\d)\}\}/g,(_,n)=>payload.template.components[0].parameters[Number(n)-1].text) : payload.text.body;
  const reserved = await transaction(db,async tx=>{
    await tx.query('LOCK TABLE whatsapp_test_reminders IN SHARE ROW EXCLUSIVE MODE');
    if (!key) await tx.query(`INSERT INTO whatsapp_failed_attempts(correlation,invoice_id,wamid,quota_month,body,sent_at,meta_error)
      SELECT correlation,invoice_id,wamid,quota_month,body,sent_at,meta_error FROM whatsapp_test_reminders
      WHERE invoice_id=$1 AND send_key='' AND status='failed'`,[id]);
    const result=await tx.query(`INSERT INTO whatsapp_test_reminders(invoice_id,correlation,recipient,body,sent_at,quota_month,send_key)
      VALUES($1,$2,$3,$4,now(),CASE WHEN $5 THEN ${monthInChile} ELSE NULL END,$6)
      ON CONFLICT(invoice_id,send_key) DO UPDATE SET recipient=$3,body=$4,sent_at=now(),quota_month=excluded.quota_month,
        correlation=$2,wamid=NULL,status='pending',progress=0,meta_error=NULL
      WHERE whatsapp_test_reminders.send_key='' AND whatsapp_test_reminders.status IN ('rejected','failed') RETURNING invoice_id`,[id,correlation,to,body,template,key]);
    if(template && result.rows.length && (await monthlyQuota(tx)).used>monthlyLimit)
      throw new DomainError('Alcanzaste el tope mensual de 500 plantillas de WhatsApp.',429);
    return result;
  });
  if (!reserved.rows.length) return reminderState(db,id,key);
  return dispatch(db,config.WHATSAPP_TEST_ACCESS_TOKEN,transport,payload,correlation,id,key);
}
export async function dispatch(db,token,transport,payload,correlation,id,key=''){
  let response, result;
  try {
    response = await transport('https://graph.facebook.com/v25.0/'+sender+'/messages',{
      method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify(payload),signal:AbortSignal.timeout(15000)});
    result = await response.json();
  } catch { /* Delivery is uncertain. Only the webhook can confirm it. */ }
  const wamid = result?.messages?.[0]?.id;
  const status = response?.ok && typeof wamid==='string' ? 'accepted' :
    response?.status>=400 && response.status<500 && result?.error ? 'rejected' : 'unknown';
  await db.query('UPDATE whatsapp_test_reminders SET status=$2,wamid=$3,progress=1,meta_error=$4::jsonb WHERE correlation=$1 AND progress=0',[correlation,status,status==='accepted'?wamid:null,status==='rejected'?metaError(result.error):null]);
  return reminderState(db,id,key);
}
export async function applyStatuses(db,event) {
  for (const entry of event.entry) for (const change of entry.changes ?? []) {
    const value = change.value;
    if (change.field!=='messages' || value?.metadata?.phone_number_id!==sender) continue;
    for (const msg of value.messages ?? []) {
      if (!msg?.id || !/^[1-9]\d{7,14}$/.test(msg.from) || !/^\d{1,11}$/.test(String(msg.timestamp))) continue;
      const body=msg.text?.body ?? msg[msg.type]?.caption ?? ('Mensaje de tipo '+String(msg.type));
      await db.query('INSERT INTO whatsapp_inbound(wamid,phone,body,received_at,reply_to) VALUES($1,$2,$3,to_timestamp($4),$5) ON CONFLICT DO NOTHING',
        [msg.id,msg.from,body,Number(msg.timestamp),msg.context?.id ?? null]);
    }
    for (const item of value.statuses ?? []) {
      if (!Object.hasOwn(ranks,item.status) || typeof item.id!=='string') continue;
      await db.query('UPDATE whatsapp_test_reminders SET wamid=$1,status=$2,progress=$3,meta_error=$5::jsonb WHERE (wamid=$1 OR (wamid IS NULL AND correlation=$4)) AND (progress<$3 OR (progress=$3 AND meta_error IS NULL AND $5::jsonb IS NOT NULL))',
        [item.id,item.status,ranks[item.status],item.biz_opaque_callback_data ?? null,item.status==='failed'?metaError(item.errors?.[0]):null]);
    }
  }
}
