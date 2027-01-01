import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {createHandler} from '../server/handler.mjs';
import {migrate} from '../server/migrations.mjs';
import {hashPassword} from '../server/auth.mjs';
import {proxyAddress} from '../server/access.mjs';

test('only the configured local proxy supplies the source address',()=>{
 const req={socket:{remoteAddress:'127.0.0.1'},headers:{'x-tec-client-ip':'192.0.2.1'}};
 assert.equal(proxyAddress(req,false),'127.0.0.1');
 assert.equal(proxyAddress(req,true),'192.0.2.1');
 req.headers['x-tec-client-ip']='bad';
 assert.equal(proxyAddress(req,true),null);
 req.socket.remoteAddress='192.0.2.2';
 assert.equal(proxyAddress(req,true),'192.0.2.2');
});

test('single administrator access policy',async t=>{
 const db=new PGlite();
 t.after(()=>db.close());
 await migrate(db);
 await migrate(db);
 let now=1800000000000;
 t.mock.method(Date,'now',()=>now);
 const username='test',password=randomUUID();
 const config={COBRANZA_USERNAME:username,SESSION_SECRET:randomUUID(),COBRANZA_PASSWORD_HASH:hashPassword(password)};
 const handler=createHandler(db,config);
 const call=(action,cookie='',address='192.0.2.1',body)=>handler(new Request('https://example.test/?action='+action,{
   method:['session','data'].includes(action)?'GET':'POST',
   headers:{cookie,'X-Cobranza-Request':'1'},body:JSON.stringify(body)}),address);
 const login=(address,pass=password,name=username)=>call('login','',address,{username:name,password:pass});
 const token=async()=>{const r=await login();assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0]};
 await t.test('reads cannot keep a session alive and expired sessions cannot renew',async()=>{
  const c=await token();
  now+=840000;
  assert.equal((await call('session',c)).status,200);
  now+=60000;
  for(const a of ['session','activity','data'])assert.equal((await call(a,c)).status,401);
 });
 await t.test('confirmed activity respects the absolute eight-hour limit',async()=>{
  const c=await token(),end=now+28800000;
  while(now+840000<end){
   now+=840000;
   const r=await call('activity',c);
   assert.equal((await r.json()).idleUntil,Math.min(end,now+900000));
  }
  now=end;
  assert.equal((await call('activity',c)).status,401);
 });
 await t.test('logout revokes the server session',async()=>{
  const c=await token();
  assert.match((await call('logout',c)).headers.get('set-cookie'),/Max-Age=0/);
  assert.equal((await call('session',c)).status,401);
 });
 await t.test('successful logins reset failures and do not consume attempts',async()=>{
  for(let i=0;i<4;i++)assert.equal((await login(undefined,'wrong')).status,401);
  for(let i=0;i<11;i++)await token();
 });
 await t.test('parallel failures, reload, independent origin and exact retry time',async()=>{
  const results=await Promise.all(Array.from({length:5},()=>login(undefined,'wrong')));
  assert.deepEqual(results.map(r=>r.status).sort(),[401,401,401,401,429]);
  assert.equal((await login()).headers.get('retry-after'),'900');
  assert.equal((await login('192.0.2.2')).status,200);
  now+=899000;
  assert.equal((await (await call('session')).json()).retryAfter,1);
  assert.equal((await login()).status,429);
  now+=1000;
  await token();
 });
 await t.test('distributed failures cause a short account pause',async()=>{
  for(let i=1;i<=5;i++){
   const r=await login('192.0.2.'+i,'wrong',i%2?'unknown':username);
   assert.equal(r.status,i===5?429:401);
  }
  assert.equal((await login()).headers.get('retry-after'),'10');
  now+=10000;
  await token();
 });
});
