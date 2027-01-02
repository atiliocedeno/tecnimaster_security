import React,{useEffect,useRef,useState} from 'react';

import {clock,monitor,type Session,type Warning} from './sessionControl';

export function SessionWatch({initial,expire,logout}:{initial:Session,expire:()=>void,logout:()=>void}){
 const dismissed=useRef(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const renew=useRef(()=>{});
 const [warning,setWarning]=useState<Warning|null>(null);
 const [failed,setFailed]=useState(false),[busy,setBusy]=useState(false);
 useEffect(()=>{
  const control=monitor(initial,expire,setWarning,setBusy,setFailed);
  renew.current=control.renew;
  return control.stop;
 },[initial,expire]);
 useEffect(()=>{if(warning&&!dismissed.current&&!dialog.current?.open)dialog.current?.showModal()},[warning]);
 if(!warning)return null;
 return <dialog ref={dialog} className="session-warning" aria-labelledby="session-title" onCancel={e=>e.preventDefault()}>
  <h2 id="session-title">{warning.absolute?'La sesión alcanzará las 8 horas':'¿Sigues trabajando?'}</h2>
  <p>La sesión se cerrará en <strong role="timer">{clock(warning.seconds)}</strong>.</p>
  <p>{warning.absolute?'Guarda tus cambios y vuelve a iniciar sesión.':'Continúa para conservar los cambios que aún no guardaste.'}</p>
  {failed&&<p role="alert">No se pudo renovar la sesión. Revisa tu conexión.</p>}
  {!warning.absolute&&<button className="primary" disabled={busy} onClick={()=>renew.current()}>Continuar sesión</button>}
  {warning.absolute&&<button onClick={()=>{dismissed.current=true;dialog.current?.close()}}>Volver al formulario</button>}
  <button onClick={logout}>Cerrar sesión</button>
 </dialog>
}
