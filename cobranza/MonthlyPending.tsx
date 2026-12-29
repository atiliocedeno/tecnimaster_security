import {Dropdown} from './Dropdown';
import {request as apiRequest} from "./request";
import React,{useEffect,useState} from 'react';
import type {Client} from './logic';
import {cleanName,inactiveKind,inactiveLabel} from './monthly-review.mjs';
import {phoneInfo,todayCL} from './calculations.mjs';
import {issueNames,teams,stages,issuePlan,fieldNames,requiredFields,checkFinding,relatedContacts,taskFor,openTasks,needsDecision} from './review-rules.mjs';
import './reviews.css';

type Original={line:number;name:string;phone:string;cars:string;note?:string;status:string;
 amount:number|null;total:number|null;originalAmount?:string;originalTotal?:string;vat?:string;renewal?:string};
type Entry={actor:string;at:string;detail:{issue?:string;draft?:{mode:string;clientId:string;name:string;phone:string;cars:string;findings:Finding[]};team:string;stage:string;owner:string;due:string;reason:string}};
type Row={id:string;period:string;issues:string[];original:Original;review_version:number;history:Entry[]};
type Props={clients:Client[];busy:boolean;save:(body:unknown)=>Promise<boolean>};
type Finding={issue:string;option:string;values:Record<string,string>};
const money=(n:number|null)=>n==null?'Sin dato':'$'+n.toLocaleString('es-CL');
function delta(r:Original){
 if(r.amount==null||r.total==null)return r.amount==null?'Falta el monto mensual':'Falta el total en D';
 const n=r.total-r.amount;
 return n===0?'Sin diferencia':money(Math.abs(n))+(n>0?' por encima del monto':' por debajo del monto');
}
const ready='Listo para cierre';
const overdue=(task:ReturnType<typeof taskFor>)=>!!task.due&&task.due<todayCL();
export function discardReview(leaving=true){
 if(document.querySelector('[data-review-dirty="true"]'))return window.confirm('Hay cambios sin guardar. ¿Quieres descartarlos?');
 return !leaving||!document.querySelector('[data-review-open="true"]')||window.confirm('Quedan observaciones pendientes. El expediente seguirá abierto. ¿Salir?');
}

export function MonthlyPending({clients,busy,save}:Props){
 const [rows,setRows]=useState<Row[]>([]),[revision,reload]=useState(0);
 const [error,fail]=useState(''),[message,notify]=useState(''),[query,search]=useState(''),[issue,filter]=useState('');
 const [team,setTeam]=useState(''),[state,setState]=useState(''),[selected,choose]=useState<Row|null>(null);
 const [loading,setLoading]=useState(true);
 useEffect(()=>{
  const c=new AbortController();
  setLoading(true);fail('');
  apiRequest('/api/cobranza?action=monthlyPending',{signal:c.signal}).then(async res=>{
   const data=await res.json();
   if(!res.ok||!Array.isArray(data))throw Error();
   if(!c.signal.aborted)setRows(data);
  }).catch(()=>{if(!c.signal.aborted)fail('No se pudo actualizar la lista de pendientes.')})
    .finally(()=>{if(!c.signal.aborted)setLoading(false)});
  return ()=>c.abort();
 },[revision,clients]);
 const [focus,setFocus]=useState('');
 const matchesTask=(row:Row)=>openTasks(row).filter(t=>(!team||t.team===team)&&(!issue||issue===t.issue)&&
  (!state||(state==='Vencidos'?overdue(t):state===t.stage)));
 const filtered=rows.filter(row=>{
  const r=row.original,tasks=matchesTask(row);
  return (tasks.length>0||(!team&&!issue&&(!state||state===ready)&&!openTasks(row).length))&&
   cleanName([r.name,r.phone,r.status,row.period,r.line,...(tasks.length?tasks:row.issues.map(i=>taskFor(row,i))).map(t=>t.owner)].join(' ')).includes(cleanName(query));
 });
 const reset=()=>{search('');filter('');setTeam('');setState('')};
 return <details className="mi-pending tm-reviews">
  <summary onClick={e=>{if(selected&&!discardReview())e.preventDefault();else if(selected)choose(null)}}>Pendientes de revisión {loading?'…':error?'':('('+rows.length+')')}</summary>
  <p>Cada expediente aparece en todas las áreas con observaciones abiertas. Los conteos por área se superponen. Al resolver la última observación, pasa a «Listo para cierre».</p>
  {message&&<p role="status">{message}</p>}
  {error&&<p role="alert">{error}</p>}
  {!selected&&<>
   <div className="review-areas">{teams.map(t=><button type="button" key={t} aria-pressed={t===team} onClick={()=>{if(state===ready)setState('');setTeam(t===team?'':t)}}>
    {t}<strong>{rows.filter(row=>openTasks(row).some(a=>a.team===t)).length}</strong></button>)}</div>
   <button type="button" onClick={()=>{reset();setState(ready)}}>{ready} ({rows.filter(r=>!openTasks(r).length).length})</button>
   <div className="mi-tools">
    <label>Buscar<input type="search" placeholder="Cliente, fila o responsable" value={query} onChange={e=>search(e.target.value)}/></label>
    <label>Estado<Dropdown value={state} onChange={e=>{if(e.target.value===ready){setTeam('');filter('')}setState(e.target.value)}}><option value="">Todos</option>
     {[...stages,'Vencidos',ready].map(v=><option key={v}>{v}</option>)}</Dropdown></label>
    <label>Motivo<Dropdown value={issue} onChange={e=>filter(e.target.value)}><option value="">Todos los motivos</option>
     {Array.from(new Set(rows.flatMap(r=>openTasks(r).map(t=>t.issue)))).sort().map(v=><option key={v} value={v}>{v} ({rows.filter(r=>openTasks(r).some(t=>t.issue===v)).length})</option>)}</Dropdown></label>
    <button type="button" onClick={reset}>Limpiar filtros</button>
    <button type="button" disabled={busy||loading} onClick={()=>reload(n=>n+1)}>Actualizar pendientes</button>
   </div>
   {!loading&&!error&&<><p>{filtered.length} de {rows.length} registros · {filtered.filter(r=>r.issues.length>1).length} con varios motivos</p>
   <div className="mi-scroll"><table><thead><tr><th>Cliente y origen</th><th>Estado en Excel</th><th>Por qué se revisa</th><th>Responsable</th><th>Acción</th></tr></thead>
    <tbody>{filtered.map(row=><tr key={row.id}><td><b>{row.original.name}</b><small>{row.period} · fila {row.original.line}</small></td>
     <td>{row.original.status||'Sin estado'}<small>{money(row.original.amount)} mensual</small></td>
     <td>{row.issues.map(i=><div key={i}>{taskFor(row,i).complete?'✓ ':''}{i}</div>)}{row.issues.includes('Conciliar monto y total')&&<strong>{delta(row.original)}</strong>}</td>
     <td>{openTasks(row).map(t=><div key={t.issue}>{t.team} · {t.owner||'Sin responsable'}<small>{t.issue} · {t.stage}</small>
      {t.due&&<small className={overdue(t)?'late':''}>Revisar el {t.due}</small>}</div>)}{!openTasks(row).length&&ready}</td>
     <td><button type="button" disabled={busy} onClick={()=>{setFocus(matchesTask(row)[0]?.issue||'');choose(row);notify('');}}>Revisar fila {row.original.line}</button></td></tr>)}</tbody>
   </table>{!filtered.length&&<p>No hay casos para esta selección.</p>}</div></>}
  </>}
  {selected&&<Resolution key={selected.id+focus} focus={focus} switchTo={setFocus} row={selected} rows={rows} clients={clients} busy={busy||loading||!!error} save={save}
    close={()=>{choose(null);reload(n=>n+1)}} done={(text,finished)=>{if(finished){reset();setState(ready)}else if(issue&&!rows.some(r=>r.id!==selected.id&&openTasks(r).some(t=>t.issue===issue)))filter('');notify(text);choose(null);reload(n=>n+1);}}/>}
 </details>;
}

function Resolution({focus,switchTo,row,rows,clients,busy,save,close,done}:Props&{focus:string;switchTo:(s:string)=>void;row:Row;rows:Row[];close:()=>void;done:(s:string,finished:boolean)=>void}){
 const panel=React.useRef<HTMLElement>(null);
 useEffect(()=>{panel.current?.scrollIntoView({block:'start'});},[]);
 const [dirty,setDirty]=useState(false);
 const [extra,setExtra]=useState(''),[note,setNote]=useState('');
 useEffect(()=>{
  if(!dirty&&!openTasks(row).length)return;
  function guard(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true}
  window.addEventListener('beforeunload',guard);
  return ()=>window.removeEventListener('beforeunload',guard);
 },[dirty,row]);
 const r=row.original,closing=!focus,active=focus?taskFor(row,focus):null,last=active?.detail;
 const tasks=row.issues.map(i=>taskFor(row,i));
 const pinned=tasks.find(t=>t.complete&&needsDecision(t.issue)&&t.issue!==focus)?.detail?.draft;
 const draft=pinned||last?.draft||row.history.find(h=>!h.detail.issue)?.detail?.draft;
 const [team,setTeam]=useState(active?.team||row.history[0]?.detail.team||teams[0]),[owner,setOwner]=useState(last?.owner||''),[due,setDue]=useState(last?.due||'');
 const [status,setStatus]=useState(!last||active?.complete||last.stage===stages[0]?'En revisión':last.stage),[reason,explain]=useState('');
 const [mode,change]=useState(draft?.mode||''),[clientId,pick]=useState(draft?.clientId||'');
 const [name,setName]=useState(draft?.name??r.name),[phone,setPhone]=useState(draft?.phone??r.phone),[cars,setCars]=useState(draft?.cars??r.cars);
 const [approved,approve]=useState(false),[error,fail]=useState('');
 const [findings,setFindings]=useState<Finding[]>(()=>tasks.map(t=>t.detail?.draft?.findings.find((f:Finding)=>f.issue===t.issue)??
  row.history.find(h=>!h.detail.issue)?.detail.draft?.findings.find(f=>f.issue===t.issue)??{issue:t.issue,option:'',values:{}}));
 const kind=inactiveKind(r.status),matches=relatedContacts(row,clients,rows);
 const target=clients.find(c=>c.id===clientId);
 const invalid=findings.map(f=>checkFinding(f.issue,f,mode));
 const base={record:row.id,version:row.review_version,team,owner,reason};
 const contact=mode==='link'?target?.whatsapp||target?.phone||'':phone;
 const needPhone=mode==='create'&&!kind||findings.some(f=>issuePlan(f.issue).code==='contact');
 const needsCard=closing||needsDecision(focus);
 const cardError=!mode?'Elige qué hacer con la ficha.':mode==='link'&&!target?'Selecciona una ficha.':
  mode==='create'&&name.trim().length<2?'Completa el nombre.':
  (needPhone||mode==='create'&&!!phone)&&!phoneInfo(contact).valid?'Verifica el teléfono internacional antes de resolver.':'';
 const problem=!owner.trim()?'Indica el responsable.':reason.trim().length<3?'Documenta el respaldo de la decisión.':
  needsCard&&cardError?cardError:closing?(openTasks(row).length?'Quedan observaciones pendientes.':''):invalid[row.issues.indexOf(focus)];
 function update(i:number,item:Finding){setFindings(old=>old.map((f,n)=>i===n?item:f));}
 async function submit(resolve:boolean){
  if(busy||!owner.trim()||reason.trim().length<3||resolve&&(!approved||problem))return;
  const decision=mode==='link'?{mode,clientId}:{mode,name,phone,cars};
  const ok=await save(closing?{action:'monthlyResolve',data:{...base,approved:true,decision,findings}}:
   {action:'monthlyFollowUp',data:{...base,issue:focus,stage:resolve?'Resuelta':status,due:resolve?'':due,draft:{mode,clientId,name,phone,cars,findings}}});
  if(ok){
   done(closing?'Expediente cerrado. Saldos sin cambios.':resolve?(openTasks(row).length===1?'Observación resuelta. Selecciona el expediente en «Listo para cierre» para confirmar la ficha.':'Observación resuelta. Las demás continúan abiertas.'):'Seguimiento guardado.',!closing&&resolve&&openTasks(row).length===1);
  }
  else{approve(false);fail('No se pudo guardar. Revisa el aviso de Cobranza y vuelve a la lista para actualizar.');}
 }
 return <section ref={panel} data-review-dirty={dirty} data-review-open={!!openTasks(row).length} className="mi-resolution" onChange={e=>{setDirty(true);if((e.target as HTMLInputElement).type!=='checkbox')approve(false)}}>
  <button type="button" disabled={busy} onClick={()=>{if(discardReview())close()}}>Volver a pendientes</button>
  <h3>{r.name} · {row.period} · fila {r.line}</h3>
  <p>{r.status||'Sin estado'} · Teléfono {r.phone||'sin registrar'} · Autos {r.cars||'—'}</p>
  <div className="review-areas">{[['Monto mensual (C)',money(r.amount)],['Total (D)',money(r.total)],['Diferencia',delta(r)],['IVA / renovación',(r.vat||'—')+' / '+(r.renewal||'—')]].map(([k,v])=><div key={k}>{k}<b>{v}</b></div>)}</div>
  {(r.amount==null||r.total==null)&&<p>Valores originales · Monto {r.originalAmount||'vacío'} · Total {r.originalTotal||'vacío'}</p>}
  <p>Nota original · {r.note||'Sin nota'}</p>
  {!!matches.clients.length&&<p>Posibles fichas coincidentes · {matches.clients.map(c=>c.name+' '+c.phone).join(' / ')}</p>}
  {!!matches.rows.length&&<p>Otros registros por comparar · {matches.rows.map(m=>m.original.name+' ('+m.period+', fila '+m.original.line+')').join(' / ')}</p>}
  <small>Expediente {row.id}</small>
  {!!openTasks(row).length&&<p role="status">Quedan {openTasks(row).length} observaciones pendientes. El cierre está bloqueado.</p>}
  <details><summary>Agregar observación</summary>
   <div className="mi-tools"><label>Nuevo motivo<Dropdown value={extra} onChange={e=>setExtra(e.target.value)}>
    <option value="">Elige el motivo</option>{issueNames.filter(i=>!row.issues.includes(i)).map(i=><option key={i}>{i}</option>)}
   </Dropdown></label>
   <label>Fundamento sin datos sensibles<input value={note} maxLength={500} onChange={e=>setNote(e.target.value)}/></label>
   <button disabled={busy||!extra||note.trim().length<3} type="button" onClick={async()=>{
    if(!window.confirm('Se agregará la observación y volverás a la lista. Se descartarán otras ediciones sin guardar. ¿Continuar?'))return;
    if(await save({action:'monthlyAddIssue',data:{record:row.id,version:row.review_version,issue:extra,reason:note}}))
      done('Observación agregada · '+issuePlan(extra).team,false);
   }}>Registrar observación</button></div>
   {extra&&<p>{issuePlan(extra).team} · {issuePlan(extra).check}</p>}
  </details>
  <h4>Observaciones · {tasks.filter(t=>t.complete).length} de {tasks.length} resueltas</h4>
  {tasks.map(t=>{const plan=issuePlan(t.issue),result=findings.find(f=>f.issue===t.issue)!;return <article key={t.issue}>
   <strong>{t.issue} · {t.team} · {t.stage}</strong>
   <p>{plan.why} {plan.check}</p>
   {t.detail&&<p>{t.owner} · {t.detail.reason}</p>}
   {t.complete&&<p>{result.option}{Object.entries(result.values).map(([k,v])=><span key={k}> · {fieldNames[k]} {['start','end'].includes(k)?v:money(Number(v))}</span>)}</p>}
   {focus!==t.issue&&<button type="button" disabled={busy} onClick={()=>{if(discardReview(false))switchTo(t.issue)}}>{t.complete?'Revisar resolución':'Gestionar'} · {t.issue}</button>}
  </article>})}
  {!closing&&!openTasks(row).length&&<button type="button" onClick={()=>{if(discardReview())switchTo('')}}>Ir al cierre</button>}
  {!!row.history.length&&<details><summary>Historial de gestión ({row.history.length})</summary>{row.history.map((h,i)=><article key={i}>
   <b>{h.detail.issue} · {h.detail.stage} · {h.detail.team} · {h.detail.owner||'Sin responsable'}</b>
   <p>{h.detail.reason}</p><small>{h.actor} · {new Date(h.at).toLocaleString('es-CL',{timeZone:'America/Santiago'})} {h.detail.due&&' · Seguimiento '+h.detail.due}</small>
  </article>)}</details>}
  <h4>{closing?'Cierre del expediente':focus}</h4>
  {active?.complete&&<p>Para corregir esta resolución, documenta el motivo y reabre la observación. El historial se conserva.</p>}
  {last?.draft&&!active?.complete&&<p>Borrador recuperado. Verifica el resultado antes de resolver.</p>}
  <small>El responsable se indica manualmente. El historial también conserva la cuenta que registra la gestión.</small>
  <div className="mi-tools">
   <label>Área<Dropdown value={team} onChange={e=>setTeam(e.target.value)}>{teams.map(t=><option key={t}>{t}</option>)}</Dropdown></label>
   <label>Responsable<input maxLength={100} placeholder="Nombre del revisor (obligatorio)" value={owner} onChange={e=>setOwner(e.target.value)}/></label>
  </div>
  <label>Fundamento o referencia del comprobante<textarea rows={3} maxLength={2000} value={reason} onChange={e=>explain(e.target.value)}/></label>
  {!closing&&<details open={active?.complete}><summary>{active?.complete?'Reabrir observación':'Asignar, derivar o marcar falta de respaldo sin cerrar'}</summary>
   <div className="mi-tools"><label>Estado de gestión<Dropdown value={status} onChange={e=>setStatus(e.target.value)}>{stages.slice(1).map(t=><option key={t}>{t}</option>)}</Dropdown></label>
    <label>Próxima revisión<input type="date" value={due} onChange={e=>setDue(e.target.value)}/></label></div>
   {(!owner.trim()||reason.trim().length<3)&&<p>Completa el responsable y el fundamento para guardar.</p>}
   <small>Se guarda la gestión y el formulario como borrador para que el siguiente responsable pueda continuar. No se envían solicitudes.</small>
   <button type="button" disabled={busy||!owner.trim()||reason.trim().length<3} onClick={()=>void submit(false)}>{active?.complete?'Reabrir observación':'Guardar seguimiento'}</button>
  </details>}
  {!active?.complete&&<>
  <h4>Regularizar el registro</h4>
  <p>Documenta la revisión comercial. Los importes son referencias del historial. No se registran pagos, deudas ni envíos.</p>
  {findings.map((f,i)=>{if(f.issue!==focus)return null;const plan=issuePlan(f.issue);return <article key={f.issue}>
   <label>{f.issue}<Dropdown value={f.option} onChange={e=>update(i,{...f,option:e.target.value,values:{}})}>
    <option value="">Selecciona el resultado</option>{plan.options.map(v=><option key={v}>{v}</option>)}</Dropdown></label>
   {f.option&&<div className="mi-tools">{requiredFields(f.issue,f.option).map(key=><label key={key}>{fieldNames[key]}
    <input type={['start','end'].includes(key)?'month':'number'} min={['start','end'].includes(key)?undefined:0}
      value={f.values[key]??''} onChange={e=>update(i,{...f,values:{...f.values,[key]:e.target.value}})}/></label>)}</div>}
   {f.option&&invalid[i]&&<small>{invalid[i]}</small>}
  </article>})}
  {needsCard&&<fieldset disabled={!!pinned}><legend>{pinned?'Ficha verificada. Para cambiarla, reabre la observación correspondiente.':'Ficha del cliente'}</legend>
  <label>Decisión<Dropdown aria-label="Decisión" value={mode} onChange={e=>change(e.target.value)}>
   <option value="">Selecciona una acción</option><option value="link">Vincular a ficha existente</option>
   <option value="create">Crear ficha {kind?inactiveLabel(kind):'activa'} sin cargos</option>
  </Dropdown></label>
  {mode==='link'&&<label>Ficha existente<Dropdown aria-label="Ficha existente" value={clientId} onChange={e=>pick(e.target.value)}>
   <option value="">Verifica el cliente</option>{clients.map(c=><option value={c.id} key={c.id}>{c.name} · {c.phone||c.legacy_ref||c.id} · {c.active?'Activo':inactiveLabel(c.lifecycle)}</option>)}</Dropdown>
   <small>La vinculación conserva los datos y el estado actual de la ficha.</small></label>}
  {mode==='create'&&<div className="mi-tools">
   <label>Nombre<input value={name} onChange={e=>setName(e.target.value)}/></label>
   <label>Teléfono internacional<input value={phone} onChange={e=>setPhone(e.target.value)}/></label>
   <label>Autos<input value={cars} onChange={e=>setCars(e.target.value)}/></label>
  </div>}
  </fieldset>}
  {problem&&<p>{problem}</p>}
  <label><input type="checkbox" disabled={busy||!!problem} checked={approved} onChange={e=>approve(e.target.checked)}/> {closing?'Confirmo la identidad y el cierre del expediente.':'Confirmo el resultado de esta observación.'}</label>
  <button type="button" className="primary" disabled={busy||!approved||!!problem} onClick={()=>void submit(true)}>{closing?'Cerrar expediente':'Resolver observación'}</button></>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
