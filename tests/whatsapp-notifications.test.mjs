import {randomUUID} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../server/migrations.mjs';
import {createHandler} from '../server/handler.mjs';
import {hashPassword} from '../server/auth.mjs';

test('opening notifications acknowledges only displayed messages and preserves pending work',async()=>{
 const db=new PGlite();
 try{
  await migrate(db);
  const password=randomUUID();
 const config={SESSION_SECRET:'x'.repeat(40),COBRANZA_PASSWORD_HASH:hashPassword(password),COBRANZA_USERNAME:'admin',WHATSAPP_TEST_ENABLED:'true'};
  const handler=createHandler(db,config);
 const login=await handler(new Request('https://example.test/?action=login',{
  method:'POST',headers:{'X-Cobranza-Request':'1'},
  body:JSON.stringify({username:config.COBRANZA_USERNAME,password})}));
 assert.equal(login.status,200);
 const session=login.headers.get('set-cookie').split(';')[0];
    const headers={cookie:session,'X-Cobranza-Request':'1','Content-Type':'application/json'};
  const list=async()=>{const r=await handler(new Request('http://localhost/?action=waPending',{headers}));assert.equal(r.status,200);return r.json();};
  const insert=id=>db.query("INSERT INTO whatsapp_inbound(wamid,phone,body,received_at) VALUES($1,'123','Mensaje',now())",[id]);
  await insert('first');
  const [{unseen}]=await list();
  await insert('next');
  const r=await handler(new Request('http://localhost/',{headers,method:'POST',body:JSON.stringify({action:'waNotificationsSeen',data:unseen})}));
  assert.equal(r.status,200);
  const [row]=await list();
  assert.deepEqual(row.unseen,['next']);
  assert.equal(row.pending,2);
 }finally{await db.close();}
});
