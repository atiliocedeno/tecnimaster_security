import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../server/migrations.mjs';
import {conversation,replyInThread} from '../server/conversation.mjs';
import {sendReminder,applyStatuses,monthlyQuota} from '../server/test-reminders.mjs';

test('shared phone, exact sent text and duplicate replies retain invoice context',async()=>{
 const db=new PGlite();
 try{
  await migrate(db);
  await db.query("INSERT INTO clients(id,name,phone,cars,notes) VALUES('a','Uno','+56911112222','',''),('b','Dos','+56911112222','','')");
  await db.query(`INSERT INTO invoices(id,"clientId",period,due,amount) VALUES('bill','a','2026-10','2026-10-05',100)`);
  await sendReminder(db,{WHATSAPP_TEST_ENABLED:'true',WHATSAPP_TEST_ACCESS_TOKEN:'fixture',WHATSAPP_TEST_RECIPIENT:'56911112222'},'bill',async()=>Response.json({messages:[{id:'out'}]}),'Hola');
  const event={entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'1565326460317190'},messages:[{id:'in',timestamp:'1890000000',from:'56911112222',type:'text',text:{body:'Ya pagué'},context:{id:'out'}}]}}]}]};
  await applyStatuses(db,event);await applyStatuses(db,event);
  const result=await conversation(db,'a');
  assert.deepEqual(result.shared,['Dos']);
  assert.deepEqual(result.messages.map(m=>[m.body,m.invoice,m.handled]),[['[Prueba TecniMaster] Hola','bill',true],['Ya pagué','bill',false]]);
  assert.equal((await db.query("SELECT paid FROM invoices WHERE id='bill'")).rows[0].paid,0);
 }finally{await db.close();}
});

test('custom requests are idempotent and independent of the monthly reminder on one invoice',async()=>{
 const db=new PGlite();
 try{
  await migrate(db);
  await db.query("INSERT INTO clients(id,name,phone,cars,notes) VALUES('a','Uno','+56911112222','','')");
  await db.query(`INSERT INTO invoices(id,"clientId",period,due,amount) VALUES('bill','a','2099-12','2099-12-05',100)`);
  const config={WHATSAPP_TEST_ENABLED:'true',WHATSAPP_TEST_ACCESS_TOKEN:'fixture',WHATSAPP_TEST_RECIPIENT:'56911112222'};
  let calls=0;
  const transport=async()=>Response.json({messages:[{id:'out'+(++calls)}]});
  const monthly=()=>sendReminder(db,config,'bill',transport,undefined,true);
  const custom=key=>sendReminder(db,config,'bill',transport,'Hola '+key,false,key);
  await monthly();
  await Promise.all([custom('one'),custom('one')]);
  await custom('two');
  await applyStatuses(db,{entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'1565326460317190'},
   statuses:[{id:'out3',status:'failed'},{id:'out2',status:'read'}]}}]}]});
  assert.equal((await monthly()).wamid,'out1');
  assert.equal((await custom('one')).status,'read');
  assert.equal((await custom('two')).status,'failed');
  assert.equal(calls,3);
  assert.equal((await monthlyQuota(db)).used,1);
  const {messages}=await conversation(db,'a');
  assert.equal(messages.length,3);
  assert.equal(messages.find(m=>m.wamid==='out2').body,'[Prueba TecniMaster] Hola one');
 }finally{await db.close();}
});

test('thread replies require a recent inbound, matching invoice and one authorized contact',async()=>{
 const db=new PGlite();
 try{
  await migrate(db);
  await db.query("INSERT INTO clients(id,name,phone,cars,notes) VALUES('a','Uno','+56911112222','','')");
  await db.query(`INSERT INTO invoices(id,"clientId",period,due,amount) VALUES('bill','a','2026-10','2026-10-05',100)`);
  const config={WHATSAPP_TEST_ENABLED:'true',WHATSAPP_TEST_ACCESS_TOKEN:'fixture',WHATSAPP_TEST_RECIPIENT:'56911112222'};
  const data={invoice:'bill',text:'Hola',key:crypto.randomUUID()};
  let calls=0;
  const send=(cfg=config,input=data)=>replyInThread(db,cfg,'a',input,async()=>Response.json({messages:[{id:'out'+(++calls)}]}));
  await assert.rejects(send(),/plantilla/);
  await db.query("INSERT INTO whatsapp_inbound(wamid,phone,body,received_at) VALUES ('in','56911112222','Hola',now()-interval '24 hours')");
  await assert.rejects(send(),/plantilla/);
  await db.query("UPDATE whatsapp_inbound SET received_at=now()-interval '1 hour'");
  const thread=await conversation(db,'a',config);
  assert.ok(thread.remaining>82790&&thread.remaining<=82800);
  assert.equal(thread.invoice,'bill');
  await assert.rejects(send({...config,WHATSAPP_TEST_RECIPIENT:'56933334444'}),/autorizado/);
  await assert.rejects(send(config,{...data,invoice:'other'}),/cargo cambió/);
  assert.equal((await send()).status,'accepted');
  await send();
  await db.query("INSERT INTO clients(id,name,phone,cars,notes) VALUES('b','Dos','+56911112222','','')");
  await assert.rejects(send(),/compartido/);
  assert.equal(calls,1);
 }finally{await db.close();}
});
