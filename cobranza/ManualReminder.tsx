import {request as apiRequest} from './request';
import {Dropdown} from './Dropdown';
import React,{useState} from 'react';
import type {Invoice} from './logic';
import {upcomingMonthly} from './monthly-template.mjs';
type Preview={to:string;body:string;signature:string;expires:number;quota:{used:number;limit:number}};
const labels:Record<string,string>={simulated:'Envío simulado · No se contactó a nadie',pending:'En proceso',accepted:'Aceptado por Meta',sent:'Enviado',delivered:'Entregado',read:'Leído',failed:'Entrega fallida',unknown:'Sin confirmación de Meta',rejected:'Solicitud rechazada'};
export function ManualReminder({bills}:{bills:Invoice[]}){
 const [id,select]=useState(''),[preview,set]=useState<Preview|null>(null),[approved,check]=useState(false);
 const [busy,lock]=useState(false),[notice,show]=useState('');
 const options=bills.filter(upcomingMonthly);
 async function request(send:boolean){
   if(busy||!id||(send&&(!preview||!approved)))return;
   lock(true);show('');set(null);check(false);
   try{
     const response=await apiRequest('/api/cobranza',{method:'POST',headers:{'Content-Type':'application/json','X-Cobranza-Request':'1'},
      body:JSON.stringify({action:send?'manualSend':'manualPreview',id,data:send?{approved,signature:preview?.signature,expires:preview?.expires}:undefined})});
     const value=await response.json();
     if(!response.ok)show(value.error||'No se pudo consultar el cargo.');
     else if(value.status)show(labels[value.status]||'Envío registrado');
     else set(value);
   }catch{show('No se pudo confirmar el estado. Consulta el cargo antes de volver a intentar.');}
   finally{lock(false);}
 }
 return <section className="notes"><h3>WhatsApp de TecniMaster</h3>
 {!options.length?<p>Sin mensualidades revisadas con saldo y sin vencer.</p>:<>
 <label>Mensualidad <Dropdown disabled={busy} value={id} onChange={e=>{select(e.target.value);set(null);check(false);show('');}}>
 <option value="">Selecciona un cargo</option>{options.map(i=><option key={i.id} value={i.id}>{i.period} · vence {i.due} · ${(i.amount-i.paid).toLocaleString('es-CL')}</option>)}</Dropdown></label>
 <button type="button" disabled={busy||!id} onClick={()=>request(false)}>Revisar mensaje o consultar estado</button>
 {preview&&options.some(i=>i.id===id)&&<div><p>{import.meta.env.COBRANZA_PREVIEW?'Simulación sin envío real':'Desde +56 9 4409 5631'} para <strong>{preview.to}</strong></p>
 <blockquote>{preview.body}</blockquote><p>Cupo mensual usado {preview.quota.used} de {preview.quota.limit}. Revisión válida por 5 minutos.</p>
 <label><input type="checkbox" checked={approved} onChange={e=>check(e.target.checked)}/> Revisé el destinatario, el monto y el texto. El cliente autorizó este contacto.</label>
 <button type="button" disabled={!approved||busy} onClick={()=>request(true)}>Confirmar y enviar a {preview.to}</button>
 <button type="button" onClick={()=>{set(null);check(false);}}>Cancelar</button></div>}</>}
 <p role="status">{busy?'Procesando…':notice}</p></section>;
}
