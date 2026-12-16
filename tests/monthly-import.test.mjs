import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../server/migrations.mjs';
import {collectionMutation} from '../server/collections.mjs';
import {reviewMonthly} from '../cobranza/monthly-review.mjs';
import {monthlyBook,checkRowCount} from '../cobranza/monthly-xlsx.mjs';

const row={line:2,name:'María QA',phone:'+56911112222',cars:'1',amount:12000,total:12000,status:'PAGO'};
const other={...row,line:3,name:'Segundo QA',phone:'+56911113333'};
test('separates changed names, missing contacts, historical records, duplicate phones and inconsistent totals',()=>{
 const {reviewed,absent}=reviewMonthly([
   {...row,name:'Otro nombre'},other,{...other,name:'Alias',line:4},
   {...other,name:'Falta',phone:'',line:5,total:null},
   {...row,line:6,name:'Histórico',phone:'+56911115555'},
   {...row,line:7,name:'Adelanto',phone:'+56911116666',status:'AÑO COMPLETO'}
 ],[row,{...other,name:'Baja',phone:'+56911114444'}],[{name:'  HISTORICO ',active:0}]);
 assert.equal(absent.length,1);
 assert.ok(reviewed[0].identity);
 assert.ok(reviewed[1].duplicate&&reviewed[2].duplicate);
 assert.ok(reviewed[3].contact&&reviewed[3].reconcile);
 assert.ok(reviewed[4].existing);
 assert.equal(reviewed.filter(r=>r.eligible).length,0);
 assert.ok(reviewMonthly([row],[row],[]).reviewed[0].eligible);
});
test('rejects invalid Excel and oversized files before preview',async()=>{
 await assert.rejects(monthlyBook(new File(['bad'],'a.xlsx')),/estándar/);
 await assert.rejects(monthlyBook({name:'a.xlsx',size:13000000}),/12 MB/);
});
test('approved test contacts only, no invoices or messages, atomic duplicate checks and safe retries',async()=>{
 const db=new PGlite();
 try{
  await migrate(db);
  const run=(rows,approved=true,testImportsEnabled=true)=>collectionMutation(db,{action:'monthlyContacts',data:{rows,approved,period:'2026-11'}},'tester',{testImportsEnabled});
  const count=async table=>(await db.query('SELECT count(*)::int n FROM '+table)).rows[0].n;
  await assert.rejects(run([row],true,false),/deshabilitadas/);
  await assert.rejects(run([row],false));
  await assert.rejects(run([{...row,status:'ABONO'}]));
  await assert.rejects(run([{...row,total:0}]),/revisión/);
  await assert.rejects(run([row,{...other,phone:'56 9 1111 2222'}]),/Coincidencia/);
  assert.equal(await count('clients'),0);
  assert.equal(await count('customer_events'),0);
  await run([row]);
  await assert.rejects(run([row]),/Coincidencia/);
  await assert.rejects(run([other,{...row,line:4,name:' MARIA qa ',phone:'+56911114444'}]),/Coincidencia/);
  await assert.rejects(run([{...other,line:2}]),/Coincidencia/);
  assert.equal(await count('clients'),1);
  assert.equal(await count('customer_events'),1);
  for(const table of ['invoices','payments','whatsapp_test_reminders'])assert.equal(await count(table),0);
 }finally{await db.close();}
});

test('empty templates explain how to add customers, oversized sheets have a separate error',()=>{
 const label='MENSUALIDAD DICIEMBRE 2026';
 assert.throws(()=>checkRowCount(0,label),/DICIEMBRE 2026.*vacía.*fila 2/);
 assert.doesNotThrow(()=>checkRowCount(1,label));
 assert.doesNotThrow(()=>checkRowCount(3000,label));
 assert.throws(()=>checkRowCount(3001,label),/3001 registros.*3.000/);
});
