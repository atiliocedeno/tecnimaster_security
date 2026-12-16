import {MonthlyPending} from './MonthlyPending';
import React,{useMemo,useState} from 'react';
import type {Client} from './logic';
import {monthlyBook} from './monthly-xlsx.mjs';
import {reviewMonthly,cleanName,inactiveLabel} from './monthly-review.mjs';
import './monthly-import.css';

type Book=Awaited<ReturnType<typeof monthlyBook>>;
type Source=Awaited<ReturnType<Book['read']>>;
type Props={clients:Client[];busy:boolean;save:(body:unknown)=>Promise<boolean>};
const clp=(n:number|null)=>n===null?'—':'$'+n.toLocaleString('es-CL');
const mask=(n:string)=>n?'•••• '+n.slice(-4):'Revisar teléfono';
export function MonthlyImport({clients,busy,save}:Props){
 const [filename,setFilename]=useState('');
 const [book,setBook]=useState<Book|null>(null),[period,setPeriod]=useState('');
 const [source,setSource]=useState<{current:Source;previous:Source;comparison:string}|null>(null);
 const [selected,select]=useState<number[]>([]),[filter,filterBy]=useState('all'),[query,search]=useState('');
 const [confirming,confirm]=useState(false),[ack,accept]=useState(false),[reading,read]=useState(false);
 const [error,fail]=useState(''),[notice,notify]=useState('');
 const {reviewed,absent}=useMemo(()=>reviewMonthly(source?.current??[],source?.previous??[],clients),[source,clients]);
 type Row=typeof reviewed[number];
 const fresh=(r:Row)=>!r.inactive&&!!source?.comparison&&!r.prior&&!r.existing;
 const selectedIds=new Set(selected);
 const groups:[string,string,(r:Row)=>boolean][]=[
  ['all','Todas',()=>true],['clear','Sin observaciones',r=>r.eligible&&!r.inactive&&!fresh(r)],
  ['inactive','Historial de bajas y suspensiones',r=>!!r.inactive],
  ['retired','Retirados',r=>r.inactive==='retired'],['suspended','Suspendidos',r=>r.inactive==='suspended'],
  ['pending','Baja pendiente',r=>r.inactive==='pending_retirement'],
  ['new','Posibles altas',fresh],['existing','Ya en Cobranza',r=>r.existing],
  ['duplicate','Duplicados en el archivo',r=>r.duplicate],['identity','Cruces de identidad',r=>r.identity||r.duplicate],['contact','Contactos por revisar',r=>r.contact],
  ['payment','Pagos por conciliar',r=>r.reconcile],['notice','Último aviso',r=>r.state==='ULTIMO AVISO'],
  ['other','Abonos y coberturas',r=>['ABONO','MES POR ADELANTADO','ANO COMPLETO'].includes(r.state)],
  ['blocked','Pendientes de revisión',r=>!r.eligible],['chosen','Seleccionadas',r=>selectedIds.has(r.line)]
 ];
 const chosen=reviewed.filter(r=>selectedIds.has(r.line));
 const inactiveCount=chosen.filter(r=>r.inactive&&r.eligible).length;
 const pendingCount=chosen.filter(r=>!r.eligible).length;
 const breakdown=(chosen.length-inactiveCount-pendingCount)+' activas · '+inactiveCount+' inactivas · '+pendingCount+' a revisión';
 const countLabel=chosen.length===1?'1 registro':chosen.length+' registros';
 const match=groups.find(g=>g[0]===filter)![2];
 const visible=confirming?chosen:reviewed.filter(r=>match(r)&&(!query.trim()||r.key.includes(cleanName(query))||String(r.line)===query.trim()));
 const locked=busy||reading;
 function reset(){
  setSource(null);select([]);confirm(false);accept(false);fail('');notify('');filterBy('all');search('');
 }
 const valid=reviewed.filter(r=>r.eligible);
 const selectable=visible.filter(r=>!selectedIds.has(r.line));
 function discard(){
  reset();setBook(null);setFilename('');setPeriod('');
 }
 async function open(file:File){
  discard();setFilename(file.name);read(true);
  try{
   const next=await monthlyBook(file);
   setBook(next);setPeriod(next.sheets[0].period);
  }catch(e){fail(e instanceof Error?e.message:'No se pudo abrir el Excel.');}
  finally{read(false);}
 }
 async function validate(){
  if(!book||locked)return;
  reset();read(true);
  try{
   const sheet=book.sheets.find((s:{period:string})=>s.period===period)!;
   const date=new Date(period+'-01T00:00:00Z');
   date.setUTCMonth(date.getUTCMonth()-1);
   const prev=book.sheets.find((s:{period:string})=>s.period===date.toISOString().slice(0,7));
   const current=await book.read(sheet);
   const previous=prev?await book.read(prev,true):[];
   setSource({current,previous,comparison:previous.length?prev!.period:''});
  }catch(e){fail(e instanceof Error?e.message:'No se pudo validar la hoja.');}
  finally{read(false);}
 }
 async function commit(){
  if(!confirming||!ack||locked||!chosen.length||chosen.length!==selected.length)return;
  const rows=chosen.map(({line,name,cars,phone,status,note,amount,total,originalAmount,originalTotal,vat,renewal,issues})=>
    ({line,name,cars,phone,status,note,amount,total,originalAmount,originalTotal,vat,renewal,issues}));
  const ok=await save({action:'monthlyArchive',data:{period,rows,approved:true}});
  accept(false);
  if(ok){discard();notify(filename+' · '+period+' · '+countLabel+' procesados. Se conservan las filas ya guardadas. Sin cargos, pagos ni mensajes.');}
  else fail('No se confirmó el lote. Revisa el aviso de Cobranza y actualiza antes de repetir.');
 }
 return <section className="tm-import" aria-label="Importar mensualidades desde Excel">
  <div className="mi-top">
   <h3>{confirming?'3. Confirmar importación':source?'2. Revisar registros':'1. Seleccionar y validar el Excel'}</h3>
   <a download="Plantilla_Carga_TecniMaster.xlsx" href={new URL('./Plantilla_Carga_TecniMaster.xlsx',import.meta.url).href}>Descargar plantilla</a>
  </div>
  <p>Usa un Excel con clientes o completa la plantilla desde la fila 2. Nombra la hoja con el mes y el año, por ejemplo MENSUALIDAD DICIEMBRE 2026.</p>
  <div className="mi-tools">
   <label className="mi-file">{filename?'Cambiar archivo':'Seleccionar archivo Excel'}<input type="file" accept=".xlsx" disabled={locked||confirming} onChange={e=>{
    const f=e.target.files?.[0];e.target.value='';if(f)void open(f);
   }}/></label>
   <span className="mi-name">{filename||'Formato .xlsx · Hasta 12 MB'}</span>
   {book&&<label>Hoja<select value={period} disabled={locked||confirming} onChange={e=>{reset();setPeriod(e.target.value);}}>
     {book.sheets.map((s:{period:string;label:string})=><option key={s.period} value={s.period}>{s.label}</option>)}</select></label>}
   {filename&&<button type="button" disabled={locked||confirming} onClick={discard}>Quitar archivo</button>}
   {!source&&<button type="button" className="primary" disabled={!book||locked} onClick={()=>void validate()}>Validar archivo</button>}
  </div>
  <p>La validación se realiza en tu navegador. Al confirmar, se conservan las filas seleccionadas. Los casos dudosos quedan en Pendientes de revisión sin crear fichas duplicadas, cargos, pagos ni mensajes.</p>
  {reading&&<p role="status">Leyendo Excel…</p>}
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {source&&<>
   <p>{reviewed.length} filas · {source.comparison?'Comparación con '+source.comparison:'Sin hoja del mes anterior. Solo se compara con Cobranza.'} · {clients.length} fichas en Cobranza</p>
   {!confirming&&<>
    <div className="mi-summary" role="status">
     <span><b>{valid.filter(r=>!r.inactive).length}</b> Para cartera activa</span>
     <span><b>{valid.filter(r=>r.inactive).length}</b> Para historial inactivo</span>
     <span><b>{reviewed.length-valid.length}</b> A revisión</span>
     <span><b>{reviewed.filter(r=>r.duplicate).length}</b> Con duplicados en la hoja</span>
     <span><b>{reviewed.filter(r=>r.existing).length}</b> Ya en Cobranza</span>
    </div>
    <div className="mi-tools">
     <label>Filtrar<select value={filter} onChange={e=>filterBy(e.target.value)}>{groups.map(([key,title,test])=><option key={key} value={key}>{title} ({reviewed.filter(test).length})</option>)}</select></label>
     <label>Buscar<input type="search" placeholder="Nombre o fila" value={query} onChange={e=>search(e.target.value)}/></label>
     <span>{visible.length} visibles</span>
    </div>
    <div className="mi-tools">
     <button type="button" disabled={locked||!selectable.length} onClick={()=>select([...selected,...selectable.map(r=>r.line)])}>
      {filter==='all'&&!query.trim()?'Seleccionar todo':'Seleccionar visibles'} ({selectable.length})
     </button>
     <button type="button" disabled={locked||!selectable.some(r=>r.eligible)} onClick={()=>select([...selected,...selectable.filter(r=>r.eligible).map(r=>r.line)])}>Añadir válidas visibles</button>
    <strong>{chosen.length} seleccionadas · {breakdown}</strong>
    </div>
    {valid.some(fresh)&&<p>La selección incluye las posibles altas válidas del filtro. Comprueba sus identidades antes de confirmar.</p>}
    <p>Los filtros pueden coincidir. PAGO requiere monto y total iguales y teléfono válido. Las bajas y suspensiones se conservan inactivas en Clientes retirados, con la nota de la columna I si está rotulada Nota. El estado ELIMINAR queda pendiente de confirmación. Los teléfonos inválidos quedan solo en el historial.</p>
    {!!absent.length&&<details><summary>{absent.length} del mes anterior sin coincidencia</summary>
     <p>Estas fichas no se eliminan ni se modifican.</p>{absent.map(r=><p key={r.line}>Fila {r.line} · {r.name} · {r.status||'Sin estado'}</p>)}</details>}
   </>}
   {confirming&&<h4>Revisión final · {countLabel} de {period} · {breakdown}</h4>}
   <div className="mi-scroll" key={String(confirming)+filter+query}>
    <table><thead><tr>{!confirming&&<th>Incluir</th>}<th>Fila</th><th>Cliente</th><th>Estado</th><th>Monto C</th><th>Total D</th><th>Revisión</th></tr></thead>
     <tbody>{visible.map(r=><tr key={r.line}>
      {!confirming&&<td><input type="checkbox" aria-label={'Seleccionar fila '+r.line} disabled={locked} checked={selectedIds.has(r.line)} onChange={e=>select(e.target.checked?[...selected,r.line]:selected.filter(n=>n!==r.line))}/></td>}
      <td>{r.line}</td><td>{r.name}<small>{mask(r.number)} · Autos {r.cars||'—'}</small></td>
      <td>{r.status||'Sin estado'}</td><td>{clp(r.amount)}</td><td>{clp(r.total)}</td>
      <td>{!r.eligible&&<strong>Pendiente de revisión · </strong>}{r.inactive&&<><strong>{inactiveLabel(r.inactive)}</strong>
       {!r.number&&<small>Contacto sin validar</small>}
       {r.note?<details><summary>Nota original</summary><p>{r.note}</p></details>:<small>Sin nota de salida</small>}</>}
       {r.issues.join(' · ')||r.inactive&&'Solo historial'||(fresh(r)?'Posible alta. Verifica la identidad.':'Sin observaciones')}
       {r.prior&&<small>Anterior · fila {r.prior.line} · {r.prior.name} · {r.prior.status||'Sin estado'} · {clp(r.prior.amount)}</small>}</td>
     </tr>)}</tbody>
    </table>{!visible.length&&<p>No hay filas para esta selección.</p>}
   </div>
   <div className="mi-tools">
    {confirming?<><label><input type="checkbox" checked={ack} disabled={locked} onChange={e=>accept(e.target.checked)}/> Apruebo guardar {countLabel} sin movimientos financieros ({breakdown}).</label>
      <button type="button" disabled={locked} onClick={()=>{confirm(false);accept(false);fail('');}}>Volver</button>
      <button type="button" className="primary" disabled={!ack||locked||!chosen.length||chosen.length!==selected.length} onClick={()=>void commit()}>Confirmar importación · {countLabel}</button></>:
     <><strong>{chosen.length} seleccionadas</strong><button type="button" disabled={locked||!selected.length} onClick={()=>select([])}>Quitar selección</button>
      <button type="button" className="primary" disabled={locked||!chosen.length} onClick={()=>{select(chosen.map(r=>r.line));confirm(true);accept(false);}}>Revisar selección</button></>}
   </div>
  </>}
  {!confirming&&<MonthlyPending clients={clients} busy={locked} save={save}/>}
 </section>;
}
