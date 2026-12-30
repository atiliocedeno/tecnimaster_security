// Read the existing, transactional journals. No parallel table or historical backfill.
const sources=`
 SELECT 'clientes' AS source, id, client_id AS record, type AS action, actor, created_at, reason, payload FROM customer_events
 UNION ALL
 SELECT 'servicios',id,entity_id,action,actor,created_at,reason,payload FROM service_audit
 UNION ALL
 SELECT 'expedientes',record_id||':'||revision,record_id,'review',actor,created_at,detail->>'reason',
 jsonb_build_object('before',lag(detail) OVER (PARTITION BY record_id,coalesce(detail->>'issue','') ORDER BY revision),'after',detail)
 FROM monthly_review_log`;
// Snapshots never copy entire client records, attachments or unstructured notes.
export function journalSnapshot(value){
 if(!value||typeof value!=='object')return value;
 return Object.fromEntries(Object.entries(value).filter(([key])=>key==='id'||Object.hasOwn(labels,key)));
}
export function journalPayload(payload){
 const copy={...payload};
 for(const k of ['before','after'])if(k in copy)copy[k]=journalSnapshot(copy[k]);
 delete copy.evidence;
 return copy;
}
const labels={
 renewal_amount:'Importe CLP',renewal_tax_mode:'IVA',amount:'Importe',paid:'Pagado',total:'Total',
 price:'Precio',min_price:'Mínimo',max_price:'Máximo',active:'Activo',review:'Por revisar',voided:'Anulado',
 kind:'Tipo',period:'Período',status:'Estado',stage:'Estado',team:'Área',payment_day:'Día de pago',
 billing_mode:'Facturación',delivery_status:'Entrega',tax_mode:'IVA',due:'Vencimiento',scheduled_on:'Fecha',
 start_time:'Hora',lifecycle:'Situación',admin_status:'Clasificación',decision:'Decisión',balance:'Saldo',result:'Resultado'
};
export const safeReason=value=>{
 const s=String(value??'').trim();
 return /@|https?:|\d{7}|clave|password|token|contrase|secret|bearer|api[_ -]?key|[a-z\d_-]{24}|\+\d|\d[. -]\d{3}[. -]\d{3}/i.test(s)?'Dato reservado':s;
};
function describe(obj){
 if(typeof obj==='string')return safeReason(obj);
 return Object.entries(obj||{}).filter(([key])=>Object.hasOwn(labels,key))
  .map(([key,v])=>labels[key]+': '+(v==null?'Sin definir':typeof v==='boolean'?(v?'Sí':'No'):typeof v==='number'?v:safeReason(v))).join(' · ');
}
const modules={settings:'Renovaciones',payment:'Pagos',payment_reversed:'Pagos',advance_payment:'Pagos',
 monthly_finance:'Conciliación',review:'Expedientes','service.catalog':'Precios','service.review':'Pagos','service.report':'Pagos'};
function project(row){
 const p=row.payload||{}, action=row.action;
 let before=p.before,after=p.after??p;
 let record=row.record;
 if(row.source==='clientes')record=p.paymentId||p.id||p.invoiceId||p.before?.id||p.after?.id||p.operationId||record;
 if(action==='settings')record='default';
 if(action==='monthly_finance'){record=p.request?.record;before={balance:p.plan?.before};after={balance:p.plan?.after,total:p.plan?.total}}
 if(action==='review'){
  before??={stage:'Sin asignar'};
  const finding=after.draft?.findings?.find(f=>f.issue===after.issue);
  after={...after,...(finding?.option?{result:finding.option}:{})};
 }
 if(action==='invoice_adjusted')after={amount:p.newAmount};
 if(action==='invoice_voided')after={voided:true};
 if(action==='retired'||action==='reactivated'){before={active:action==='retired'};after={active:action!=='retired'}}
 const module=modules[action]||(row.source==='servicios'?'Servicios':action.startsWith('invoice')?'Cargos':'Clientes');
 const id=String(record||'');
 return {id:row.source+'-'+row.id,module,action,actor:row.actor,at:row.created_at,
  record:/^[a-z0-9_-]{1,100}$/i.test(id)||action==='settings'?id:'Registro reservado',
  issue:safeReason(after?.issue),reason:safeReason(row.reason),before:describe(before),after:describe(after)};
}
export async function movements(db,params){
 const page=Math.min(100000,Math.max(0,Number.parseInt(params.get('page'),10)||0));
 const record=(params.get('record')||'').trim().slice(0,100);
 const result=await db.query(`SELECT * FROM (${sources}) AS journal
  WHERE $1='' OR record=$1 OR id=$1 OR payload->>'id'=$1 OR payload->>'invoiceId'=$1
   OR payload->>'paymentId'=$1 OR payload->'before'->>'id'=$1 OR payload->'after'->>'id'=$1 OR payload->>'operationId'=$1 OR payload->'request'->>'record'=$1
  ORDER BY created_at DESC,source,id DESC LIMIT 26 OFFSET $2`,[record,page*25]);
 return {rows:result.rows.slice(0,25).map(project),more:result.rows.length>25};
}
