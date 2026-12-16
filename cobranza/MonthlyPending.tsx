import React,{useEffect,useState} from 'react';
import type {Client} from './logic';
import {cleanName,inactiveKind,inactiveLabel} from './monthly-review.mjs';
import {phoneInfo,todayCL} from './calculations.mjs';
import {teams,stages,issuePlan,fieldNames,requiredFields,checkFinding,relatedContacts} from './review-rules.mjs';
import './reviews.css';

type Original={line:number;name:string;phone:string;cars:string;note?:string;status:string;
 amount:number|null;total:number|null;originalAmount?:string;originalTotal?:string;vat?:string;renewal?:string};
type Entry={actor:string;at:string;detail:{draft?:{mode:string;clientId:string;name:string;phone:string;cars:string;findings:Finding[]};team:string;stage:string;owner:string;due:string;reason:string}};
type Row={id:string;period:string;issues:string[];original:Original;review_version:number;history:Entry[]};
type Props={clients:Client[];busy:boolean;save:(body:unknown)=>Promise<boolean>};
type Finding={issue:string;option:string;values:Record<string,string>};
const money=(n:number|null)=>n==null?'Sin dato':'$'+n.toLocaleString('es-CL');
function delta(r:Original){
 if(r.amount==null||r.total==null)return r.amount==null?'Falta el monto mensual':'Falta el total en D';
 const n=r.total-r.amount;
 return n===0?'Sin diferencia':money(Math.abs(n))+(n>0?' por encima del monto':' por debajo del monto');
}
const assigned=(r:Row)=>r.history[0]?.detail;
const area=(r:Row)=>assigned(r)?.team||issuePlan(r.issues[0]).team;
const stage=(r:Row)=>assigned(r)?.stage||stages[0];
const overdue=(r:Row)=>!!assigned(r)?.due&&assigned(r).due<todayCL();

export function MonthlyPending({clients,busy,save}:Props){
 const [rows,setRows]=useState<Row[]>([]),[revision,reload]=useState(0);
 const [error,fail]=useState(''),[message,notify]=useState(''),[query,search]=useState(''),[issue,filter]=useState('');
 const [team,setTeam]=useState(''),[state,setState]=useState(''),[selected,choose]=useState<Row|null>(null);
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
 const filtered=rows.filter(row=>{
  const r=row.original;
  return (!issue||row.issues.includes(issue))&&(!team||area(row)===team)&&
   (!state||(state==='Vencidos'?overdue(row):stage(row)===state))&&
   cleanName([r.name,r.phone,r.status,row.period,r.line,assigned(row)?.owner].join(' ')).includes(cleanName(query));
 });
 const reset=()=>{search('');filter('');setTeam('');setState('')};
 return <details className="mi-pending tm-reviews">
  <summary>Pendientes de revisión {loading?'…':error?'':('('+rows.length+')')}</summary>
  <p>Se muestran todos los períodos. El área sugerida depende de la primera observación. Puedes cambiarla y asignar un responsable. Cada registro cuenta una sola vez.</p>
  {message&&<p role="status">{message}</p>}
  {error&&<p role="alert">{error}</p>}
  {!selected&&<>
   <div className="review-areas">{teams.map(t=><button type="button" key={t} aria-pressed={t===team} onClick={()=>setTeam(t===team?'':t)}>
    {t}<strong>{rows.filter(row=>area(row)===t).length}</strong></button>)}</div>
   <div className="mi-tools">
    <label>Buscar<input type="search" placeholder="Cliente, fila o responsable" value={query} onChange={e=>search(e.target.value)}/></label>
    <label>Estado<select value={state} onChange={e=>setState(e.target.value)}><option value="">Todos</option>
     {[...stages,'Vencidos'].map(v=><option key={v}>{v}</option>)}</select></label>
    <label>Motivo<select value={issue} onChange={e=>filter(e.target.value)}><option value="">Todos los motivos</option>
     {Array.from(new Set(rows.flatMap(r=>r.issues))).sort().map(v=><option key={v} value={v}>{v} ({rows.filter(r=>r.issues.includes(v)).length})</option>)}</select></label>
    <button type="button" onClick={reset}>Limpiar filtros</button>
    <button type="button" disabled={busy||loading} onClick={()=>reload(n=>n+1)}>Actualizar pendientes</button>
   </div>
   {!loading&&!error&&<><p>{filtered.length} de {rows.length} registros · {filtered.filter(r=>r.issues.length>1).length} con varios motivos</p>
   <div className="mi-scroll"><table><thead><tr><th>Cliente y origen</th><th>Estado en Excel</th><th>Por qué se revisa</th><th>Responsable</th><th>Acción</th></tr></thead>
    <tbody>{filtered.map(row=><tr key={row.id}><td><b>{row.original.name}</b><small>{row.period} · fila {row.original.line}</small></td>
     <td>{row.original.status||'Sin estado'}<small>{money(row.original.amount)} mensual</small></td>
     <td>{row.issues.map(i=><div key={i}>{i}</div>)}{row.issues.includes('Conciliar monto y total')&&<strong>{delta(row.original)}</strong>}</td>
     <td>{area(row)}<small>{assigned(row)?.owner||'Sin responsable'} · {stage(row)}</small>
      {assigned(row)?.due&&<small className={overdue(row)?'late':''}>Revisar antes del {assigned(row).due}</small>}</td>
     <td><button type="button" disabled={busy} onClick={()=>{choose(row);notify('');}}>Revisar fila {row.original.line}</button></td></tr>)}</tbody>
   </table>{!filtered.length&&<p>No hay casos para esta selección.</p>}</div></>}
  </>}
  {selected&&<Resolution key={selected.id} row={selected} rows={rows} clients={clients} busy={busy||loading||!!error} save={save}
    close={()=>{choose(null);reload(n=>n+1)}} done={text=>{notify(text);choose(null);reload(n=>n+1);}}/>}
 </details>;
}

function Resolution({row,rows,clients,busy,save,close,done}:Props&{row:Row;rows:Row[];close:()=>void;done:(s:string)=>void}){
 const panel=React.useRef<HTMLElement>(null);
 useEffect(()=>{panel.current?.scrollIntoView({block:'start'});},[]);
 const r=row.original,last=assigned(row),draft=last?.draft;
 const [team,setTeam]=useState(area(row)),[owner,setOwner]=useState(last?.owner||''),[due,setDue]=useState(last?.due||'');
 const [status,setStatus]=useState(last?.stage||'En revisión'),[reason,explain]=useState('');
 const [mode,change]=useState(draft?.mode||''),[clientId,pick]=useState(draft?.clientId||'');
 const [name,setName]=useState(draft?.name??r.name),[phone,setPhone]=useState(draft?.phone??r.phone),[cars,setCars]=useState(draft?.cars??r.cars);
 const [approved,approve]=useState(false),[error,fail]=useState('');
 const [findings,setFindings]=useState<Finding[]>(()=>draft?.findings??row.issues.map(issue=>({issue,option:'',values:{}})));
 const kind=inactiveKind(r.status),matches=relatedContacts(row,clients,rows);
 const target=clients.find(c=>c.id===clientId);
 const invalid=findings.map(f=>checkFinding(f.issue,f,mode));
 const base={record:row.id,version:row.review_version,team,owner,reason};
 const contact=mode==='link'?target?.whatsapp||target?.phone||'':phone;
 const needPhone=mode==='create'&&!kind||findings.some(f=>issuePlan(f.issue).code==='contact');
 const problem=!mode?'Elige qué hacer con la ficha.':mode==='link'&&!target?'Selecciona una ficha.':
  mode==='create'&&name.trim().length<2?'Completa el nombre.':
  (needPhone||mode==='create'&&!!phone)&&!phoneInfo(contact).valid?'Verifica el teléfono internacional antes de resolver.':
  new Set(findings.filter(f=>f.values.fee!==undefined).map(f=>Number(f.values.fee))).size>1?'Los montos mensuales confirmados deben coincidir.':
  invalid.some(Boolean)?'Completa cada observación.':!owner.trim()?'Indica el responsable.':reason.trim().length<3?'Documenta el respaldo de la decisión.':'';
 function update(i:number,item:Finding){setFindings(old=>old.map((f,n)=>i===n?item:f));}
 async function submit(resolve:boolean){
  if(busy||reason.trim().length<3||resolve&&(!approved||problem))return;
  const decision=mode==='link'?{mode,clientId}:{mode,name,phone,cars};
  const ok=await save(resolve?{action:'monthlyResolve',data:{...base,approved:true,decision,findings}}:
   {action:'monthlyFollowUp',data:{...base,stage:status,due,draft:{mode,clientId,name,phone,cars,findings}}});
  if(ok)done(resolve?'Revisión guardada en el historial. Saldos sin cambios.':'Seguimiento guardado. El caso sigue pendiente.');
  else{approve(false);fail('No se pudo guardar. Revisa el aviso de Cobranza y vuelve a la lista para actualizar.');}
 }
 return <section ref={panel} className="mi-resolution" onChange={e=>{if((e.target as HTMLInputElement).type!=='checkbox')approve(false)}}>
  <button type="button" disabled={busy} onClick={close}>Volver a pendientes</button>
  <h3>{r.name} · {row.period} · fila {r.line}</h3>
  <p>{r.status||'Sin estado'} · Teléfono {r.phone||'sin registrar'} · Autos {r.cars||'—'}</p>
  <div className="review-areas">{[['Monto mensual (C)',money(r.amount)],['Total (D)',money(r.total)],['Diferencia',delta(r)],['IVA / renovación',(r.vat||'—')+' / '+(r.renewal||'—')]].map(([k,v])=><div key={k}>{k}<b>{v}</b></div>)}</div>
  {(r.amount==null||r.total==null)&&<p>Valores originales · Monto {r.originalAmount||'vacío'} · Total {r.originalTotal||'vacío'}</p>}
  <p>Nota original · {r.note||'Sin nota'}</p>
  {!!matches.clients.length&&<p>Posibles fichas coincidentes · {matches.clients.map(c=>c.name+' '+c.phone).join(' / ')}</p>}
  {!!matches.rows.length&&<p>Otros registros por comparar · {matches.rows.map(m=>m.original.name+' ('+m.period+', fila '+m.original.line+')').join(' / ')}</p>}
  <h4>Qué debe revisar el equipo</h4>
  {row.issues.map(issue=>{const plan=issuePlan(issue);return <article key={issue}>
   <strong>{issue} · {plan.team}</strong><p>{plan.why} {plan.check}</p>
  </article>})}
  {last&&<p><b>{last.stage} · {last.owner}</b> · {last.reason}{draft&&<small>Borrador recuperado. Verifica los datos antes de cerrar.</small>}</p>}
  {!!row.history.length&&<details><summary>Historial de gestión ({row.history.length})</summary>{row.history.map((h,i)=><article key={i}>
   <b>{h.detail.stage} · {h.detail.team} · {h.detail.owner||'Sin responsable'}</b>
   <p>{h.detail.reason}</p><small>{h.actor} · {new Date(h.at).toLocaleString('es-CL',{timeZone:'America/Santiago'})} {h.detail.due&&' · Seguimiento '+h.detail.due}</small>
  </article>)}</details>}
  <h4>Responsable y respaldo</h4>
  <small>El responsable se indica manualmente. El historial también conserva la cuenta que registra la gestión.</small>
  <div className="mi-tools">
   <label>Área<select value={team} onChange={e=>setTeam(e.target.value)}>{teams.map(t=><option key={t}>{t}</option>)}</select></label>
   <label>Responsable<input maxLength={100} placeholder="Nombre del revisor (obligatorio)" value={owner} onChange={e=>setOwner(e.target.value)}/></label>
  </div>
  <label>Fundamento o referencia del comprobante<textarea rows={3} maxLength={2000} value={reason} onChange={e=>explain(e.target.value)}/></label>
  <details><summary>Asignar, derivar o marcar falta de respaldo sin cerrar</summary>
   <div className="mi-tools"><label>Estado de gestión<select value={status} onChange={e=>setStatus(e.target.value)}>{stages.slice(1).map(t=><option key={t}>{t}</option>)}</select></label>
    <label>Próxima revisión<input type="date" value={due} onChange={e=>setDue(e.target.value)}/></label></div>
   {(!owner.trim()||reason.trim().length<3)&&<p>Completa el responsable y el fundamento para guardar.</p>}
   <small>Se guarda la gestión y el formulario como borrador para que el siguiente responsable pueda continuar. No se envían solicitudes.</small>
   <button type="button" disabled={busy||!owner.trim()||reason.trim().length<3} onClick={()=>void submit(false)}>Guardar seguimiento</button>
  </details>
  <h4>Regularizar el registro</h4>
  <p>Documenta la revisión comercial. Los importes son referencias del historial. No se registran pagos, deudas ni envíos.</p>
  <label>Decisión<select aria-label="Decisión" value={mode} onChange={e=>change(e.target.value)}>
   <option value="">Selecciona una acción</option><option value="link">Vincular a ficha existente</option>
   <option value="create">Crear ficha {kind?inactiveLabel(kind):'activa'} sin cargos</option>
  </select></label>
  {mode==='link'&&<label>Ficha existente<select aria-label="Ficha existente" value={clientId} onChange={e=>pick(e.target.value)}>
   <option value="">Verifica el cliente</option>{clients.map(c=><option value={c.id} key={c.id}>{c.name} · {c.phone||c.legacy_ref||c.id} · {c.active?'Activo':inactiveLabel(c.lifecycle)}</option>)}</select>
   <small>La vinculación conserva los datos y el estado actual de la ficha.</small></label>}
  {mode==='create'&&<div className="mi-tools">
   <label>Nombre<input value={name} onChange={e=>setName(e.target.value)}/></label>
   <label>Teléfono internacional<input value={phone} onChange={e=>setPhone(e.target.value)}/></label>
   <label>Autos<input value={cars} onChange={e=>setCars(e.target.value)}/></label>
  </div>}
  {mode&&findings.map((f,i)=>{const plan=issuePlan(f.issue);return <article key={f.issue}>
   <label>{f.issue}<select value={f.option} onChange={e=>update(i,{...f,option:e.target.value,values:{}})}>
    <option value="">Selecciona el resultado</option>{plan.options.map(v=><option key={v}>{v}</option>)}</select></label>
   {f.option&&<div className="mi-tools">{requiredFields(f.issue,f.option).map(key=><label key={key}>{fieldNames[key]}
    <input type={['start','end'].includes(key)?'month':'number'} min={['start','end'].includes(key)?undefined:0}
      value={f.values[key]??''} onChange={e=>update(i,{...f,values:{...f.values,[key]:e.target.value}})}/></label>)}</div>}
   {f.option&&invalid[i]&&<small>{invalid[i]}</small>}
  </article>})}
  {problem&&<p>{problem}</p>}
  <label><input type="checkbox" disabled={busy||!!problem} checked={approved} onChange={e=>approve(e.target.checked)}/> Confirmo la identidad y la revisión de todos los motivos.</label>
  {error&&<p role="alert">{error}</p>}
  <button type="button" className="primary" disabled={busy||!approved||!!problem} onClick={()=>void submit(true)}>Guardar revisión</button>
 </section>;
}
