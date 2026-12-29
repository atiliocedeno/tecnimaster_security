import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../server/migrations.mjs';
import {manualReminder} from '../server/manual.mjs';
test('only reviewed, unchanged invoices can be sent once',async()=>{
 const db=new PGlite();
 try{
 await migrate(db);
 await db.exec(`INSERT INTO clients(id,name,phone,cars,notes,lifecycle) VALUES('c','Ficticio','+15555550123','','','active');
 INSERT INTO invoices(id,"clientId",period,due,amount) VALUES('i','c','2099-11','2099-11-30',15000);`);
 const config={NODE_ENV:'production',SESSION_SECRET:'x'.repeat(32),HOSTGATOR_MANUAL_WHATSAPP:'true',WHATSAPP_ACCESS_TOKEN:'fake'};
 const calls=[];
 const run=(proof,c=config)=>manualReminder(db,c,'i','session',proof,async(url,opt)=>{calls.push(JSON.parse(opt.body));return {ok:true,json:async()=>({messages:[{id:'mock'}]})}});
 await assert.rejects(run(null,{...config,VERCEL_ENV:'production'}));
 const preview=await run();
 assert.match(preview.body,/15.000/);
 await assert.rejects(run(preview));
 const proof={...preview,approved:true};
 await db.exec("UPDATE invoices SET amount=17000");
 await assert.rejects(run(proof));
 await db.exec("UPDATE clients SET contact_review=true");
 await assert.rejects(run());
 await db.exec("UPDATE clients SET contact_review=false");
 const next={...await run(),approved:true};
 assert.equal(calls.length,0);
 await Promise.all([run(next),run(next)]);
 assert.equal(calls.length,1);
 assert.equal(calls[0].to,'15555550123');
 assert.equal((await run()).status,'accepted');
 }finally{await db.close()}
});
