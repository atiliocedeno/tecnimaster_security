import {prepareContacts,localReminder} from './manual.mjs';
import {PGlite} from '@electric-sql/pglite';
import schema from '../../server/schema.sql?raw';
import collections from '../../server/migrations/001_collections.sql?raw';
import status from '../../server/migrations/002_client_status.sql?raw';
import services from '../../server/migrations/003_services.sql?raw';
import {collectionsData,collectionMutation,DomainError} from '../../server/collections.mjs';
import {seedServices,serviceData,serviceMutation,evidenceData} from '../../server/services.mjs';
import {financialQueue} from '../../server/monthly-finance.mjs';
import {pendingCases} from '../../server/pending.mjs';
import {movements} from '../../server/movements.mjs';
import {seed,expandDemo} from './seed.mjs';

let db;
const actor='Operador de prueba';
export async function start(){
 if(!navigator.locks)throw Error('Se requiere bloqueo de pestañas');
 await new Promise((resolve,reject)=>{
   navigator.locks.request('tm-preview-v1',{ifAvailable:true},async lock=>{
     if(!lock)throw Error('Otra pestaña está abierta');
     db=new PGlite('idb://tm-cobranzas-preview-v1');
     await db.transaction(async tx=>{
       if(!(await tx.query("SELECT to_regclass('public.collection_settings') AS ready")).rows[0].ready){
         for(const sql of [schema,collections,status,services])await tx.exec(sql);
         await seedServices(tx);
         await seed(tx);
       }
       await expandDemo(tx);
       await prepareContacts(tx);
     });
     resolve();
     // IndexedDB-backed PGlite requires a single writer for the lifetime of this page.
     await new Promise(()=>{});
   }).catch(reject);
 });
}

const respond=(data,status=200)=>Response.json(data,{status});
export async function localRequest(url,init={}){
 try{
  const params=new URL(url,location.origin).searchParams;
  if(!init.method||init.method==='GET'){
   switch(params.get('action')){
    case 'evidence':return respond(await evidenceData(db,params.get('id')));
    case 'services':return respond(await serviceData(db));
    case 'monthlyPending':return respond(await pendingCases(db));
    case 'monthlyFinance':return respond(await financialQueue(db));
    case 'movements':return respond(await movements(db,params));
    case null:return respond({...await collectionsData(db,{scope:params.get('scope')||'overview',clientId:params.get('clientId')||''}),
     messagingDisabled:true,monthlyEnabled:true,manualWhatsApp:true,waTestEnabled:false,testImportsEnabled:false});
   }
  }
  if(init.method==='POST'){
   const body=JSON.parse(init.body);
   if(body.action==='manualPreview'||body.action==='manualSend'){
    const result=await localReminder(db,body);
    if(body.action==='manualSend')await db.syncToFs();
    return respond(result);
   }
   if(['service.catalog','service.appointment','service.transition','service.review'].includes(body.action)||
     (body.action==='service.report'&&body.data?.method==='cash'&&body.data.evidence?.length===0)){
    await serviceMutation(db,body,actor);
    if(body.action==='service.review'&&body.data?.receipt)await db.syncToFs();
    return respond({ok:true});
   }
   if(['settings','client','vehicle','invoice','payment','advancePayment','reversePayment','adjustInvoice','voidInvoice',
    'note','document','retire','reactivate','departureDetail','monthlyAddIssue','monthlyFollowUp','monthlyResolve','monthlyArchive',
    'monthlyFinancePreview','monthlyFinanceApply'].includes(body.action)){
    const result=await collectionMutation(db,body,actor,{monthlyEnabled:true});
    return respond(body.action==='monthlyFinancePreview'?result:{ok:true});
   }
  }
  return respond({error:'Operación deshabilitada en la simulación local.'},403);
 }catch(e){
  return e instanceof DomainError?respond({error:e.message},e.status):
   respond({error:e.code==='23505'?'Registro duplicado. Revisa la referencia.':'Revisa los campos de la simulación.'},400);
 }
}
