import React,{useEffect,useState} from 'react';
import type {Client} from './logic';
import {cleanName,inactiveKind,inactiveLabel} from './monthly-review.mjs';

type RecordRow={id:string;period:string;issues:string[];original:{
 line:number;name:string;phone:string;cars:string;note?:string;status:string;
 originalAmount?:string;originalTotal?:string;vat?:string;renewal?:string;
}};
type Props={clients:Client[];busy:boolean;save:(body:unknown)=>Promise<boolean>};

export function MonthlyPending({clients,busy,save}:Props){
 const [rows,setRows]=useState<RecordRow[]>([]),[revision,reload]=useState(0);
 const [error,fail]=useState(''),[message,notify]=useState(''),[query,search]=useState(''),[issue,filter]=useState('');
 const [selected,choose]=useState<RecordRow|null>(null);
 const [loading,setLoading]=useState(true);
 useEffect(()=>{
  const c=new AbortController();
  setLoading(true);fail('');
  fetch('/api/cobranza?action=monthlyPending',{signal:c.signal}).then(async res=>{
   const data=await res.json();
   if(!res.ok||!Array.isArray(data))throw Error();
   if(!c.signal.aborted)setRows(data);
  }).catch(()=>{if(!c.signal.aborted)fail('No se pudo actualizar la lista de pendientes.')})
    .finally(()=>{if(!c.signal.aborted)setLoading(false)});
  return ()=>c.abort();
 },[revision,clients]);
 const filtered=rows.filter(({period,original:r,issues})=>(!issue||issues.includes(issue))&&
  cleanName([r.name,r.phone,r.status,period,r.line].join(' ')).includes(cleanName(query)));
 return <details className="mi-pending">
  <summary>Pendientes de revisión {loading?'…':error?'':('('+rows.length+')')}</summary>
  <p>Son registros guardados del Excel. Puedes corregir el contacto o vincularlo a una ficha. El original queda en el historial y los pagos se concilian por separado.</p>
  {message&&<p role="status">{message}</p>}
  {error&&<p role="alert">{error}</p>}
  <div className="mi-tools">
   <label>Buscar registro<input type="search" placeholder="Nombre, período o fila" value={query} onChange={e=>search(e.target.value)}/></label>
   <label>Observación<select value={issue} onChange={e=>filter(e.target.value)}>
    <option value="">Todas</option>{Array.from(new Set(rows.flatMap(r=>r.issues))).sort().map(v=><option key={v}>{v}</option>)}
   </select></label>
   <button type="button" disabled={busy||loading} onClick={()=>reload(n=>n+1)}>Actualizar pendientes</button>
  </div>
  {selected&&<Resolution key={selected.id} row={selected} clients={clients} busy={busy||loading||!!error} save={save}
   close={()=>choose(null)} done={()=>{notify('Registro vinculado al historial. No se modificaron saldos.');choose(null);filter('');reload(n=>n+1);}}/>}
  {!selected&&!loading&&!error&&<div className="mi-scroll">
   <table><thead><tr><th>Período y fila</th><th>Nombre</th><th>Estado original</th><th>Observaciones</th><th>Acción</th></tr></thead>
    <tbody>{filtered.map(row=><tr key={row.id}><td>{row.period} · {row.original.line}</td><td>{row.original.name}</td>
     <td>{row.original.status||'Sin estado'}</td><td>{row.issues.join(' · ')}</td>
     <td><button type="button" disabled={busy} onClick={()=>{choose(row);notify('');}}>Revisar fila {row.original.line}</button></td></tr>)}</tbody>
   </table>{!filtered.length&&<p>No hay pendientes para esta selección.</p>}
  </div>}
 </details>;
}

function Resolution({row,clients,busy,save,close,done}:Props&{row:RecordRow;close:()=>void;done:()=>void}){
 const r=row.original;
 const [mode,change]=useState(''),[clientId,pick]=useState(''),[reason,explain]=useState('');
 const [name,setName]=useState(r.name),[phone,setPhone]=useState(r.phone),[cars,setCars]=useState(r.cars);
 const [approved,approve]=useState(false),[error,fail]=useState('');
 const kind=inactiveKind(r.status);
 async function resolve(){
  if(!approved||busy)return;
  const decision=mode==='link'?{mode,clientId}:{mode,name,phone,cars};
  const ok=await save({action:'monthlyResolve',data:{record:row.id,reason,approved:true,decision}});
  if(ok)done();else{approve(false);fail('No se confirmó la operación. Revisa el aviso de Cobranza.');}
 }
 return <section className="mi-resolution" onChange={e=>{if((e.target as HTMLInputElement).type!=='checkbox')approve(false)}}>
  <h4>{r.name} · {row.period} · fila {r.line}</h4>
  <p>{row.issues.join(' · ')}</p>
  <p>Estado {r.status||'sin registrar'} · Teléfono {r.phone||'sin registrar'} · Autos {r.cars||'—'}</p>
  <p>Monto {r.originalAmount||'—'} · Total {r.originalTotal||'—'} · IVA {r.vat||'—'} · Renovación {r.renewal||'—'}</p>
  <p>Nota original · {r.note||'Sin nota'}</p>
  <label>Decisión<select aria-label="Decisión" disabled={busy} value={mode} onChange={e=>change(e.target.value)}>
   <option value="">Selecciona una acción</option><option value="link">Vincular a ficha existente</option>
   <option value="create">Crear ficha {kind?inactiveLabel(kind).toLowerCase():'activa'} sin cargos</option>
  </select></label>
  {mode==='link'&&<label>Ficha existente<select aria-label="Ficha existente" disabled={busy} value={clientId} onChange={e=>pick(e.target.value)}>
   <option value="">Verifica el cliente</option>{clients.map(c=><option value={c.id} key={c.id}>{c.name} · {c.phone||c.legacy_ref||c.id} · {c.active?'Activo':inactiveLabel(c.lifecycle)}</option>)}</select>
   <small>La vinculación conserva los datos y el estado actual de la ficha.</small></label>}
  {mode==='create'&&<div className="mi-tools">
   <label>Nombre<input value={name} disabled={busy} onChange={e=>setName(e.target.value)}/></label>
   <label>Teléfono internacional<input value={phone} disabled={busy} onChange={e=>setPhone(e.target.value)}/></label>
   <label>Autos<input value={cars} disabled={busy} onChange={e=>setCars(e.target.value)}/></label>
  </div>}
  {mode&&<><label>Motivo de la decisión<input value={reason} disabled={busy} maxLength={2000} onChange={e=>explain(e.target.value)}/></label>
   <label><input type="checkbox" disabled={busy} checked={approved} onChange={e=>approve(e.target.checked)}/> Confirmo la identidad y la acción elegida.</label></>}
  {error&&<p role="alert">{error}</p>}
  <div className="mi-tools">
   <button type="button" disabled={busy} onClick={close}>Volver a pendientes</button>
   {mode&&<button type="button" className="primary" disabled={busy||!approved||reason.trim().length<3||(mode==='link'?!clientId:name.trim().length<2)}
    onClick={()=>void resolve()}>Guardar revisión</button>}
  </div>
 </section>;
}
