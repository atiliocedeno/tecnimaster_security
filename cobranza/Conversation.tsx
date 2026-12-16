import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Check,CheckCheck,RefreshCw,Send} from 'lucide-react';
import './conversation.css';

type Entry={wamid:string|null;body:string|null;at:string|null;status:string;direction:string;period:string|null;invoice:string|null;handled:boolean};
type Thread={phone:string;shared:string[];messages:Entry[];remaining:number;invoice:string|null;period?:string;reason:string};
const states:Record<string,string>={accepted:'Aceptado por Meta',delivered:'Entregado',sent:'Enviado',read:'Leído',failed:'Entrega fallida',rejected:'Rechazado',pending:'En proceso',unknown:'Sin confirmar'};
const clock=new Intl.DateTimeFormat('es-CL',{timeZone:'America/Santiago',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const date=new Intl.DateTimeFormat('es-CL',{timeZone:'America/Santiago',day:'numeric',month:'short',year:'numeric'});
const day=(m:Entry)=>m.at?date.format(new Date(m.at)):'Registro anterior sin fecha';
function windowLabel(seconds:number){
  if(!seconds)return 'Ventana de 24 h cerrada';
  const minutes=Math.floor(seconds/60);
  return 'Tiempo para responder · '+(minutes?Math.floor(minutes/60)+' h '+minutes%60+' min':'menos de 1 min');
}
async function post(action:string,id:string,data?:unknown){
  const res=await fetch('/api/cobranza',{method:'POST',headers:{'Content-Type':'application/json','X-Cobranza-Request':'1'},body:JSON.stringify({action,id,data})});
  const result=await res.json();
  if(!res.ok)throw Error(result.error||'No se pudo completar la operación.');
  return result;
}

export function Conversation({id,onReview}:{id:string;onReview?:(invoice:string|null)=>void}){
  const [thread,setThread]=useState<Thread|null>(null),[error,setError]=useState(''),[revision,refresh]=useState(0);
  const [draft,write]=useState(''),[busy,sending]=useState(false),[notice,notify]=useState('');
  const [unread,setUnread]=useState(0);
  const root=useRef<HTMLElement>(null),list=useRef<HTMLDivElement>(null);
  const follow=useRef(true),previous=useRef<Set<string>|null>(null);
  const attempt=useRef<{text:string;invoice:string;key:string}|null>(null);
  function latest(){
    follow.current=true;
    setUnread(0);
    if(list.current)list.current.scrollTop=list.current.scrollHeight;
  }
  useEffect(()=>{
    const details=root.current?.closest('details');
    let current:AbortController|undefined;
    async function load(){
      if(document.hidden || (details&&!details.open) || current)return;
      const controller=new AbortController();
      current=controller;
      try{
        const r=await fetch('/api/cobranza?action=conversation&id='+encodeURIComponent(id),{signal:controller.signal});
        if(!r.ok)throw Error();
        const data:Thread=await r.json();
        if(controller.signal.aborted)return;
        const incoming=new Set(data.messages.flatMap(m=>m.direction==='in'&&m.wamid?[m.wamid]:[]));
        const before=previous.current;
        if(before&&!follow.current){
          const count=[...incoming].filter(key=>!before.has(key)).length;
          if(count)setUnread(n=>n+count);
        }
        previous.current=incoming;
        setThread(data);
        setError('');
      }catch{if(!controller.signal.aborted)setError('No se pudo actualizar la conversación. Reintentando…');}
      finally{current=undefined;}
    }
    void load();
    const timer=window.setInterval(load,5000);
    details?.addEventListener('toggle',load);
    document.addEventListener('visibilitychange',load);
    return ()=>{current?.abort();clearInterval(timer);details?.removeEventListener('toggle',load);document.removeEventListener('visibilitychange',load);};
  },[id,revision]);
  useLayoutEffect(()=>{if(follow.current)latest();},[thread]);
  async function handle(wamid:string){
    try{
      await post('waHandled',wamid);
      window.dispatchEvent(new Event('wa-handled'));
      refresh(n=>n+1);
    }catch{notify('No se pudo marcar el mensaje como atendido.');}
  }
  async function send(){
    const text=draft.trim(),invoice=thread?.invoice;
    if(!text||!invoice||busy||error||!thread?.remaining)return;
    sending(true);
    notify('');
    try{
      if(attempt.current?.text!==text||attempt.current.invoice!==invoice)
        attempt.current={text,invoice,key:crypto.randomUUID()};
      const result=await post('waReply',id,attempt.current);
      follow.current=true;
      if(['rejected','failed'].includes(result.status)){
        notify(result.metaError?.description||states[result.status]);
        attempt.current=null;
      }else{
        write('');
        attempt.current=null;
        notify(['pending','unknown'].includes(result.status)?'Sin confirmación. Revisa el historial antes de repetir.':'');
      }
    }catch(e){notify(e instanceof Error?e.message:'Comprueba el historial antes de reintentar.');}
    finally{sending(false);refresh(n=>n+1);}
  }
  return <section ref={root} className="tm-chat" aria-label="Conversación de WhatsApp">
    <div className="tm-chat-head"><div><h3>Conversación de WhatsApp</h3>{thread?.phone&&<span>+{thread.phone}</span>}</div>
      <button type="button" aria-label="Actualizar conversación" title="Actualizar conversación" onClick={()=>refresh(n=>n+1)}><RefreshCw size={16}/></button>
    </div>
    {error&&<p role="alert">{error}</p>}
    {thread?<><div className="tm-window" data-open={thread.remaining>0}>{windowLabel(thread.remaining)}</div>
    {!!thread.shared.length&&<p role="status">Número compartido con {thread.shared.join(', ')}. Confirma quién responde antes de revisar un pago.</p>}
    <div className="tm-log" role="log" aria-label="Mensajes" tabIndex={0} ref={list} onScroll={e=>{
      const el=e.currentTarget;
      follow.current=el.scrollHeight-el.scrollTop-el.clientHeight<42;
      if(follow.current)setUnread(0);
    }}>
      {!thread.messages.length&&<p>Aún no hay mensajes registrados para este número.</p>}
      {thread.messages.map((m,i)=>{
        const out=m.direction==='out';
        return <React.Fragment key={m.direction+(m.wamid??String(i))}>
        {(!i||day(m)!==day(thread.messages[i-1]))&&<span className="tm-day">{day(m)}</span>}
        <article data-side={m.direction} data-status={m.status}>
          <strong>{out?'TecniMaster':'Mensaje recibido'}</strong>
          <p>{m.body??'Texto no guardado en la versión anterior.'}</p>
          {m.period&&<small>Mensualidad · {m.period}</small>}
          <div className="tm-state">{m.at&&<time dateTime={m.at}>{clock.format(new Date(m.at))}</time>}
            {out?(<>{m.status==='sent'&&<Check size={15}/>}{['delivered','read'].includes(m.status)&&<CheckCheck size={16}/>}{states[m.status]??m.status}</>):m.handled?'Atendido':'Pendiente de atención'}</div>
          {!out&&!m.handled&&<div className="tm-actions">{onReview&&!thread.shared.length&&<button type="button" onClick={()=>onReview(m.invoice)}>Revisar pago</button>}
            <button type="button" onClick={()=>m.wamid&&handle(m.wamid)}>Marcar atendido</button></div>}
        </article></React.Fragment>;
      })}
    </div>
    {unread>0&&<button type="button" className="tm-new" onClick={latest}>↓ {unread===1?'1 mensaje nuevo':unread+' mensajes nuevos'}</button>}
    {notice&&<p role="status">{notice}</p>}
    {thread.invoice&&thread.remaining>0?<div className="tm-reply">
      <small>Prueba · Mensualidad {thread.period} · Se añadirá el prefijo [Prueba TecniMaster]</small>
      <div><textarea aria-label="Responder por WhatsApp" placeholder="Escribe una respuesta…" rows={2} maxLength={4000} value={draft} disabled={busy} onChange={e=>write(e.target.value)}/>
      <button type="button" className="primary" disabled={busy||!draft.trim()||!!error} onClick={send}><Send size={16}/>{busy?'Enviando…':'Enviar'}</button></div>
    </div>:<p>{thread.reason}</p>}</>:!error&&<p>Cargando conversación…</p>}
  </section>;
}
