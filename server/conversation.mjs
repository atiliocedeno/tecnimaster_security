import {phoneInfo} from '../cobranza/calculations.mjs';

import {DomainError} from './collections.mjs';
import {sandboxEnabled,sendReminder} from './test-reminders.mjs';

async function contact(db,id){

  const {rows:clients}=await db.query('SELECT id,name,phone,whatsapp,active,delivery_method FROM clients');
  const normalized=c=>phoneInfo(c.whatsapp||c.phone||'').normalized.replace(/^\+/,'');
  const client=clients.find(c=>c.id===id);
  const phone=client?normalized(client):'';

  const shared=clients.filter(c=>c.id!==id&&normalized(c)===phone).map(c=>c.name);
  return {phone,shared,client};
}

// Derive both the countdown and permission from the database clock, never the browser.
export async function replyOptions(db,id,config){
  const {phone,shared,client}=await contact(db,id);
  if(!phone)return {phone,shared:[],remaining:0,invoice:null,reason:'Cliente sin teléfono válido.'};
  const {rows:[window]}=await db.query(`
    SELECT greatest(0,floor(extract(epoch FROM (max(received_at) + interval '24 hours' - now()))))::int AS remaining
    FROM whatsapp_inbound WHERE phone=$1 AND received_at<=now()`,[phone]);
  const remaining=window.remaining;
  const blocked=reason=>({phone,shared,remaining,invoice:null,reason});
  if(!sandboxEnabled(config)||phone!==config.WHATSAPP_TEST_RECIPIENT)return blocked('Solo se puede responder al número autorizado de prueba.');
  if(shared.length)return blocked('El teléfono está compartido. Verifica el contacto antes de responder.');
  if(!client.active || !['whatsapp','both'].includes(client.delivery_method))return blocked('El cliente no tiene habilitado WhatsApp.');
  if(!remaining)return blocked('Usa una plantilla o espera un mensaje del cliente.');
  const {rows:[bill]}=await db.query(`
    SELECT id,period FROM invoices WHERE "clientId"=$1 AND NOT voided AND review=0 AND paid<amount
    AND NOT EXISTS (SELECT 1 FROM invoices WHERE "clientId"=$1 AND NOT voided AND review<>0)
    ORDER BY due,id LIMIT 1`,[id]);
  if(!bill)return blocked('Se necesita un cargo revisado con saldo.');
  return {phone,shared,remaining,invoice:bill.id,period:bill.period,reason:''};
}

export async function replyInThread(db,config,id,{invoice,text,key},transport=fetch){
  const options=await replyOptions(db,id,config);
  if(!options.invoice || options.invoice!==invoice)
    throw new DomainError(options.reason || 'El cargo cambió. Actualiza la conversación.',409);
  return sendReminder(db,config,invoice,transport,text,false,key);
}

export async function conversation(db,id,config={}){
  const options=await replyOptions(db,id,config);
  const {phone}=options;
  if(!phone)return {...options,messages:[]};
  const {rows:messages}=await db.query(`
    SELECT r.wamid, r.body,r.sent_at AS at,r.status,i.period,'out' AS direction,true AS handled,i.id AS invoice
    FROM whatsapp_test_reminders r JOIN invoices i ON i.id=r.invoice_id
    WHERE r.recipient=$1 OR (r.recipient IS NULL AND i."clientId"=$2)
    UNION ALL
    SELECT m.wamid,m.body,m.received_at,'received',i.period,'in',m.handled,i.id
    FROM whatsapp_inbound m LEFT JOIN whatsapp_test_reminders r ON r.wamid=m.reply_to AND (r.recipient=m.phone OR (r.recipient IS NULL AND r.invoice_id IN (SELECT id FROM invoices WHERE "clientId"=$2)))
    LEFT JOIN invoices i ON i.id=r.invoice_id WHERE m.phone=$1
    ORDER BY at NULLS FIRST,wamid`,[phone,id]);
  return {...options,messages};
}
