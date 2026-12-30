import React,{useState} from 'react';
import {Car,FileText,History,FileDown,Search,ChevronRight,Users} from 'lucide-react';
import {Dropdown} from './Dropdown';
import type {Client,Data} from './logic';
import {displayPhone} from './calculations.mjs';
import {inactiveLabel} from './monthly-review.mjs';
import {CLIENT_STATUSES,clientStatusLabel} from './client-status.mjs';
import './directory.css';

const normalize=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
type Props={report:(clients:Client[])=>void;data:Data;loading:boolean;open:(client:Client,tab:string)=>void;edit:(client:Client)=>void;portfolio:(client:Client)=>void};
export function ClientDirectory({report,data,loading,open,edit,portfolio}:Props){
 const [query,search]=useState(''),[group,filter]=useState('Todos'),[tag,label]=useState('Todos'),[page,setPage]=useState(1);
 const warnings=new Set(data.contactWarnings.flatMap(w=>[w.clientId,w.otherId]));
 const needsReview=(c:Client)=>!!c.contact_review||warnings.has(c.id);
 const groups=[
  {title:'Todos',matches:()=>true},
  {title:'Activos',matches:(c:Client)=>!!c.active},
  {title:'Inactivos',matches:(c:Client)=>!c.active},
  {title:'Revisar contacto',matches:needsReview}
 ];
 const term=normalize(query),digits=/^[+\d ()-]+$/.test(term)?term.replace(/\D/g,''):'';
 const rows=data.clients.filter(groups.find(g=>g.title===group)!.matches).filter(c=>
  (tag==='Todos'||(c.admin_status||'SIN ESTADO')===tag)&&
  (normalize([c.name,c.email,c.legacy_ref,c.phone,c.whatsapp].join(' ')).includes(term)||
   (digits&&[c.phone,c.whatsapp].some(v=>v?.replace(/\D/g,'').includes(digits)))));
 const pages=Math.max(1,Math.ceil(rows.length/12)),current=Math.min(pages,page),start=(current-1)*12;
 return <section className="panel directory" aria-label="Directorio de clientes">
  <div className="directory-heading"><h2><Users size={20}/> Directorio de clientes</h2>
   <button disabled={!rows.length} onClick={()=>report(rows)}><FileDown size={15}/>Cargos de todos los períodos · CSV</button></div>
  <div className="directory-tools">
   <label className="search"><Search size={16}/><input aria-label="Buscar en el directorio" placeholder="Nombre, teléfono, correo o referencia" value={query} onChange={e=>{search(e.target.value);setPage(1)}}/></label>
   <Dropdown aria-label="Filtrar etiqueta histórica del Excel" value={tag} onChange={e=>{label(e.target.value);setPage(1)}}>
    <option value="Todos">Todas las etiquetas del Excel</option>
    {CLIENT_STATUSES.map(s=><option key={s} value={s}>{clientStatusLabel(s)}</option>)}
   </Dropdown>
  </div>
  <div className="directory-groups">{groups.map(g=><button key={g.title} aria-pressed={group===g.title}
   onClick={()=>{filter(g.title);setPage(1)}}>{g.title} <b>{data.clients.filter(g.matches).length}</b></button>)}</div>
  {rows.slice(start,start+12).map(c=><article key={c.id} className="directory-row">
   <div><button className="directory-name" onClick={()=>open(c,'Cargos')}>{c.name} <ChevronRight size={14}/></button>
    <small><span className={c.active?'current':''}>{c.active?'Activo':inactiveLabel(c.lifecycle)}</span>{c.legacy_ref&&' · '+c.legacy_ref}</small>
    {c.admin_status&&c.admin_status!=='SIN ESTADO'&&<small>Excel · {clientStatusLabel(c.admin_status)}</small>}
   </div>
   <div className="directory-contact">
    {c.phone&&<span>{displayPhone(c.phone)}</span>}
    {c.whatsapp&&c.whatsapp!==c.phone&&<span>WhatsApp · {displayPhone(c.whatsapp)}</span>}
    {c.email&&<span>{c.email}</span>}
    {!c.email&&!c.phone&&!c.whatsapp&&<small>Sin contacto registrado</small>}
    {needsReview(c)&&<small className="contact-alert">Revisar contacto</small>}
   </div>
   <div className="directory-actions">
    <button onClick={()=>edit(c)}><FileText size={15}/>Datos y contrato</button>
    <button onClick={()=>open(c,'Vehículos')}><Car size={15}/>Vehículos</button>
    <button onClick={()=>open(c,'Historial')}><History size={15}/>Historial</button>
    {!!c.active&&<button onClick={()=>portfolio(c)}>Ver en Cartera <ChevronRight size={14}/></button>}
   </div>
  </article>)}
  {!rows.length&&<p role="status">{loading?'Cargando clientes…':'No hay clientes con estos filtros.'}</p>}
  <footer className="table-footer"><span>{rows.length?start+1:0}–{Math.min(start+12,rows.length)} de {rows.length} clientes</span>
   <div><button disabled={current===1} onClick={()=>setPage(current-1)}>Anterior</button><span>{current} / {pages}</span>
   <button disabled={current===pages} onClick={()=>setPage(current+1)}>Siguiente</button></div>
  </footer>
 </section>
}
