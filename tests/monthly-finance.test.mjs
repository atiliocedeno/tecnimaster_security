import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {migrate} from '../server/migrations.mjs';
import {monthlyCell} from '../cobranza/monthly.mjs';
import {collectionsData,collectionMutation} from '../server/collections.mjs';
import {financialQueue} from '../server/monthly-finance.mjs';
const line=(period,fee,pay=0)=>({period,fee,pay,taxMode:'included'});
const start='2025-01';
async function fixture(t){
 const db=new PGlite();t.after(()=>db.close());await migrate(db);
 await db.query("INSERT INTO clients(id,name,phone,cars,notes) VALUES('qa','QA','', '', '')");
 let row=0;
 async function seed(findings=[]){
  const record=randomUUID();
  await db.query("INSERT INTO monthly_records(id,period,source_row,original,issues,imported_by,client_id,resolved_at,review_version) VALUES($1,$2,$3,'{}','[]','qa','qa',now(),1)",[record,start,++row]);
  await db.query("INSERT INTO monthly_review_log(record_id,revision,actor,detail) VALUES($1,1,'qa',$2)",[record,JSON.stringify({stage:'Resuelto',findings})]);
  return {record,clientId:'qa',mode:'apply',reason:'Respaldo QA',owner:'Ana',reference:'',paidOn:'',total:0,lines:[line(start,10000)]};
 }
 const act=(action,data)=>collectionMutation(db,{action,data},'qa',{testImportsEnabled:true});
 const preview=d=>act('monthlyFinancePreview',d);
 const apply=(request,p,approved=true)=>act('monthlyFinanceApply',{request,digest:p.digest,approved});
 const query=async sql=>(await db.query(sql)).rows;
 return {db,seed,act,preview,apply,query};
}
const payment=(total,reference='QA-001')=>({total,reference,paidOn:'2025-01-01'});

test('preview is read-only, authenticated feature gate, one confirmation and exact split',async t=>{
 const {db,seed,preview,apply,query}=await fixture(t);
 const d={...await seed([{issue:'Distribuir el abono por período',option:'Distribuido entre períodos',values:{paid:'12000',applied:'8000'}}]),
  ...payment(12000),lines:[line(start,10000,8000),line('2025-02',10000,4000)]};
 await assert.rejects(collectionMutation(db,{action:'monthlyFinancePreview',data:d},'qa'),/deshabilitada/);
 await assert.rejects(preview({...d,total:1}),/suma/);
 await assert.rejects(preview({...d,lines:[line(start,10000,7000),line('2025-02',10000,5000)]}),/distribución/);
 const p=await preview(d);
 assert.equal(p.before,0);assert.equal(p.after,8000);
 assert.equal((await query('select * from invoices')).length,0);
 await assert.rejects(apply(d,p,false));await assert.rejects(apply({...d,owner:'Otro'},p),/previa/);
 assert.equal((await financialQueue(db)).length,1);
 await apply(d,p);
 await assert.rejects(apply(d,p),/regularizado/);
 assert.equal((await financialQueue(db)).length,0);
 assert.deepEqual(await query('select paid from invoices order by period'),[{paid:8000},{paid:4000}]);
 assert.equal((await query('select * from payments')).length,2);
 assert.equal((await query('select * from whatsapp_test_reminders')).length,0);
 await assert.rejects(preview({...await seed(),...payment(500),lines:[line(start,10000,500)]}),/referencia/);
});
test('debt, tariff adjustment, stale balances, payment and readonly documented invoices',async t=>{
 const {db,seed,preview,apply,query}=await fixture(t);
 const d=await seed([{issue:'Comprobar saldo y pagos posteriores',option:'Saldo pendiente confirmado',values:{balance:'10000'}}]);
 await assert.rejects(preview({...d,lines:[line(start,9000)]}),/saldo final/);
 await apply(d,await preview(d));
 const adjust={...await seed(),lines:[line(start,11000)]};
 const p=await preview(adjust);assert.equal(p.lines[0].operation,'Ajustar');
 await db.query("UPDATE invoices SET document_ref='DOC'");
 await assert.rejects(apply(adjust,p),/documento/);
 await db.query("UPDATE invoices SET document_ref='',version=version+1");
 await assert.rejects(apply(adjust,p),/previa/);
 await apply(adjust,await preview(adjust));
 const pay={...await seed(),...payment(11000),lines:[line(start,11000,11000)]};
 await assert.rejects(preview({...pay,paidOn:'2099-01-01'}),/fecha/);
 await apply(pay,await preview(pay));
 assert.deepEqual(await query('select amount,paid from invoices'),[{amount:11000,paid:11000}]);
 await assert.rejects(preview({...await seed(),lines:[line(start,12000)]}),/históricos/);
});
test('annual coverage, waiver, administrative close and no partial writes',async t=>{
 const {db,seed,preview,apply,query}=await fixture(t);
 const d={...await seed([{issue:'Confirmar vigencia anual',option:'Cobertura verificada',values:{start,end:'2025-12'}}]),
  ...payment(120000),lines:Array.from({length:12},(_,i)=>line('2025-'+String(i+1).padStart(2,'0'),10000,10000))};
 await assert.rejects(preview({...d,lines:d.lines.slice(1),total:110000}),/vigencia/);
 const p=await preview(d);
 await db.exec("ALTER TABLE payments ADD CONSTRAINT simulate_failure CHECK(amount<>10000)");
 await assert.rejects(apply(d,p));
 assert.equal((await query('select * from invoices')).length,0);
 await db.exec('ALTER TABLE payments DROP CONSTRAINT simulate_failure');
 await apply(d,p);
 assert.equal((await query("select * from customer_events where type='advance_payment'")).length,1);
 assert.equal((await query('select * from payments')).length,12);
 const free={...await seed([{issue:'Confirmar exoneración',option:'Exoneración confirmada',values:{start:'2026-01',end:'2026-02'}}]),mode:'waive',lines:[line('2026-01',0),line('2026-02',0)]};
 await apply(free,await preview(free));
 assert.equal((await query('select * from invoices where amount=0')).length,2);
 const summary=await collectionsData(db,{scope:'overview'});
 assert.equal(monthlyCell(summary.invoices,'2026-01').label,'Exonerado');
 assert.equal(monthlyCell(summary.invoices,'2026-01').paid,0);
 const none={...await seed(),mode:'none',lines:[]};await apply(none,await preview(none));
 assert.equal((await query('select * from invoices')).length,14);
 assert.equal((await query('select * from payments')).length,12);
});

test('simultaneous confirmations leave one ledger entry and one payment',async t=>{
 const {seed,preview,apply,query}=await fixture(t);
 const d={...await seed([{issue:'Conciliar monto y total',option:'Pago completo verificado',values:{fee:'10000',paid:'10000'}}]),
  ...payment(10000),lines:[line(start,10000,10000)]};
 await assert.rejects(preview({...d,lines:[line(start,20000,10000)]}),/tarifa/);
 const p=await preview(d);
 const results=await Promise.allSettled([apply(d,p),apply(d,p)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal((await query("select * from customer_events where type='monthly_finance'")).length,1);
 assert.equal((await query('select * from payments')).length,1);
});
