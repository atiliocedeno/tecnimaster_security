import {Dropdown} from '../Dropdown';
import React,{useState,useEffect,useRef} from 'react';
import type {Client,Invoice} from '../logic';
import {reminders,type Entry,type Command,type Draft} from './chat.mjs';
import {simulateChat} from './local.mjs';
import './chat.css';

export default function Simulator({clients,invoices}:{clients:Client[];invoices:Invoice[]}){
 const [kind,setKind]=useState('Mora'),[query,search]=useState('');
 const [selection,select]=useState<string[]>([]),[drafts,review]=useState<Draft[]>([]);
 const [history,update]=useState<Entry[]>([]),[client,open]=useState('');
 const [reply,write]=useState(''),[checked,approve]=useState(false);
 const [error,warn]=useState(''),[busy,wait]=useState(false);
 const lock=useRef(false);
 async function run(cmd:Command){
  if(lock.current)return;
  lock.current=true;wait(true);warn('');
  try{
   update(await simulateChat(cmd));
   if(cmd.type==='confirm'){
    open(cmd.items[0].client);select([]);review([]);approve(false);search('');
   }
   if(cmd.type==='reply')write('');
  }catch{warn('No se guardó el cambio. Revisa la selección y el estado del mensaje.')}
  finally{lock.current=false;wait(false)}
 }
 useEffect(()=>{void run({type:'list'})},[]);
 const candidates=reminders(clients,invoices,kind);
 const visible=candidates.filter(c=>c.name.toLowerCase().includes(query.trim().toLowerCase()));
 const chosen=candidates.filter(c=>selection.includes(c.invoice));
 const contacts=Array.from(new Set(history.map(h=>h.client).reverse()));
 const thread=history.filter(h=>h.client===client);
 const delivered=thread.some(h=>['Entregado','Leído'].includes(h.state));
 const name=(id:string)=>clients.find(c=>c.id===id)?.name||'Ficha de prueba';
 function reset(){open('');review([]);approve(false);write('');warn('')}
 return <section className="panel wa-demo">
  <h2>Simulador de WhatsApp</h2>
  <p>Usa solo datos ficticios. Se simula el contacto sin validar teléfonos ni preferencias de canal. No se conecta a Meta ni consume plantillas.</p>
  <div className="sim-actions">
   <button disabled={busy} aria-pressed={!client} onClick={reset}>Nuevo aviso</button>
   <button disabled={busy||!contacts.length} aria-pressed={!!client} onClick={()=>{reset();open(contacts[0])}}>Conversaciones ({contacts.length})</button>
  </div>
  {error&&<p role="alert">{error}</p>}
  {client?<div>
   <label>Conversación con<Dropdown value={client} disabled={busy} onChange={e=>{open(e.target.value);write('')}}>
    {contacts.map(id=><option key={id} value={id}>{name(id)}</option>)}
   </Dropdown></label>
   <div className="sim-thread" aria-live="polite">
    {thread.map(h=><article key={h.seq} className={h.state==='Recibido'?'incoming':''}>
     <b>{h.state==='Recibido'?name(client):'TecniMaster · '+h.kind}</b>
     <p>{h.body}</p><small>{new Date(h.created).toLocaleString('es-CL')} · <strong>{h.state}</strong></small>
     {h.state==='Fallido'&&<p>Fallo simulado de entrega. No hubo reintento automático.</p>}
     <div className="sim-actions">{(h.state==='Enviado'?['Entregado','Fallido']:h.state==='Entregado'?['Leído']:[]).map(state=>
       <button key={state} disabled={busy} onClick={()=>void run({type:'status',seq:h.seq,state})}>Simular {state.toLowerCase()}</button>)}</div>
    </article>)}
   </div>
   {delivered?<><label>Respuesta ficticia del cliente<textarea rows={2} value={reply} maxLength={500} onChange={e=>write(e.target.value)}/></label>
    <button className="primary" disabled={busy||!reply.trim()} onClick={()=>void run({type:'reply',client,body:reply})}>Simular respuesta</button></>:
    <p>Simula una entrega para habilitar la respuesta del cliente.</p>}
  </div>:drafts.length?<div>
   <h3>Revisar {drafts.length} {drafts.length===1?'mensaje':'mensajes'}</h3>
   {drafts.map(d=><article key={d.invoice}><b>{d.name} · {d.kind}</b><p>{d.text}</p></article>)}
   <label className="sim-check"><input type="checkbox" checked={checked} onChange={e=>approve(e.target.checked)}/>Revisé los destinatarios y los importes.</label>
   <div className="sim-actions"><button disabled={busy} onClick={reset}>Editar selección</button>
    <button className="primary" disabled={!checked||busy} onClick={()=>void run({type:'confirm',items:drafts,approved:checked})}>Confirmar envío simulado</button></div>
  </div>:<>
   <div className="sim-grid"><label>Tipo de recordatorio<Dropdown value={kind} onChange={e=>{setKind(e.target.value);select([]);search('')}}>
    <option value="Mora">Mora</option><option value="Mensualidad">Mensualidad por vencer</option><option>Renovación</option></Dropdown></label>
    <label>Buscar cliente<input type="search" value={query} onChange={e=>search(e.target.value)} placeholder="Nombre del cliente"/></label>
   </div>
   <p>Solo clientes activos con saldo confirmado. Cada cargo seleccionado genera un aviso.</p>
   <div className="sim-list">{visible.map(d=><label className="sim-check" key={d.invoice}>
    <input type="checkbox" checked={selection.includes(d.invoice)} onChange={e=>select(e.target.checked?[...selection,d.invoice]:selection.filter(id=>id!==d.invoice))}/>
    <span>{d.name} · {d.period}</span><b>{d.amount}</b></label>)}
    {!visible.length&&<p>No hay cargos para este filtro.</p>}</div>
   <div className="sim-actions"><button className="primary" disabled={busy||!chosen.length} onClick={()=>{review(chosen);approve(false)}}>Previsualizar ({chosen.length})</button>
    <button disabled={!selection.length} onClick={()=>select([])}>Limpiar selección</button></div>
  </>}
 </section>
}
