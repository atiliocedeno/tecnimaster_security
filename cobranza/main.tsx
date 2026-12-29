import logo from './logo.webp';
import React,{useEffect,useState,lazy,Suspense} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
import './manage.css';
import './brand.css';
const App=lazy(()=>import('./App'));
function Gate(){const [authenticated,setAuthenticated]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false);
useEffect(()=>{fetch('/api/cobranza?action=session').then(r=>{setAuthenticated(r.ok)}).catch(()=>setError('No se pudo conectar al servidor.')).finally(()=>setLoading(false)); const expired=()=>setAuthenticated(false);window.addEventListener('session-expired',expired);return()=>window.removeEventListener('session-expired',expired)},[]);
if(loading)return <div className="login-screen">Comprobando sesión…</div>;
if(authenticated)return <><div className="session-bar"><a href={import.meta.env.VITE_TEC_QA==="1"?"/":"https://tecnimastersecurity.com/"}>← Volver a TecniMaster</a><button onClick={async()=>{const r=await fetch('/api/cobranza?action=logout',{method:'POST',headers:{'X-Cobranza-Request':'1'}});if(r.ok)setAuthenticated(false);else setError('No se pudo cerrar la sesión.')}}>Cerrar sesión</button>{error&&<span role="alert">{error}</span>}</div><Suspense fallback={<p role="status">Cargando Cobranza…</p>}><App/></Suspense></>;
return <div className="login-screen"><form className="login-card" onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');const f=new FormData(e.currentTarget);try{const r=await fetch('/api/cobranza?action=login',{method:'POST',headers:{'Content-Type':'application/json','X-Cobranza-Request':'1'},body:JSON.stringify({username:f.get('username'),password:f.get('password')})});if(!r.ok){const d=await r.json();throw Error(d.error||'No se pudo iniciar sesión.')}setAuthenticated(true)}catch(e){setError((e as Error).message)}finally{setBusy(false)}}}><a href={import.meta.env.VITE_TEC_QA==="1"?"/":"https://tecnimastersecurity.com/"}>← Volver a TecniMaster</a><img className="login-logo" src={logo} alt="Tecnimaster Security"/><div className="eyebrow">PLATAFORMA TECNIMASTER</div><h1>Acceso a Cobranza</h1><p>Ingresa tus credenciales para gestionar clientes y mensualidades.</p><label>Usuario<input name="username" autoComplete="username" required maxLength={100}/></label><label>Clave<input name="password" type="password" autoComplete="current-password" required maxLength={256}/></label>{error&&<p role="alert" className="login-error">{error}</p>}<button className="primary" disabled={busy}>{busy?'Ingresando…':'Ingresar a Cobranza'}</button></form></div>}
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
