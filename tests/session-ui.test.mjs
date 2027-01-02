import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

const code=readFileSync(new URL('../cobranza/sessionControl.ts',import.meta.url),'utf8');
const js=ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {monitor,clock}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));

test('idle warning, explicit continuation, expiration and absolute limit',async t=>{
 const listeners=new Map();
 globalThis.window=globalThis.document={
  addEventListener:(key,fn)=>listeners.set(key,fn),
  removeEventListener:key=>listeners.delete(key)
 };
 globalThis.BroadcastChannel=undefined;
 let now=1800000000000,warning,expired=false,tick;
 t.mock.method(Date,'now',()=>now);
 t.mock.method(globalThis,'setInterval',fn=>{tick=fn;return 1});
 t.mock.method(globalThis,'clearInterval',()=>{});
 const state=()=>({serverTime:now,idleUntil:now+900000,expiresAt:now+28800000});
 const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json(state()));
 const start=data=>monitor(data,()=>expired=true,w=>warning=w,()=>{},()=>{});
 const c=start(state());
 now+=839999;tick();assert.equal(warning,null);
 now++;tick();assert.equal(clock(warning.seconds),'01:00');
 listeners.get('keydown')({isTrusted:true});
 assert.equal(fetch.mock.callCount(),0);
 await c.renew();
 assert.equal(fetch.mock.callCount(),1);
 assert.equal(warning,null);
 now+=900000;tick();assert.equal(expired,true);
 await c.renew();assert.equal(fetch.mock.callCount(),1);
 c.stop();assert.equal(listeners.size,0);
 expired=false;
 const last=start({...state(),expiresAt:now+45000,idleUntil:now+45000});
 assert.deepEqual(warning,{absolute:true,seconds:45});
 await last.renew();assert.equal(fetch.mock.callCount(),1);
 now+=45000;tick();assert.equal(expired,true);
 last.stop();
});
