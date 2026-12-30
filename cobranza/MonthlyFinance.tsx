import {Dropdown} from './Dropdown';
import {request as apiRequest} from "./request";
import React,{useEffect,useState} from 'react';
import type {Invoice} from './logic';
import {todayCL,monthDay} from './calculations.mjs';
import {issuePlan,fieldNames} from './review-rules.mjs';
import './monthly-finance.css';

type RecordRow={id:string;period:string;source_row:number;name:string;client_id:string;active:number;
 original:{amount:number|null;total:number|null;status:string};findings:{issue:string;option:string;values:Record<string,string>}[]};
type Props={invoices:Invoice[];busy:boolean;save:(body:unknown)=>Promise<boolean>};
type Line={period:string;fee:string;pay:string;taxMode:string};
type Plan={digest:string;client:string;before:number;after:number;total:number;lines:{
 period:string;previousFee:number|null;fee:number;alreadyPaid:number;pay:number;operation:string;before:number;after:number;due:string;review:boolean;taxMode:string}[]};
const money=(n:number|null)=>n==null?'Sin dato':'$'+n.toLocaleString('es-CL');
const value=(s:string)=>/^\d{1,10}$/.test(s)?Number(s):NaN;
const nameOf=(r:RecordRow)=>r.name+' · '+r.period+' · fila '+r.source_row;
export function MonthlyFinance({invoices,busy,save}:Props){
 const [rows,list]=useState<RecordRow[]>([]),[selected,choose]=useState<RecordRow|null>(null);
 const [reload,refresh]=useState(0),[loading,wait]=useState(true),[error,fail]=useState(''),[message,notify]=useState('');
 useEffect(()=>{
  const c=new AbortController();wait(true);fail('');
  apiRequest('/api/cobranza?action=monthlyFinance',{signal:c.signal}).then(async res=>{
   const data=await res.json();if(!res.ok||!Array.isArray(data))throw Error();
   if(!c.signal.aborted)list(data);
  }).catch(()=>{if(!c.signal.aborted)fail('No se pudo consultar la bandeja financiera.')}).finally(()=>{if(!c.signal.aborted)wait(false)});
  return ()=>c.abort();
 },[reload,invoices]);
 return <details className="tm-reviews tm-finance">
  <summary>Regularización financiera {loading?'…':error?'':'('+rows.length+')'}</summary>
  <p>Solo expedientes cerrados pendientes de conciliación. Cada expediente admite una confirmación. Los movimientos aparecen en el historial del cliente.</p>
  {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  {selected?<Editor row={selected} invoices={invoices} busy={busy||loading||!!error} save={save} exit={msg=>{choose(null);notify(msg);refresh(n=>n+1)}}/>:
   <><button type="button" disabled={busy||loading} onClick={()=>refresh(n=>n+1)}>Actualizar bandeja financiera</button>
    {!error&&!loading&&!rows.length&&<p>Cuando cierres un expediente en Pendientes de revisión aparecerá aquí.</p>}
    {rows.map(r=><article key={r.id}><b>{nameOf(r)}</b>
     <p>Por conciliar · Mensualidad {money(r.original.amount)} · Total {money(r.original.total)} · Diferencia {money(r.original.total==null||r.original.amount==null?null:r.original.total-r.original.amount)}</p>
     <small>{r.findings.map(f=>f.issue).join(' · ')} · Expediente {r.id}</small>
     {rows.some(x=>x.id!==r.id&&x.client_id===r.client_id&&x.period===r.period)&&<p role="alert">Posible duplicado del mismo cliente y período. Contrasta ambos expedientes antes de confirmar.</p>}<p>{r.findings.map(f=>f.option).join(' · ')}</p>
     <button type="button" disabled={busy||loading||!!error} onClick={()=>{choose(r);notify('')}}>Revisar impacto · fila {r.source_row}</button></article>)}</>}
 </details>;
}

function Editor({row:r,invoices,busy,save,exit}:Props&{row:RecordRow;exit:(msg:string)=>void}){
 const span=r.findings.find(f=>f.values.start&&f.values.end);
 const waiver=!!span&&issuePlan(span.issue).code==='exempt';
 const multi=r.findings.some(f=>issuePlan(f.issue).code==='partial'||f.option==='Incluye otros conceptos');
 const fee=r.findings.find(f=>f.values.fee!==undefined)?.values.fee;
 const receipt=r.findings.find(f=>f.values.paid!==undefined)?.values;
 const existing=(period:string)=>invoices.find(i=>i.clientId===r.client_id&&i.period===period&&(i.kind||'monthly')==='monthly'&&!i.voided);
 function line(period:string):Line{
  const old=existing(period);
  return {period,fee:waiver?'0':String((period===r.period?fee:undefined)??old?.amount??r.original.amount??''),
   pay:waiver?'0':period===r.period?(receipt?.applied??receipt?.paid??'0'):'0',
   taxMode:waiver?'exempt':old?.tax_mode==='included'||old?.tax_mode==='exempt'?old.tax_mode:old&&!old.review?'existing':''};
 }
 const [lines,setLines]=useState<Line[]>(()=>{
  if(!span)return [line(receipt?.applied==='0'?'':r.period)];
  const result:Line[]=[];
  for(let i=0;i<24;i++){const p=monthDay(span.values.start,1,i).slice(0,7);if(p>span.values.end)break;result.push(line(p))}
  return result;
 });
 const [mode,setMode]=useState('');
 const [total,setTotal]=useState(receipt?.paid??'0'),[paidOn,date]=useState(''),[reference,ref]=useState('');
 const [reason,explain]=useState(''),[owner,assign]=useState(''),[dirty,mark]=useState(false);
 const [plan,show]=useState<Plan|null>(null),[error,fail]=useState(''),[waiting,wait]=useState(false),[approved,approve]=useState(false);
 const locked=waiting||busy,none=mode==='none',paying=!none&&value(total)>0;
 const allocated=lines.reduce((n,l)=>n+value(l.pay),0);
 function edit(){mark(true);show(null);approve(false);fail('')}
 function update(i:number,patch:Partial<Line>){setLines(lines.map((l,k)=>k===i?{...l,...patch}:l));edit()}
 useEffect(()=>{
  if(!dirty)return;
  function guard(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true}
  window.addEventListener('beforeunload',guard);return ()=>window.removeEventListener('beforeunload',guard);
 },[dirty]);
 const request={record:r.id,clientId:r.client_id,owner,reason,mode,total:none?0:value(total),paidOn:paying?paidOn:'',reference:paying?reference:'',
  lines:none?[]:lines.map(l=>({...l,fee:value(l.fee),pay:value(l.pay)}))};
 async function preview(){
  if(locked)return;
  fail('');show(null);approve(false);
  if(!mode)return fail('Selecciona la acción financiera.');
  if(!owner.trim()||reason.trim().length<5)return fail('Completa el responsable y el fundamento de al menos cinco caracteres.');
  if(!none&&lines.some(l=>!l.taxMode||!l.period||!Number.isInteger(value(l.fee))||!Number.isInteger(value(l.pay))))return fail('Completa cada período, el tratamiento de IVA y los importes en pesos enteros.');
  if(!none&&allocated!==value(total))return fail('Distribuye exactamente el total del comprobante.');
  wait(true);
  try{
   const res=await apiRequest('/api/cobranza',{method:'POST',headers:{'Content-Type':'application/json','X-Cobranza-Request':'1'},
    body:JSON.stringify({action:'monthlyFinancePreview',data:request})});
   const data=await res.json();if(!res.ok||!data.digest)throw Error(data.error||'No se pudo calcular el impacto.');
   show(data);
  }catch(e){fail((e as Error).message)}finally{wait(false)}
 }
 async function apply(){
  if(locked||!plan||!approved)return;
  wait(true);
  try{
   if(await save({action:'monthlyFinanceApply',data:{request,digest:plan.digest,approved:true}})){
    exit(none?'Expediente conciliado sin movimientos.':'Regularización registrada. Revisa el historial del cliente.');return;
   }
   fail('No se confirmó la operación. Revisa el aviso de Cobranza y actualiza la bandeja antes de reintentar.');
   show(null);approve(false);
  }finally{wait(false)}
 }
 return <section className="mi-resolution" data-review-dirty={dirty}>
  <button type="button" disabled={locked} onClick={()=>{if(!dirty||window.confirm('¿Descartar los cambios financieros sin guardar?'))exit('')}}>Volver a la bandeja financiera</button>
  <h3>{nameOf(r)}</h3>
  <p>Excel · {r.original.status} · Mensualidad {money(r.original.amount)} · Total {money(r.original.total)}</p>
  {r.findings.map(f=><p key={f.issue}><b>{f.issue}</b> · {f.option}{Object.entries(f.values).map(([k,v])=><span key={k}> · {fieldNames[k]} {['start','end'].includes(k)?v:money(Number(v))}</span>)}</p>)}
  {span&&<p>Vigencia confirmada · {span.values.start} a {span.values.end}. Se admiten hasta 24 meses por expediente.</p>}
  <fieldset disabled={locked} onChange={edit}>
   <legend>Impacto en mensualidades</legend>
   <label>Acción financiera<Dropdown value={mode} onChange={e=>setMode(e.target.value)}>
    <option value="">Selecciona una acción</option>
    {!!r.active&&(waiver?<option value="waive">Aplicar exoneración confirmada</option>:<option value="apply">Regularizar cargos y pagos</option>)}
    <option value="none">Sin movimientos · ya conciliado o solo administrativo</option></Dropdown></label>
   {!mode?<p>Elige cómo conciliar el expediente antes de calcular el impacto.</p>:none?<p>Se archivará la decisión financiera sin generar ni modificar cargos o pagos. Explica por qué corresponde.</p>:<>
    {r.original.status?.trim().toUpperCase()==='PAGO'&&!receipt&&<p role="alert">El Excel indica PAGO. Verifica el comprobante y los abonos registrados. Crear un cargo sin aplicar el pago puede dejar deuda pendiente.</p>}
    <p>Usa valores finales en pesos. Cada pago es un abono adicional al ya registrado. La tarifa se corrige solo para el mes indicado.</p>
    {!waiver&&<div className="mi-tools"><label>Total del nuevo pago<input type="number" min="0" value={total} onChange={e=>setTotal(e.target.value)}/></label>
     {paying&&<><label>Fecha de pago<input type="date" max={todayCL()} value={paidOn} onChange={e=>date(e.target.value)}/></label>
      <label>Referencia del comprobante<input value={reference} maxLength={200} onChange={e=>ref(e.target.value)}/></label></>}</div>}
    {span&&!waiver&&<button type="button" onClick={()=>{edit();let sum=0;setLines(lines.map(l=>{const pay=Math.max(0,(value(l.fee)||0)-(existing(l.period)?.paid||0));sum+=pay;return {...l,pay:String(pay)}}));setTotal(String(sum))}}>Calcular pago de los meses cubiertos</button>}
    {lines.map((l,i)=>{const old=existing(l.period);return <article key={i}>
     <b>{l.period||'Otro mes'}</b> · {old?'Cargo '+money(old.amount)+' · Pagado '+money(old.paid)+(old.review?' · En revisión':''):'Sin cargo registrado'}
     {!waiver&&<div className="mi-tools">
      {(i>0||receipt?.applied==='0')&&!span&&<label>Mes<input type="month" value={l.period} onChange={e=>update(i,line(e.target.value))}/></label>}
      <label>Tarifa final<input type="number" min="1" value={l.fee} onChange={e=>update(i,{fee:e.target.value})}/></label>
      <label>IVA<Dropdown value={l.taxMode} onChange={e=>update(i,{taxMode:e.target.value})}><option value="">Selecciona</option><option value="included">Incluido</option><option value="exempt">No afecto</option>
       {old&&!old.review&&<option value="existing">Conservar IVA del cargo</option>}</Dropdown></label>
      <label>Nuevo abono<input type="number" min="0" value={l.pay} onChange={e=>update(i,{pay:e.target.value})}/></label>
      {i>0&&!span&&<button type="button" onClick={()=>{edit();setLines(lines.filter((_,n)=>i!==n))}}>Quitar mes</button>}
     </div>}
    </article>})}
    {multi&&!span&&lines.length<24&&<button type="button" onClick={()=>{edit();setLines([...lines,line('')])}}>Agregar otro período</button>}
    {!waiver&&<p>Pago distribuido · {Number.isFinite(allocated)?money(allocated):'Revisa los importes'}</p>}
   </>}
   <label>Responsable financiero<input maxLength={100} value={owner} onChange={e=>assign(e.target.value)}/></label>
   <label>Fundamento y respaldo<textarea maxLength={2000} value={reason} onChange={e=>explain(e.target.value)}/></label>
   <button type="button" onClick={()=>void preview()}>Previsualizar impacto</button>
  </fieldset>
  {error&&<p role="alert">{error}</p>}
  {plan&&<article><h4>Confirmación · {plan.client}</h4>
   {none?<p>Archivar sin movimientos financieros.</p>:<>
    <p>Saldo confirmado de los períodos seleccionados · {money(plan.before)} → <b>{money(plan.after)}</b> · Pago nuevo {money(plan.total)}</p>
    {plan.lines.map(l=><p key={l.period}><b>{l.period} · {l.operation} cargo</b> · {money(l.previousFee)} → {money(l.fee)} · Vence {l.due}
     {l.review?' · Antes estaba por revisar, fuera del saldo confirmado':''} · Pagado {money(l.alreadyPaid)} · Abono {money(l.pay)} · Saldo {money(l.before)} → {money(l.after)}</p>)}
   </>}
   <label><input type="checkbox" checked={approved} disabled={locked} onChange={e=>approve(e.target.checked)}/> Revisé el respaldo y autorizo esta operación única para {plan.client}.</label>
   <button type="button" className="primary" disabled={!approved||locked} onClick={()=>void apply()}>{none?'Confirmar sin movimientos':'Aplicar regularización'}</button>
  </article>}
 </section>;
}
