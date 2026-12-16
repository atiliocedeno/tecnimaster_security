import React,{useMemo,useState} from 'react';
import type {Client} from './logic';
import {monthlyBook} from './monthly-xlsx.mjs';
import {reviewMonthly,cleanName} from './monthly-review.mjs';
import './monthly-import.css';

type Book=Awaited<ReturnType<typeof monthlyBook>>;
type Source=Awaited<ReturnType<Book['read']>>;
type Props={clients:Client[];busy:boolean;save:(body:unknown)=>Promise<boolean>};
const clp=(n:number|null)=>n===null?'—':'$'+n.toLocaleString('es-CL');
const mask=(n:string)=>n?'•••• '+n.slice(-4):'Revisar teléfono';
export function MonthlyImport({clients,busy,save}:Props){
 const [book,setBook]=useState<Book|null>(null),[period,setPeriod]=useState('');
 const [source,setSource]=useState<{current:Source;previous:Source;comparison:string}|null>(null);
 const [selected,select]=useState<number[]>([]),[filter,filterBy]=useState('all'),[query,search]=useState('');
 const [confirming,confirm]=useState(false),[ack,accept]=useState(false),[reading,read]=useState(false);
 const [error,fail]=useState(''),[notice,notify]=useState('');
 const {reviewed,absent}=useMemo(()=>reviewMonthly(source?.current??[],source?.previous??[],clients),[source,clients]);
 type Row=typeof reviewed[number];
 const fresh=(r:Row)=>!!source?.comparison&&!r.prior&&!r.existing;
 const groups:[string,string,(r:Row)=>boolean][]=[
  ['all','Todas',()=>true],['clear','Sin observaciones',r=>r.eligible&&!fresh(r)],
  ['new','Posibles altas',fresh],['existing','Ya en Cobranza',r=>r.existing],
  ['identity','Cruces de identidad',r=>r.identity||r.duplicate],['contact','Contactos por revisar',r=>r.contact],
  ['payment','Pagos por conciliar',r=>r.reconcile],['notice','Último aviso',r=>r.state==='ULTIMO AVISO'],
  ['other','Abonos y coberturas',r=>['ABONO','MES POR ADELANTADO','ANO COMPLETO'].includes(r.state)],
  ['blocked','Bloqueadas',r=>!r.eligible],['chosen','Seleccionadas',r=>selected.includes(r.line)]
 ];
 const chosen=reviewed.filter(r=>selected.includes(r.line)&&r.eligible);
 const countLabel=chosen.length===1?'1 ficha':chosen.length+' fichas';
 const match=groups.find(g=>g[0]===filter)![2];
 const visible=confirming?chosen:reviewed.filter(r=>match(r)&&(!query.trim()||r.key.includes(cleanName(query))||String(r.line)===query.trim()));
 const locked=busy||reading;
 function reset(){
  setSource(null);select([]);confirm(false);accept(false);fail('');notify('');filterBy('all');search('');
 }
 async function open(input:File|Book,index=0){
  reset();read(true);
  try{
   const next=input instanceof File?await monthlyBook(input):input;
   setBook(next);
   const sheet=next.sheets[index];
   setPeriod(sheet.period);
   const date=new Date(sheet.period+'-01T00:00:00Z');
   date.setUTCMonth(date.getUTCMonth()-1);
   const prev=next.sheets.find((s:{period:string})=>s.period===date.toISOString().slice(0,7));
   const current=await next.read(sheet);
   const previous=prev?await next.read(prev):[];
   setSource({current,previous,comparison:prev?.period??''});
  }catch(e){fail(e instanceof Error?e.message:'No se pudo leer el archivo.');}
  finally{read(false);}
 }
 async function commit(){
  if(!confirming||!ack||locked||!chosen.length||chosen.length!==selected.length)return;
  const rows=chosen.map(r=>({line:r.line,name:r.name,cars:r.cars,phone:r.number,status:r.state,amount:r.amount,total:r.total}));
  const ok=await save({action:'monthlyContacts',data:{period,rows,approved:true}});
  accept(false);
  if(ok){reset();setBook(null);notify((rows.length===1?'Se creó 1 ficha':'Se crearon '+rows.length+' fichas')+' sin cargos, pagos ni mensajes.');}
  else fail('No se confirmó el lote. Revisa el aviso de Cobranza y actualiza antes de repetir.');
 }
 return <section className="tm-import" aria-label="Importar mensualidades desde Excel">
  <h3>Revisar mensualidades de Excel</h3>
  <p>El libro se lee en este navegador. Solo se guardan fichas nuevas que apruebes. No se crean cargos ni pagos, ni se envían mensajes.</p>
  <div className="mi-tools">
   <label>Libro de mensualidades<input type="file" accept=".xlsx" disabled={locked||confirming} onChange={e=>{
    const f=e.target.files?.[0];e.target.value='';if(f){setBook(null);void open(f);}
   }}/></label>
   {book&&<label>Hoja<select value={period} disabled={locked||confirming} onChange={e=>void open(book,e.target.selectedIndex)}>
     {book.sheets.map((s:{period:string;label:string})=><option key={s.period} value={s.period}>{s.label}</option>)}</select></label>}
   {book&&<button type="button" disabled={locked} onClick={()=>{reset();setBook(null);}}>Descartar libro</button>}
  </div>
  {reading&&<p role="status">Leyendo las columnas de mensualidades…</p>}
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {source&&<>
   <p>{reviewed.length} filas · {source.comparison?'Comparación con '+source.comparison:'Sin hoja del mes anterior. Solo se compara con Cobranza.'} · {clients.length} fichas en Cobranza</p>
   {!confirming&&<>
    <div className="mi-tools">
     <label>Filtrar<select value={filter} onChange={e=>filterBy(e.target.value)}>{groups.map(([key,title,test])=><option key={key} value={key}>{title} ({reviewed.filter(test).length})</option>)}</select></label>
     <label>Buscar<input type="search" placeholder="Nombre o fila" value={query} onChange={e=>search(e.target.value)}/></label>
     <span>{visible.length} visibles</span>
    </div>
    <p>Los filtros pueden coincidir. Solo se admiten filas PAGO con monto y total iguales, teléfono válido y sin conflictos. El total de la columna D no acredita un pago. Las notas y columnas bancarias se excluyen.</p>
    {!!absent.length&&<details><summary>{absent.length} del mes anterior sin coincidencia</summary>
     <p>Estas fichas no se eliminan ni se modifican.</p>{absent.map(r=><p key={r.line}>Fila {r.line} · {r.name} · {r.status||'Sin estado'}</p>)}</details>}
   </>}
   {confirming&&<h4>Revisión final · {countLabel} de {period}</h4>}
   <div className="mi-scroll" key={String(confirming)+filter+query}>
    <table><thead><tr>{!confirming&&<th>Alta</th>}<th>Fila</th><th>Cliente</th><th>Estado</th><th>Monto C</th><th>Total D</th><th>Revisión</th></tr></thead>
     <tbody>{visible.map(r=><tr key={r.line}>
      {!confirming&&<td><input type="checkbox" aria-label={'Seleccionar fila '+r.line} disabled={!r.eligible||locked} checked={selected.includes(r.line)&&r.eligible} onChange={e=>select(e.target.checked?[...selected,r.line]:selected.filter(n=>n!==r.line))}/></td>}
      <td>{r.line}</td><td>{r.name}<small>{mask(r.number)} · Autos {r.cars||'—'}</small></td>
      <td>{r.status||'Sin estado'}</td><td>{clp(r.amount)}</td><td>{clp(r.total)}</td>
      <td>{r.issues.join(' · ')||(fresh(r)?'Posible alta. Verifica la identidad.':'Sin observaciones')}
       {r.prior&&<small>Anterior · fila {r.prior.line} · {r.prior.name} · {r.prior.status||'Sin estado'} · {clp(r.prior.amount)}</small>}</td>
     </tr>)}</tbody>
    </table>{!visible.length&&<p>No hay filas para esta selección.</p>}
   </div>
   <div className="mi-tools">
    {confirming?<><label><input type="checkbox" checked={ack} disabled={locked} onChange={e=>accept(e.target.checked)}/> Verifiqué las identidades y apruebo crear {countLabel} sin saldos en la cartera activa.</label>
      <button type="button" disabled={locked} onClick={()=>{confirm(false);accept(false);fail('');}}>Volver</button>
      <button type="button" className="primary" disabled={!ack||locked||!chosen.length||chosen.length!==selected.length} onClick={()=>void commit()}>Guardar {countLabel}</button></>:
     <><strong>{chosen.length} seleccionadas</strong><button type="button" disabled={locked||!selected.length} onClick={()=>select([])}>Quitar selección</button>
      <button type="button" className="primary" disabled={locked||!chosen.length} onClick={()=>{select(chosen.map(r=>r.line));confirm(true);accept(false);}}>Revisar selección</button></>}
   </div>
  </>}
 </section>;
}
