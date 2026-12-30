import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import api from '../api/cobranza.mjs';
import {migrate} from '../server/migrations.mjs';
import {collectionMutation} from '../server/collections.mjs';
import {serviceMutation,evidenceData} from '../server/services.mjs';
import {movements} from '../server/movements.mjs';
import {pendingCases} from '../server/pending.mjs';
import {seed} from '../cobranza/preview/seed.mjs';
import {createHash} from '../cobranza/preview/platform.mjs';
import {createHash as nodeHash} from 'node:crypto';

test('Preview denies remote requests before touching database or messaging configuration',async()=>{
 const prev=process.env.VERCEL_ENV;
 try{
  process.env.VERCEL_ENV='preview';
  for(const action of ['manualSend','waReply','waMonthlyTemplate','payment','movements','session']){
   const res={setHeader(){},end(){}};
   await api({method:'POST',body:{action}},res);
   assert.equal(res.statusCode,403);
  }
 }finally{if(prev===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=prev}
});
test('Preview and server compute the same confirmation digest',async()=>{
 const s=JSON.stringify({note:'Prueba de conciliación',amount:25000});
 assert.equal(await createHash('sha256').update(s).digest('hex'),nodeHash('sha256').update(s).digest('hex'));
});
test('Persistent journals preserve settings, payments and separate issue histories without leaking contact data',async t=>{
 const db=new PGlite();t.after(()=>db.close());await migrate(db);
 await db.transaction(seed);
 const run=(action,data)=>collectionMutation(db,{action,data},'tester',{monthlyEnabled:true});
 const history=async(record='')=>(await movements(db,new URLSearchParams({record}))).rows;
 const old=(await db.query('SELECT * FROM invoices ORDER BY id')).rows;
 await run('settings',{renewal_amount:23000,renewal_tax_mode:'included'});
 await assert.rejects(run('settings',{renewal_amount:-1,renewal_tax_mode:'included'}));
 assert.deepEqual((await db.query('SELECT * FROM invoices ORDER BY id')).rows,old);
 const setting=(await history()).find(m=>m.action==='settings');
 assert.match(setting.before,/20000/);assert.match(setting.after,/23000/);
 const report={id:'demo-pago',reason:'Prueba controlada'};
 for(const status of ['approved','reversed'])await serviceMutation(db,{action:'service.review',data:{...report,status}},'tester');
 assert.equal((await db.query("SELECT paid FROM invoices WHERE id='ren-0'")).rows[0].paid,0);
 const ledger=await history(report.id);
 assert.ok(ledger.some(m=>m.action==='payment'&&m.after.includes('5000')));
 assert.ok(ledger.some(m=>m.action==='payment_reversed'&&m.before.includes('5000')));
 const row=(await pendingCases(db))[0];
 const input={record:row.id,version:0,issue:'Confirmar exoneración',reason:'Verificar contrato'};
 await run('monthlyAddIssue',input);
 await assert.rejects(run('monthlyAddIssue',input),/Otro usuario/);
 await assert.rejects(run('monthlyAddIssue',{...input,version:1}),/ya existe/);
 const now=(await pendingCases(db))[0];
 assert.equal(now.issues.length,3);
 const findings=now.issues.map(issue=>({issue,option:'',values:{}}));
 await run('monthlyFollowUp',{...input,version:1,team:'Comercial',owner:'Operador',stage:'Falta respaldo',due:'',
  draft:{mode:'',clientId:'',name:'Privado',phone:'123456789',cars:'',findings}});
 const rows=await history(row.id);
 assert.ok(rows.some(m=>m.before.includes('Sin asignar')&&m.after.includes('Falta respaldo')&&m.actor==='tester'));
 assert.doesNotMatch(JSON.stringify(rows),/Privado|123456789/);
 await assert.rejects(run('monthlyResolve',{record:row.id,version:2,team:'Comercial',owner:'QA',reason:'Cierre bloqueado',approved:true,decision:{mode:'link',clientId:'demo-0'},findings}));
 assert.equal((await pendingCases(db))[0].review_version,2);
 await run('note',{clientId:'demo-0',type:'note',reason:'Contacto privado@example.invalid',date:'2025-01-01'});
 assert.doesNotMatch(JSON.stringify(await history()),/privado@/);
});

test('Catalog preserves limits on rejection, and the journal exposes neither credentials nor client snapshots',async t=>{
 const db=new PGlite();t.after(()=>db.close());await migrate(db);
 const change={id:'service-1',active:true,version:0,min_price:10000,max_price:30000,reason:'Cambio revisado'};
 const update=data=>serviceMutation(db,{action:'service.catalog',data},'tester');
 await assert.rejects(update({...change,min_price:40000}),/mínimo/);
 await update(change);
 await assert.rejects(update(change),/actualiza/);
 const client={id:'qa',name:'Cliente ficticio',delivery_method:'email',email:'demo@example.invalid',phone:'',cars:'1',active:1,notes:'Observación privada'};
 await collectionMutation(db,{action:'client',data:client},'tester');
 await collectionMutation(db,{action:'note',data:{clientId:'qa',type:'note',reason:'token de ejemplo oculto',date:'2025-01-01'}},'tester');
 const events=await db.query('SELECT reason,payload FROM customer_events');
 assert.doesNotMatch(JSON.stringify(events.rows),/Observación privada|ejemplo oculto|Cliente ficticio/);
 const items=await movements(db,new URLSearchParams());
 assert.match(items.rows.find(m=>m.module==='Precios').after,/30000/);
});

test('Original manual reminder uses dummy contacts, requires current approval and records only a local simulation',async t=>{
 const {expandDemo}=await import('../cobranza/preview/seed.mjs');
 const {prepareContacts,localReminder}=await import('../cobranza/preview/manual.mjs');
 const db=new PGlite();t.after(()=>db.close());await migrate(db);
 await db.transaction(async tx=>{await seed(tx);await expandDemo(tx);await prepareContacts(tx)});
 await db.transaction(prepareContacts);
 const late=(await db.query("SELECT id,whatsapp,delivery_method FROM clients WHERE name LIKE 'Demo Mora %' ORDER BY id")).rows;
 assert.equal(late.length,12);
 assert.equal(late.filter(c=>c.delivery_method==='both'&&/^\+120255501\d{2}$/.test(c.whatsapp)).length,11);
 assert.equal(late.at(-1).delivery_method,'email');
 assert.equal(new Set(late.map(c=>c.whatsapp)).size,12);
 const id='qa-charge-041';
 const review=()=>localReminder(db,{action:'manualPreview',id});
 const send=data=>localReminder(db,{action:'manualSend',id,data});
 const first=await review();
 assert.equal(first.to,'+12025550141');
 assert.match(first.body,/Demo Pendiente 041/);
 await assert.rejects(send(first),/revisión/);
 await db.query('UPDATE clients SET version=version+1 WHERE id=$1',['qa-demo-041']);
 await assert.rejects(send({...first,approved:true}),/revisión/);
 const current=await review();
 assert.equal((await send({...current,approved:true})).status,'simulated');
 assert.equal((await review()).status,'simulated');
 assert.equal((await db.query('SELECT * FROM preview_manual')).rows.length,1);
 assert.equal((await db.query('SELECT * FROM whatsapp_test_reminders')).rows.length,0);
});

test('Approval preserves report evidence, rejects invalid files and never duplicates the receipt or payment',async t=>{
 const db=new PGlite();t.after(()=>db.close());await migrate(db);await db.transaction(seed);
 const pdf={name:'original.pdf',mime:'application/pdf',content:btoa('%PDF-1.4\noriginal')};
 const receipt={...pdf,name:'confirmacion.pdf',content:btoa('%PDF-1.4\nconfirmacion')};
 const id='qa-receipt';
 const report=()=>serviceMutation(db,{action:'service.report',data:{id,target_kind:'invoice',target_id:'ren-0',
  amount:3000,method:'transfer',paid_on:'2025-01-01',reference:'QA-1',note:'',evidence:[pdf]}},'Operador');
 const review=(file,status='approved')=>serviceMutation(db,{action:'service.review',data:{id,status,reason:'Verificación de prueba',receipt:file}},'Revisor');
 const files=async()=> (await db.query('SELECT id FROM payment_evidence WHERE payment_id=$1',[id])).rows;
 await report();
 await assert.rejects(review({...receipt,content:btoa('incorrecto')}),/contenido/);
 await assert.rejects(review({...receipt,content:'A'.repeat(1000004)}));
 await assert.rejects(review(receipt,'rejected'),/al aprobar/);
 assert.equal((await files()).length,1);
 assert.equal((await db.query("SELECT paid FROM invoices WHERE id='ren-0'")).rows[0].paid,0);
 await review(receipt);await review(receipt);await report();
 await assert.rejects(review(pdf),/otra revisión/);
 const stored=await files();
 assert.equal(stored.length,2);
 assert.equal((await db.query("SELECT paid FROM invoices WHERE id='ren-0'")).rows[0].paid,3000);
 for(const row of stored)assert.deepEqual(await evidenceData(db,row.id),row.id.startsWith('receipt-')?receipt:pdf);
 await review(undefined,'reversed');
 assert.equal((await files()).length,2);
 assert.equal((await db.query("SELECT paid FROM invoices WHERE id='ren-0'")).rows[0].paid,0);
});
