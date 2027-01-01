import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {createHandler} from '../server/handler.mjs';
import {migrate} from '../server/migrations.mjs';
import {hashPassword} from '../server/auth.mjs';
import {randomUUID} from 'node:crypto';

test('production keeps monthly review and finance but blocks test fixtures and all outbound messaging',async t=>{
 const db=new PGlite();t.after(()=>db.close());await migrate(db);
 const password=randomUUID();
 const config={SESSION_SECRET:randomUUID(),COBRANZA_USERNAME:'QA',COBRANZA_PASSWORD_HASH:hashPassword(password),
  VERCEL_ENV:'production',COBRANZA_TEST_IMPORTS:'true',WHATSAPP_TEST_ENABLED:'true'};
 const handler=createHandler(db,config);
 const login=await handler(new Request('https://example.test/?action=login',{
  method:'POST',headers:{'X-Cobranza-Request':'1'},
  body:JSON.stringify({username:config.COBRANZA_USERNAME,password})}));
 assert.equal(login.status,200);
 const session=login.headers.get('set-cookie').split(';')[0];
 const request=(action,body)=>new Request('https://example.test/api/cobranza?action='+action,{
  method:body?'POST':'GET',headers:{cookie:session,'X-Cobranza-Request':'1','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 assert.equal((await createHandler(db,{...config,VERCEL_ENV:'preview'})(request('data'))).status,403);
 assert.equal((await handler(new Request('https://example.test/api/cobranza?action=monthlyPending'))).status,401);
 for(const action of ['waTestSend','waReply','waCustomSend','waMonthlyTemplate','demoLoad','importTest','import','monthlyContacts']){
  assert.equal((await handler(request('data',{action}))).status,403,action);
 }
 assert.equal((await handler(request('demoStatus'))).status,403);
 const data=await (await handler(request('data'))).json();
 assert.equal(data.testImportsEnabled,false);
 assert.equal(data.waTestEnabled,false);
 assert.equal(data.messagingDisabled,true);
 assert.equal(data.monthlyEnabled,true);
 const rows=[{line:2,name:'QA Example',cars:'1',phone:'+56911112222',amount:20000,total:20000,status:'PAGO'},
  {line:3,name:'QA Case',cars:'1',phone:'',amount:30000,total:10000,status:'ABONO'}];
 const archive={action:'monthlyArchive',data:{period:'2026-11',approved:true,rows}};
 for(let i=0;i<2;i++)assert.equal((await handler(request('data',archive))).status,200);
 assert.equal((await (await handler(request('monthlyPending'))).json()).length,1);
 assert.deepEqual(await (await handler(request('monthlyFinance'))).json(),[]);
 assert.equal((await db.query('SELECT * FROM clients')).rows.length,1);
 for(const table of ['invoices','payments','whatsapp_test_reminders'])assert.equal((await db.query('SELECT * FROM '+table)).rows.length,0);
});

import {execFileSync} from 'node:child_process';
import {productionStore} from '../server/db.mjs';

test('new store cannot read legacy public data or fall back to it when not initialized',async t=>{
 const db=new PGlite();t.after(()=>db.close());
 await db.exec("CREATE TABLE clients(id text); INSERT INTO clients VALUES ('demo-only')");
 const store=productionStore(db);
 await assert.rejects(store.query('SELECT * FROM clients'),/does not exist/);
 const sql=execFileSync(process.execPath,['scripts/production-schema.mjs'],{encoding:'utf8'});
 await db.exec(sql);
 await assert.rejects(db.exec(sql),/already exists/);
 assert.equal((await store.query('SELECT * FROM clients')).rows.length,0);
 assert.equal((await store.query('SELECT * FROM collection_migrations')).rows.length,3);
 assert.equal((await store.query('SELECT * FROM service_catalog')).rows.length,16);
 assert.equal((await db.query('SELECT id FROM clients')).rows[0].id,'demo-only');
 await store.transaction(async tx=>{
  assert.equal((await tx.query('SELECT current_schema() AS s')).rows[0].s,'tm_cobranza');
 });
 await migrate(store);
 assert.equal((await store.query('SELECT * FROM payments')).rows.length,0);
});
