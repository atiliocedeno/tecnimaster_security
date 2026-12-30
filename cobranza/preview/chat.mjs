import {upcomingMonthly,templateText,reminderValues} from '../monthly-template.mjs';
import {overdue,balance} from '../calculations.mjs';

export function reminders(clients,invoices,kind){
 const result=[];
 for(const c of clients){
  if(!c.active)continue;
  const bills=invoices.filter(i=>i.clientId===c.id&&!i.voided&&!i.review&&balance(i)>0);
  for(const i of bills){
   if(kind==='Mora'&&!(i.kind==='monthly'&&overdue(i)>0))continue;
   if(kind==='Mensualidad'&&!upcomingMonthly(i))continue;
   if(kind==='Renovación'&&i.kind!=='renewal')continue;
   const values=reminderValues(c.name,i);
   const [,period,amount,date]=values;
   const text=kind==='Mensualidad'?templateText.replace(/\{\{([1-4])\}\}/g,(_,k)=>values[Number(k)-1]):
    kind==='Mora'?'Hola, '+c.name+'. Tu mensualidad de '+period+' venció el '+date+'. El saldo pendiente es '+amount+'. Si ya pagaste, avísanos para revisarlo. Gracias, TecniMaster.':
    'Hola, '+c.name+'. Te recordamos la renovación anual de TecniMaster de '+period+'. Saldo pendiente de '+amount+' con vencimiento el '+date+'.';
   result.push({client:c.id,name:c.name,invoice:i.id,period,amount,text,kind});
  }
 }
 return result;
}

// No phone numbers, URLs, provider credentials or network transport.
export async function chat(db,command={type:'list'}){
 return db.transaction(async tx=>{
  await tx.exec(`CREATE TABLE IF NOT EXISTS preview_chat(
   seq SERIAL PRIMARY KEY,client TEXT NOT NULL REFERENCES clients(id), invoice TEXT,
   kind TEXT NOT NULL, body TEXT NOT NULL, state TEXT NOT NULL, created TIMESTAMPTZ DEFAULT now())`);
  if(command.type==='confirm'){
   const {items,approved}=command;
   if(approved!==true||!items.length||new Set(items.map(x=>x.invoice)).size!==items.length)throw Error('Revisa la selección.');
   const clients=(await tx.query('SELECT id,name,active FROM clients')).rows;
   const invoices=(await tx.query('SELECT * FROM invoices')).rows;
   const kind=items[0].kind;
   if(!['Mensualidad','Mora','Renovación'].includes(kind))throw Error('Tipo inválido');
   const valid=reminders(clients,invoices,kind);
   for(const item of items){
    if(!valid.some(x=>x.invoice===item.invoice&&x.client===item.client&&item.kind===kind&&x.text===item.text))
     throw Error('El saldo o la ficha cambió. Revisa la selección.');
    await tx.query("INSERT INTO preview_chat(client,invoice,kind,body,state) VALUES($1,$2,$3,$4,'Enviado')",
     [item.client,item.invoice,kind,item.text]);
   }
  }else if(command.type==='status'){
   const allowed={Entregado:'Enviado',Fallido:'Enviado','Leído':'Entregado'};
   if(!Object.hasOwn(allowed,command.state))throw Error('Estado inválido');
   const r=await tx.query('UPDATE preview_chat SET state=$1 WHERE seq=$2 AND state=$3 RETURNING seq',
    [command.state,command.seq,allowed[command.state]]);
   if(!r.rows.length)throw Error('El estado ya cambió.');
  }else if(command.type==='reply'){
   const body=command.body.trim();
   if(!body||body.length>500)throw Error('Revisa el texto de la respuesta.');
   const r=await tx.query(`INSERT INTO preview_chat(client,kind,body,state)
    SELECT $1,'Cliente',$2,'Recibido' WHERE EXISTS
    (SELECT 1 FROM preview_chat WHERE client=$1 AND state IN ('Entregado','Leído')) RETURNING seq`,[command.client,body]);
   if(!r.rows.length)throw Error('Primero simula la entrega.');
  }else if(command.type!=='list')throw Error('Acción inválida.');
  return (await tx.query('SELECT seq,client,kind,body,state,created FROM preview_chat ORDER BY seq')).rows;
 });
}
