import logo from './logo.webp';
import React,{useEffect,useCallback,useState,lazy,Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
import './manage.css';
import './brand.css';
const App=lazy(()=>import('./App'));
import {SessionWatch} from './SessionWatch';
import {clock,post,type Session} from './sessionControl';
const home=import.meta.env.VITE_TEC_QA==="1"?"/":"https://tecnimastersecurity.com/";
function Gate(){
 const [session,setSession]=useState<Session|null>(null),[loading,setLoading]=useState(true);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [until,setUntil]=useState(0),[remaining,setRemaining]=useState(0);
 const expire=useCallback(()=>{setSession(null);setError('Tu sesión expiró. Vuelve a ingresar.')},[]);
 useEffect(()=>{
  fetch('/api/cobranza?action=session',{cache:'no-store'}).then(async r=>{
   const data=await r.json();
   if(r.ok&&data.authenticated)setSession(data);
   else if(data.retryAfter)setUntil(Date.now()+data.retryAfter*1000);
   else if(r.status!==401)throw Error();
  }).catch(()=>setError('No se pudo conectar al servidor.')).finally(()=>setLoading(false));
  window.addEventListener('session-expired',expire);
  return()=>window.removeEventListener('session-expired',expire);
 },[expire]);
 useEffect(()=>{
  if(!until)return;
  const tick=()=>{
   const left=Math.max(0,Math.ceil((until-Date.now())/1000));
   setRemaining(left);
   if(!left)setUntil(0);
  };
  tick();
  const id=setInterval(tick,500);
  return()=>clearInterval(id);
 },[until]);
 async function logout(){
  try{
   const r=await post('logout');
   if(!r.ok)throw Error();
   setSession(null);setError('');
   if(typeof BroadcastChannel==='function'){
    const channel=new BroadcastChannel('tec-session');
    channel.postMessage('check');channel.close();
   }
  }catch{setError('No se pudo cerrar la sesión. Vuelve a intentarlo.')}
 }
 async function login(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy||until)return;
  setBusy(true);setError('');
  const f=new FormData(e.currentTarget);
  try{
   const r=await post('login',{username:f.get('username'),password:f.get('password')});
   const d=await r.json();
   if(r.status===429){setUntil(Date.now()+Number(r.headers.get('Retry-After')||d.retryAfter)*1000);return}
   if(!r.ok||!d.authenticated){setError(d.error||'No se pudo iniciar sesión.');return}
   setSession(d);
  }catch{setError('No se pudo conectar al servidor.')}finally{setBusy(false)}
 }
 if(loading)return <div className="login-screen">Comprobando sesión…</div>;
 if(session)return <>
  <div className="session-bar"><a href={home}>← Volver a TecniMaster</a>
   <button onClick={logout}>Cerrar sesión</button>{error&&<span role="alert">{error}</span>}
  </div>
  <SessionWatch initial={session} expire={expire} logout={logout}/>
  <Suspense fallback={<p role="status">Cargando Cobranza…</p>}><App/></Suspense>
 </>;
 return <div className="login-screen"><form className="login-card" onSubmit={login}>
  <a href={home}>← Volver a TecniMaster</a>
  <img className="login-logo" src={logo} alt="Tecnimaster Security"/><div className="eyebrow">PLATAFORMA TECNIMASTER</div><h1>Acceso a Cobranza</h1><p>Ingresa tus credenciales para gestionar clientes y mensualidades.</p><label>Usuario<input name="username" autoComplete="username" required maxLength={100}/></label><label>Clave<input name="password" type="password" autoComplete="current-password" required maxLength={256}/></label>
  {error&&<p role="alert" className="login-error">{error}</p>}
  {remaining>0&&<p className="login-error">Demasiados intentos. Vuelve a intentar en <strong role="timer">{clock(remaining)}</strong>.</p>}
  <button className="primary" disabled={busy||!!until}>{busy?'Ingresando…':'Ingresar a Cobranza'}</button>
 </form></div>
}
const root=createRoot(document.getElementById('root')!);
if(import.meta.env.COBRANZA_PREVIEW){
 root.render(<p role="status">Preparando datos ficticios en este navegador…</p>);
 import('./preview/local.mjs').then(async ({start})=>{
   await start();
   root.render(<><div className="preview-label">AMBIENTE DE PRUEBAS — NO CORRESPONDE A PRODUCCIÓN
    <small>Simulación local · Solo datos ficticios · Cambios guardados en este navegador. Sin envíos. Usa solo comprobantes ficticios.</small>
   </div><Suspense fallback={<p>Cargando…</p>}><App/></Suspense></>);
 }).catch(()=>root.render(<p role="alert">No se pudo abrir la simulación local. Usa una sola pestaña y habilita IndexedDB. No se conectó al servidor.</p>));
}else root.render(<Gate/>);
