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

test('inactive records retain source context, departure and return without creating balances',async()=>{
 const db=new PGlite();
 try{
  await migrate(db);
  const rows=['ELIMINAR','DESACTIVADO','ELIMINADO','ELIMINADA'].map((status,i)=>({
   ...row,line:i+2,name:'Histórico '+i,phone:i===1?'inválido':'5691111222'+i,status,total:null,note:'Nota histórica '+i
  }));
  const {reviewed}=reviewMonthly(rows,[],[]);
  assert.ok(reviewed.every(r=>r.eligible&&r.inactive));
  assert.ok(reviewed[1].contact);
  const act=(action,data)=>collectionMutation(db,{action,data},'demo',{testImportsEnabled:true});
  const batch={rows,period:'2026-11',approved:true};
  await act('monthlyContacts',batch);
  const {rows:clients}=await db.query('SELECT * FROM clients ORDER BY name');
  assert.ok(clients.every(c=>!c.active));
  assert.deepEqual(clients.map(c=>c.lifecycle),['pending_retirement','suspended','retired','retired']);
  assert.equal(clients[1].phone,'');
  assert.equal(clients[0].notes,'Nota histórica 0');
  await assert.rejects(act('monthlyContacts',batch),/Coincidencia/);
  const clientId=clients[0].id;
  const change={clientId,version:0,date:'',category:'Precio',reason:'Tarifa mensual',improvement:'Revisar planes'};
  await act('departureDetail',change);
  await assert.rejects(act('departureDetail',change),/cambió/);
  assert.equal((await db.query('SELECT lifecycle FROM clients WHERE id=$1',[clientId])).rows[0].lifecycle,'retired');
  await act('reactivate',{clientId,version:1,date:'2026-01-01',reason:'Regresa al servicio'});
  const history=(await db.query('SELECT type,payload FROM customer_events WHERE client_id=$1 ORDER BY created_at',[clientId])).rows;
  assert.deepEqual(history.map(e=>e.type),['imported','departure_detail','reactivated']);
  assert.equal(history[0].payload.sourceNote,'Nota histórica 0');
  assert.equal(history[1].payload.departureDate,null);
  assert.equal(history[1].payload.improvement,'Revisar planes');
  assert.equal((await db.query("SELECT count(*)::int n FROM clients WHERE active=1")).rows[0].n,1);
  for(const table of ['invoices','payments','whatsapp_test_reminders'])assert.equal((await db.query('SELECT * FROM '+table)).rows.length,0);
 }finally{await db.close();}
});

test('full import retains flagged records, retries safely and links without changing existing contacts',async()=>{
 const db=new PGlite();
 try{
  await migrate(db);
  const act=(action,data)=>collectionMutation(db,{action,data},'demo',{testImportsEnabled:true});
  const rows=[
    {...row,note:'Cliente de prueba',vat:'2000',renewal:'',originalTotal:'12000',originalAmount:'12000'},
    {...other,phone:'sin teléfono',status:'ABONO',total:1000,note:'Revisar pago'},
    {...row,line:4,name:'Familiar',phone:'+56900005555'},
    {...row,line:5,name:'Otra persona',phone:'+56900005555'},
    {...row,line:6,name:'Tercero',phone:'+56900006666',status:'ELIMINADO',total:null},
    {...row,line:7,name:'Nombre anterior',phone:'+56900007777',issues:['Revisar identidad']}
  ];
  const data={approved:true,period:'2026-11',rows};
  const count=async table=>(await db.query('SELECT count(*)::int n FROM '+table)).rows[0].n;
  await assert.rejects(act('monthlyArchive',{...data,approved:false}));
  await act('monthlyArchive',data);
  await act('monthlyArchive',data);
  assert.equal(await count('monthly_records'),6);
  assert.equal(await count('clients'),2);
  assert.equal(await count('imports'),1);
  const {rows:pending}=await db.query('SELECT * FROM monthly_records WHERE client_id IS NULL ORDER BY source_row');
  assert.equal(pending.length,4);
  assert.equal(pending[0].original.note,'Revisar pago');
  assert.equal(pending[0].original.total,1000);
  assert.equal(pending[1].original.phone,pending[2].original.phone);
  await assert.rejects(act('monthlyArchive',{...data,rows:[{...other,line:8},{...row,total:123}]}),/diferentes/);
  assert.equal(await count('monthly_records'),6);
  const client=(await db.query('SELECT * FROM clients WHERE active=1')).rows[0];
  const link={version:0,team:'Atención al cliente',owner:'QA',
   findings:[{issue:'Nombre o teléfono repetido en la hoja',option:'Corresponde a ficha existente',values:{}}],record:pending[1].id,approved:true,reason:'Identidad verificada',decision:{mode:'link',clientId:client.id}};
  const identity={version:0,team:link.team,owner:link.owner,record:link.record,issue:link.findings[0].issue,
   stage:'Resuelta',due:'',reason:link.reason,draft:{...link.decision,name:'',phone:'',cars:'',findings:link.findings}};
  await assert.rejects(act('monthlyResolve',link),/cada observación/);
  await act('monthlyFollowUp',identity);
  link.version=1;
  await act('monthlyResolve',link);
  await assert.rejects(act('monthlyResolve',link),/resuelto/);
  assert.deepEqual((await db.query('SELECT * FROM clients WHERE active=1')).rows[0],client);
  const follow={issue:"Distribuir el abono por período",version:0,team:'Cobranza',owner:'QA',record:pending[0].id,stage:'Falta respaldo',due:'2026-12-20',reason:'Falta comprobante'};
  follow.draft={mode:'create',clientId:'',name:other.name,phone:other.phone,cars:'1',
   findings:pending[0].issues.map(issue=>({issue,option:issue.startsWith('Teléfono')?'Contacto corregido':'',values:{}}))};
  await assert.rejects(act('monthlyFollowUp',{...follow,draft:{...follow.draft,findings:[]}}),/borrador/);
  await act('monthlyFollowUp',follow);
  await assert.rejects(act('monthlyFollowUp',follow),/Otro usuario/);
  assert.equal(await count('clients'),2);
  assert.equal(await count('monthly_review_log'),3);
  const create={...link,version:1,findings:[
   {issue:'Teléfono ausente o inválido',option:'Contacto corregido',values:{}},
   {issue:'Distribuir el abono por período',option:'Abono aplicado al período',values:{paid:'1000',applied:'1000'}}],record:pending[0].id,decision:{mode:'create',name:other.name,phone:row.phone,cars:'1'}};
  const partial={...follow,version:1,stage:'Resuelta',draft:{...follow.draft,mode:'',phone:'',findings:create.findings}};
  await act('monthlyFollowUp',partial);
  await assert.rejects(act('monthlyResolve',{...create,version:2}),/cada observación/);
  const contact={...partial,team:'Atención al cliente',owner:'Ana',issue:create.findings[0].issue,version:2,draft:{...follow.draft,findings:create.findings}};
  await act('monthlyFollowUp',contact);
  create.version=3;
  await assert.rejects(act('monthlyResolve',create),/ficha cambió/);
  await act('monthlyFollowUp',{...contact,version:3,stage:'En revisión'});
  await assert.rejects(act('monthlyResolve',{...create,version:4}),/cada observación/);
  await act('monthlyFollowUp',{...contact,version:4});
  create.version=5;
  create.decision.phone=other.phone;
  await assert.rejects(act('monthlyResolve',{...create,version:0}),/Otro usuario/);
  await assert.rejects(act('monthlyResolve',{...create,findings:create.findings.slice(1)}),/todas/);
  await assert.rejects(act('monthlyResolve',{...create,owner:' '}));
  await assert.rejects(act('monthlyResolve',{...create,findings:create.findings.map(f=>({...f,option:'Listo'}))}),/resultado/);
  await assert.rejects(act('monthlyResolve',{...create,findings:[create.findings[0],{...create.findings[1],values:{paid:'500',applied:'500'}}]}),/resultado cambió/);
  await act('monthlyResolve',create);
  const history=(await db.query("SELECT payload FROM customer_events WHERE payload->'review'->>'decision'='create'")).rows[0].payload.reviewHistory;
  assert.equal(history.length,6);
  assert.deepEqual(history[0].detail.draft,follow.draft);
  assert.equal(history[0].actor,'demo');
  assert.equal(history[0].detail.reason,follow.reason);
  assert.deepEqual(history[5].detail.findings,create.findings);
  await act('monthlyArchive',data);
  assert.equal(await count('clients'),3);
  assert.equal((await db.query('SELECT original FROM monthly_records WHERE id=$1',[pending[0].id])).rows[0].original.phone,'sin teléfono');
  assert.equal((await db.query('SELECT id FROM monthly_records WHERE client_id IS NULL')).rows.length,2);
  for(const table of ['payments','invoices','whatsapp_test_reminders'])assert.equal(await count(table),0);
 }finally{await db.close();}
});

import {checkFinding} from '../cobranza/review-rules.mjs';
test('business review requires consistent payments, coverage and balances',()=>{
 const valid=(issue,option,values)=>!checkFinding(issue,{option,values},'create');
 const paid=(fee,paid)=>valid('Conciliar monto y total','Pago completo verificado',{fee,paid});
 assert.ok(paid('12000','12000'));
 assert.ok(!paid('12000','5000'));
 assert.ok(!paid('',''));
 assert.ok(!valid('Confirmar vigencia anual','Cobertura verificada',{start:'2026-11',end:'2026-10'}));
 assert.ok(!valid('Comprobar saldo y pagos posteriores','Regularizado',{balance:'1'}));
 assert.ok(valid('Comprobar saldo y pagos posteriores','Regularizado',{balance:'0'}));
 assert.ok(!valid('Distribuir el abono por período','Distribuido entre períodos',{paid:'100',applied:'101'}));
 assert.ok(!valid('Nombre o teléfono repetido en la hoja','Corresponde a ficha existente',{}));
});

import {openTasks} from '../cobranza/review-rules.mjs';
test('an imported row appears in each affected queue until its individual tasks are resolved',()=>{
 const issues=['Teléfono ausente o inválido','Distribuir el abono por período'];
 const row={issues,history:[]};
 const queues=()=>openTasks(row).map(t=>t.team);
 assert.deepEqual(queues(),['Atención al cliente','Cobranza']);
 row.history.unshift({detail:{issue:issues[1],team:'Cobranza',stage:'Resuelta'}});
 assert.deepEqual(queues(),['Atención al cliente']);
 row.history.unshift({detail:{issue:issues[0],team:'Administración',stage:'Derivado'}});
 assert.deepEqual(queues(),['Administración']);
 row.history.unshift({detail:{issue:issues[0],team:'Administración',stage:'Resuelta'}});
 assert.deepEqual(queues(),[]);
 row.history.unshift({detail:{issue:issues[1],team:'Cobranza',stage:'En revisión'}});
 assert.deepEqual(queues(),['Cobranza']);
});
