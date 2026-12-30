import React,{useEffect,useState} from 'react';
import {request} from './request';
type Entry={id:string;actor:string;at:string;module:string;record:string;action:string;issue:string;reason:string;before:string;after:string};
const names:Record<string,string>={
 settings:'Configuración de precios',payment:'Pago registrado',payment_reversed:'Reversa',advance_payment:'Adelanto',
 monthly_finance:'Regularización',review:'Gestión de expediente',client_created:'Alta',client_updated:'Edición de ficha',
 retired:'Retiro',reactivated:'Reactivación',vehicle_updated:'Vehículo o tarifa',invoice_adjusted:'Ajuste de cargo',
 invoice_voided:'Anulación',invoice_created:'Nuevo cargo',invoice_review:'Revisión de cargo',document:'Entrega',
 imported:'Importación',departure_detail:'Detalle de salida',note:'Observación',agreement:'Acuerdo',suspension:'Suspensión',
 'service.review':'Validación de pago','service.report':'Pago informado','service.appointment':'Agenda',
 'service.catalog':'Límites de precios','service.transition':'Cambio de estado'
};
export function Movements(){
 const [page,setPage]=useState(0),[record,setRecord]=useState(''),[query,setQuery]=useState('');
 const [data,setData]=useState<{rows:Entry[];more:boolean}>(),[error,setError]=useState(false),[rev,reload]=useState(0);
 useEffect(()=>{
  const c=new AbortController();
  setError(false);setData(undefined);
  request('/api/cobranza?action=movements&page='+page+'&record='+encodeURIComponent(record),{signal:c.signal})
    .then(async r=>{if(r.status===401)window.dispatchEvent(new Event('session-expired'));
     if(!r.ok)throw Error();const d=await r.json();if(!c.signal.aborted)setData(d)})
    .catch(()=>{if(!c.signal.aborted)setError(true)});
  return ()=>c.abort();
 },[page,record,rev]);
 return <section className="panel movements"><h2>Historial de movimientos</h2>
  <p>Hora de Santiago · Se omiten contactos, documentos y campos privados. Un guion indica que no hay un valor publicable.</p>
  <form onSubmit={e=>{e.preventDefault();setPage(0);setRecord(query.trim());reload(n=>n+1)}}>
   <label>ID del registro<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Todos los registros"/></label>
   <button className="primary">Consultar</button>
   <button type="button" onClick={()=>{setPage(0);setRecord('');setQuery('')}}>Limpiar</button>
  </form>
  {error?<p role="alert">No se pudo leer el historial. Reintenta con Consultar.</p>:!data?<p>Cargando…</p>:<>
   {!data.rows.length&&<p>Sin movimientos para esta consulta.</p>}
   {data.rows.map(m=><article key={m.id}>
    <small>{new Date(m.at).toLocaleString('es-CL',{timeZone:'America/Santiago'})} · {m.actor}</small>
    <h3>{m.module} · {names[m.action]||m.action}</h3>
    <p>{m.issue} {m.record}</p>
    <div><span><b>Anterior</b>{m.before||'—'}</span><span><b>Nuevo</b>{m.after||'—'}</span></div>
    {m.reason&&<p>Motivo · {m.reason}</p>}
   </article>)}
   <footer className="table-footer"><button disabled={!page} onClick={()=>setPage(page-1)}>Anterior</button>
    Página {page+1}<button disabled={!data.more} onClick={()=>setPage(page+1)}>Siguiente</button></footer>
  </>}
 </section>;
}
