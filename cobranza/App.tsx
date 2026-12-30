import {ClientDirectory} from './ClientDirectory';
import {Dropdown} from './Dropdown';
import {Movements} from './Movements';
import './workspace.css';
import {request as apiRequest} from "./request";
import {MonthlyFinance} from './MonthlyFinance';
import {MonthlyPending,discardReview} from "./MonthlyPending";
import {MonthlyImport} from './MonthlyImport';
import {MessageBell} from './MessageBell';
import {upcomingMonthly} from './monthly-template.mjs';
import {DemoLoader} from './DemoLoader';
import {ServiceWorkspace} from './ServiceWorkspace';
import {saveAndRefresh} from './save-flow.mjs';
import {FeedbackContext} from './Modal';
import {fetchData,mergeClient} from './data-client';
import {MonthlyView} from './MonthlyView';
import {advanceCoverage} from './advance.mjs';
import logo from './logo.webp';
import {WhatsAppComposer} from './WhatsAppComposer';
import {CLIENT_STATUSES,clientStatusLabel} from './client-status.mjs';
import React,{useEffect,useState,useRef} from 'react';
import {LayoutDashboard,Users,Wallet,FileDown,MessageCircle,Search,Plus,ArrowUpRight,Check,SlidersHorizontal,X,Upload,ChevronRight,RefreshCw} from 'lucide-react';
import {Client,Invoice,Data,money,today,dueFor,deadline,status,debt,phoneValid} from './logic';
import {ClientForm,InvoiceForm,ClientPanel,ExtraSection} from './Manage';
import {Summary} from './SummaryView';
import {datesFor,displayPhone,phoneInfo} from './calculations.mjs';
const empty:Data={clients:[],invoices:[],vehicles:[],payments:[],events:[],settings:{renewal_amount:20000,renewal_tax_mode:'unknown'},contactWarnings:[],imported:false,sourceCount:267};
export default function App(){
 const [data,setData]=useState<Data>(empty),[tab,changeTab]=useState('Resumen'),[query,setQuery]=useState(''),[filter,setFilter]=useState('Todos'),[adminFilter,setAdminFilter]=useState('Todos'),[period,setPeriod]=useState('Todos'),[selected,setSelected]=useState<string[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[client,setClient]=useState<Client|null>(null),[bill,setBill]=useState<Invoice|null>(null),[detail,setDetail]=useState<Client|null>(null),[wa,setWa]=useState(false),[waIds,setWaIds]=useState<string[]|null>(null),[page,setPage]=useState(1);
 const [demoRevision,setDemoRevision]=useState(0);
 const [opening,setOpening]=useState(false),[stale,setStale]=useState(false),request=useRef(0);
 async function load(){
  setLoading(true);setError('');
  try{let next=await fetchData(tab==='Historial de pagos'?'payments':'overview');
   const id=detail?.id||bill?.clientId||client?.id;
   if(id&&next.clients.some(c=>c.id===id))next=mergeClient(next,await fetchData('client',id),id);
   setData(next);setStale(false);
  }finally{setLoading(false);}
 }
 useEffect(()=>{load().catch(e=>setError(e.message))},[]);
 useEffect(()=>{if(tab!=='Historial de pagos')return;let cancelled=false;setLoading(true);
  fetchData('payments').then(next=>{if(!cancelled)setData(base=>({...base,payments:next.payments}))}).catch(e=>{if(!cancelled)setError(e.message)}).finally(()=>{if(!cancelled)setLoading(false)});
  return()=>{cancelled=true;setLoading(false)};
 },[tab]);
 function setTab(next:string){if(next!==tab&&discardReview()){if(portfolioId){focusClient('');setQuery('')}changeTab(next)}}
 useEffect(()=>{setPage(1);setSelected([])},[query,filter,adminFilter,period,tab]);
 useEffect(()=>{if(!stale)setError('')},[client?.id,bill?.id,detail?.id,wa]);
 const [initialClientTab,setInitialClientTab]=useState('Cargos');
 async function openRecord(c:Client,i?:Invoice,initialTab='Cargos'){
  const token=++request.current;setOpening(true);setError('');
  try{const part=await fetchData('client',c.id);if(token!==request.current)return;
   setData(base=>mergeClient(base,part,c.id));if(i)setBill(part.invoices.find(v=>v.id===i.id)||i);else {setInitialClientTab(initialTab);setDetail(part.clients[0]||c);}
  }catch(e){setError((e as Error).message)}finally{if(token===request.current)setOpening(false);}
 }
 function openInvoice(i:Invoice){const c=data.clients.find(c=>c.id===i.clientId);if(c)void openRecord(c,i);}
 async function mutate(body:unknown){
  if(stale){setError('Actualiza los saldos con Reintentar antes de registrar otra operación.');return false;}
  setBusy(true);setError('');
  try{
   const outcome=await saveAndRefresh(async()=>{
   const r=await apiRequest('/api/cobranza',{method:'POST',headers:{'Content-Type':'application/json','X-Cobranza-Request':'1'},body:JSON.stringify(body)});
   const d=await r.json();if(r.status===401)window.dispatchEvent(new Event('session-expired'));
   if(!r.ok)throw Error(d.error||'No se pudo guardar.');
   },load);
   if(outcome.refreshed)setNotice('Cambios guardados y datos actualizados');
   else{setStale(true);setError('El cambio se guardó, pero no pudimos actualizar la vista. Pulsa Reintentar antes de registrar otra operación.');setNotice('Cambio guardado. Actualización pendiente.');}
   return true;
  }catch(e){setError((e as Error).message);return false;}finally{setBusy(false);}
 }
 const invoices=data.invoices.filter(i=>!i.voided&&(i.kind||'monthly')==='monthly'&&(period==='Todos'||i.period===period)),confirmed=invoices.filter(i=>!i.review),overdue=confirmed.filter(i=>debt(i)>0),totalDebt=overdue.reduce((s,i)=>s+debt(i),0),totalBilled=confirmed.reduce((s,i)=>s+i.amount,0),totalPaid=confirmed.reduce((s,i)=>s+i.paid,0),review=invoices.filter(i=>i.review).length;
 const [portfolioId,focusClient]=useState('');
 const rows=data.clients.filter(c=>(!portfolioId||c.id===portfolioId)&&c.active===1&&(adminFilter==='Todos'||(c.admin_status||'SIN ESTADO')===adminFilter)).map(c=>{const bills=invoices.filter(i=>i.clientId===c.id);return {...c,bills,balance:bills.reduce((s,i)=>s+debt(i),0),review:bills.some(i=>i.review),pending:bills.some(i=>['Pendiente','Pago parcial'].includes(status(i)))};}).filter(c=>(c.name+' '+c.phone).toLowerCase().includes(query.toLowerCase())).filter(c=>filter==='Todos'||filter==='En mora'&&c.balance>0||filter==='Pendientes'&&c.pending&&!c.balance&&!c.review||filter==='Por revisar'&&c.review||filter==='Al día'&&!c.review&&!c.balance&&!c.pending&&c.bills.length>0);
 // Preview can prepare drafts even though outbound messaging stays disabled.
 const canPrepare=import.meta.env.COBRANZA_PREVIEW||!data.messagingDisabled;
 const eligible=!canPrepare?[]:rows.filter(c=>c.balance>0&&c.active===1);
 const chosen=eligible.filter(c=>selected.includes(c.id));
 const ready=chosen.filter(c=>!c.review&&['whatsapp','both'].includes(c.delivery_method||'whatsapp')&&phoneValid(c.whatsapp||c.phone));
 const pages=Math.max(1,Math.ceil(rows.length/12));const visible=rows.slice((page-1)*12,page*12);
 function exportCSV(kind='cartera',source:(Client&{bills:Invoice[]})[]=rows){let records:(string|number)[][]=kind==='metricas'?[['Métrica','Valor','Periodo'],['Deuda vencida confirmada',totalDebt,period],['Clientes en mora',new Set(overdue.map(i=>i.clientId)).size,period],['Pagos confirmados',totalPaid,period],['Cargos confirmados',totalBilled,period],['Cargos por revisar',review,period]]:[['Cliente','WhatsApp','Periodo','Vencimiento','Plazo hasta','Cargo CLP','Pagado CLP','Saldo CLP','Estado','Estado original','Estado administrativo','Notas'],...source.flatMap(c=>c.bills.map(i=>[c.name,c.whatsapp||c.phone,i.period,i.due,deadline(i),i.amount,i.paid,i.amount-i.paid,status(i),i.sourceStatus,clientStatusLabel(c.admin_status),c.notes]))];const csv='\uFEFF'+records.map(r=>r.map(v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"').join(';')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`${kind}-${today()}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 function newClient(){setClient({id:crypto.randomUUID(),name:'',phone:'',cars:'',notes:'',active:1})}
 function newBill(c:Client){const p=today().slice(0,7);setBill({id:crypto.randomUUID(),clientId:c.id,period:p,...datesFor(c,p),amount:0,paid:0,review:1,sourceStatus:'',version:0,kind:'monthly',tax_mode:'unknown',from_vehicles:data.vehicles.some(v=>v.client_id===c.id&&v.status==='active')})}
 const nav=[
  {name:'Resumen',icon:LayoutDashboard},{name:'Cartera',icon:Wallet},{name:'Clientes',icon:Users},
  {name:'Vista mensual',icon:LayoutDashboard},{name:'Pagos por validar',icon:Check},{name:'Historial de pagos',icon:Wallet},
  {name:'Ingresos',icon:Wallet},{name:'Renovaciones anuales',icon:RefreshCw},{name:'Servicios y agenda',icon:LayoutDashboard},
  {name:'Clientes retirados',icon:Users},{name:'Reportes',icon:FileDown},{name:'Movimientos',icon:Wallet}
 ];
 return <FeedbackContext.Provider value={{error,busy,retry:()=>load().catch(e=>setError(e.message))}}><div className="shell"><aside><a className="brand" href={import.meta.env.VITE_TEC_QA==="1"?"/":"https://tecnimastersecurity.com/"} aria-label="Tecnimaster Security, inicio"><img src={logo} alt="Tecnimaster Security"/><span>Cobranza</span></a><label className="mobile-navigation">Ir a sección<Dropdown value={tab} onChange={e=>setTab(e.target.value)}>{nav.map(n=><option key={n.name}>{n.name}</option>)}</Dropdown></label><nav aria-label="Secciones de Cobranzas">{nav.map(n=><button key={n.name} title={n.name} aria-current={tab===n.name?"page":undefined} className={tab===n.name?'active':''} onClick={()=>setTab(n.name)}><n.icon size={19}/>{n.name}{n.name==='Cartera'&&<span className="nav-count">{new Set(overdue.filter(i=>data.clients.some(c=>c.id===i.clientId&&c.active)).map(i=>i.clientId)).size}</span>}</button>)}</nav><div className="sidebar-bottom"><div className="connection"><i/> {loading?'Conectando…':error?'Revisar conexión':import.meta.env.COBRANZA_PREVIEW?'Base local de prueba':'Base de datos conectada'}</div><p>Fechas individuales por cliente<br/>Cargos históricos conservados</p><div className="profile"><span>AD</span><div>Administración<small>{import.meta.env.COBRANZA_PREVIEW?'Simulación':'Espacio privado'}</small></div></div></div></aside><main><section className="content"><div className="page-heading"><div><h1>{tab==='Resumen'?'Resumen de mensualidades':tab}</h1><p className="heading-date">{new Date().toLocaleDateString('es-CL',{weekday:'long',day:'numeric',month:'long',timeZone:'America/Santiago'})}</p></div><div className="heading-actions">{data.waTestEnabled&&<MessageBell clients={data.clients} onOpen={c=>void openRecord(c,undefined,'Conversación')}/>}<button className="primary" onClick={newClient}><Plus size={17}/> Nuevo cliente</button></div></div>
 {opening&&<p role="status">Cargando ficha del cliente…</p>}{error&&!client&&!bill&&!detail&&<div className="alert error" role="alert">{error}<button onClick={()=>load().catch(e=>setError(e.message))}>Reintentar</button></div>}{notice&&<div className="toast" role="status">{notice}<button aria-label="Cerrar aviso" onClick={()=>setNotice('')}><X size={14}/></button></div>}
 {['Cartera','Reportes'].includes(tab)&&<div className="metrics"><article className="metric featured"><div>Mensualidades vencidas <Wallet size={18}/></div><strong>{money(totalDebt)}</strong><span><i/> Saldo confirmado en mora</span></article><article className="metric"><div>Activos en mora <Users size={18}/></div><strong>{new Set(overdue.filter(i=>data.clients.some(c=>c.id===i.clientId&&c.active)).map(i=>i.clientId)).size}<small> / {data.clients.filter(c=>c.active).length}</small></strong><span>{new Set(overdue.filter(i=>data.clients.some(c=>c.id===i.clientId&&!c.active)).map(i=>i.clientId)).size} retirados con deuda adicional</span></article><article className="metric"><div>Pagos confirmados <Check size={18}/></div><strong>{money(totalPaid)}</strong><span>{totalBilled?Math.round(totalPaid/totalBilled*100):0}% de los cargos confirmados</span></article><article className="metric"><div>Pendientes de revisión <SlidersHorizontal size={18}/></div><strong>{review}</strong><span>Mensualidades por confirmar</span></article></div>}
 {['Resumen','Cartera','Reportes'].includes(tab)&&<div className="scope"><span><i/> Mensualidades CLP · Incluye deuda de retirados · Excluye cargos por revisar</span><label>Periodo <Dropdown value={period} onChange={e=>setPeriod(e.target.value)}><option>Todos</option>{Array.from(new Set(data.invoices.filter(i=>!i.voided&&(i.kind||'monthly')==='monthly').map(i=>i.period))).sort().reverse().map(p=><option key={p}>{p}</option>)}</Dropdown></label></div>}
 {tab==='Clientes'?<ClientDirectory data={data} loading={loading} open={(c,t)=>void openRecord(c,undefined,t)} edit={setClient}
   report={clients=>exportCSV('cargos-clientes',clients.map(c=>{
    const bills=data.invoices.filter(i=>i.clientId===c.id&&!i.voided&&(i.kind||'monthly')==='monthly');
    return {...c,bills};
   }))}
   portfolio={c=>{if(discardReview()){focusClient(c.id);setQuery(c.name);setPeriod('Todos');setFilter('Todos');setAdminFilter('Todos');changeTab('Cartera')}}}/>:
  tab==='Movimientos'?<Movements/>:['Servicios y agenda','Pagos por validar','Ingresos'].includes(tab)?<ServiceWorkspace key={tab+demoRevision} tab={tab} clients={data.clients} onChanged={load}/>:['Clientes retirados','Renovaciones anuales','Historial de pagos'].includes(tab)?<ExtraSection tab={tab} data={data} onDetail={c=>void openRecord(c)} onInvoice={openInvoice} save={mutate}/>: tab==='Vista mensual'?<MonthlyView data={data} onInvoice={openInvoice} onDetail={c=>void openRecord(c)}/>:tab==='Resumen'?<Summary data={data} period={period} onDetail={c=>void openRecord(c)}/>:tab==='Reportes'?<div className="report-grid"><article className="panel"><div className="panel-heading"><div><h2>Antigüedad de la deuda</h2><p>Desde el fin del plazo de pago</p></div><span className="pill">CLP</span></div>{[[1,30],[31,60],[61,90],[91,99999]].map(([min,max])=>{const sum=overdue.filter(i=>{const days=Math.floor((Date.parse(today())-Date.parse(deadline(i)))/86400000);return days>=min&&days<=max}).reduce((s,i)=>s+debt(i),0);return <div className="bar-row" key={min}><div><span>{min===91?'Más de 90':`${min}–${max}`} días</span><strong>{money(sum)}</strong></div><div className="track"><span style={{width:totalDebt?`${sum/totalDebt*100}%`:'0%'}}/></div></div>})}</article><article className="panel"><h2>Descarga tus reportes</h2><p>CSV compatible con Excel. El detalle de cartera incluye clientes activos y respeta los filtros. Las métricas incluyen también deuda de retirados; su detalle está en Clientes retirados.</p><button className="download" onClick={()=>exportCSV()}><FileDown/><div><strong>Detalle de cartera</strong><small>Clientes, cargos, pagos y saldos</small></div><ArrowUpRight/></button><button className="download" onClick={()=>exportCSV('metricas')}><LayoutDashboard/><div><strong>Resumen de métricas</strong><small>Totales del periodo seleccionado</small></div><ArrowUpRight/></button></article></div>:<section className="panel table-panel"><div className="panel-heading"><div><h2>Mensualidades y cobranza <span className="count">{rows.length}</span></h2><p>Selecciona los destinatarios o abre un vencimiento para revisar el cargo y registrar un pago.</p></div><button className="outline" onClick={()=>exportCSV()}><FileDown size={16}/> Descargar reporte</button></div>{canPrepare&&<div className="whatsapp-bulk"><button onClick={()=>{setWaIds(null);setWa(true)}}>Preparar mensajes de toda la cartera (ignora filtros)</button><small>Incluye todos los morosos activos del periodo. Para usar el filtro actual, selecciona los clientes abajo.</small></div>}<div className="toolbar"><div className="tabs">{['Todos','En mora','Pendientes','Por revisar','Al día'].map(f=><button className={filter===f?'selected':''} key={f} onClick={()=>setFilter(f)}>{f}</button>)}</div><Dropdown aria-label="Filtrar etiqueta histórica del Excel" value={adminFilter} onChange={e=>setAdminFilter(e.target.value)}><option value="Todos">Todas las etiquetas del Excel</option>{CLIENT_STATUSES.map(s=><option key={s} value={s}>{clientStatusLabel(s)}</option>)}</Dropdown><label className="search"><Search size={16}/><input placeholder="Buscar nombre o teléfono…" value={query} onChange={e=>{focusClient('');setQuery(e.target.value)}}/></label>{portfolioId&&<button onClick={()=>{focusClient('');setQuery('')}}>Quitar filtro de cliente</button>}</div>{canPrepare&&<div className="whatsapp-bulk"><button disabled={!eligible.length} onClick={()=>setSelected(chosen.length===eligible.length?[]:eligible.map(c=>c.id))}>{chosen.length===eligible.length&&eligible.length?'Quitar selección':`Seleccionar los ${eligible.length} morosos activos`}</button><small>Incluye todas las páginas del filtro. Los retirados no se seleccionan. Seleccionar no envía mensajes.</small></div>}{canPrepare&&selected.length>0&&<div className="selection"><span><strong>{chosen.length}</strong> seleccionados · {ready.length} habilitados para WhatsApp · {chosen.length-ready.length} por corregir · {money(chosen.reduce((s,c)=>s+c.balance,0))}</span><button className="primary" onClick={()=>{setWaIds(selected);setWa(true)}}><MessageCircle size={17}/> Preparar mensajes para los seleccionados ({chosen.length})</button><button onClick={()=>setSelected([])}>Cancelar</button></div>}<div className="table-scroll"><table><thead><tr><th><input aria-label="Seleccionar todos los morosos activos del filtro" title="Incluye todas las páginas del filtro actual" type="checkbox" disabled={!eligible.length} ref={el=>{if(el)el.indeterminate=chosen.length>0&&chosen.length<eligible.length}} checked={eligible.length>0&&eligible.every(c=>selected.includes(c.id))} onChange={e=>setSelected(e.target.checked?eligible.map(c=>c.id):[])}/></th><th>CLIENTE</th><th>CONTACTO</th><th>VENCIMIENTO</th><th>ESTADO DE PAGO</th><th className="num">DEUDA VENCIDA</th><th/></tr></thead><tbody>{visible.map((c,index)=><tr key={c.id}><td><input aria-label={`Seleccionar ${c.name}`} type="checkbox" disabled={!eligible.some(x=>x.id===c.id)} checked={selected.includes(c.id)} onChange={e=>setSelected(e.target.checked?[...selected,c.id]:selected.filter(id=>id!==c.id))}/></td><td><button className="client-name" onClick={()=>void openRecord(c)}><span className={'avatar a'+index%4}>{c.name.split(' ').slice(0,2).map(n=>n[0]).join('')}</span><span>{c.name}<small>Excel · {clientStatusLabel(c.admin_status)}</small>{advanceCoverage(c.id,data.invoices,data.events).some(p=>p>=today().slice(0,7))&&<small>Con meses pagados por adelantado · Ver detalle</small>}</span></button></td><td className="phone">{displayPhone(c.whatsapp||c.phone)}{c.email&&<small className="email-label">{c.email}</small>}</td><td><DueBill bills={c.bills} open={openInvoice}/></td><td><span className={'badge '+(c.balance?'late':c.review?'review':'good')}>{c.balance?'En mora':c.review?'Por revisar':c.pending?'Pendiente':c.bills.length?'Al día':'Sin cargos'}</span></td><td className={'num '+(c.balance?'red':'')}>{money(c.balance)}</td><td><div className="client-row-actions">{(c.balance>0 || (data.waTestEnabled && phoneInfo(c.whatsapp||c.phone).normalized==='+'+data.waTestRecipient && invoices.some(i=>i.clientId===c.id&&upcomingMonthly(i))))&&c.active===1&&canPrepare&&<button className="row-action whatsapp-individual" onClick={()=>{setWaIds([c.id]);setWa(true)}}><MessageCircle size={14}/> Preparar mensaje</button>}<button className="row-action" onClick={()=>void openRecord(c)}>Ver detalle <ChevronRight size={14}/></button></div></td></tr>)}</tbody></table>{!rows.length&&<div className="empty"><Wallet size={30}/><h3>{loading?'Cargando cartera…':'No hay clientes en esta vista'}</h3><p>{data.clients.length?'Prueba con otro filtro o búsqueda.':'Importa tu Excel o agrega tu primer cliente.'}</p></div>}</div><footer className="table-footer"><span>{rows.length?`${(page-1)*12+1}–${Math.min(page*12,rows.length)}`:'0'} de {rows.length} clientes</span><div><button disabled={page===1} onClick={()=>setPage(page-1)}>Anterior</button><span>{page} / {pages}</span><button disabled={page>=pages} onClick={()=>setPage(page+1)}>Siguiente</button></div></footer></section>}
 {(tab==="Resumen"||tab==="Clientes")&&data.monthlyEnabled&&<section className="tm-import"><MonthlyPending key={tab} clients={data.clients} busy={busy||loading||stale} save={mutate}/><MonthlyFinance key={"finance"+tab} invoices={data.invoices} busy={busy||loading||stale} save={mutate}/></section>}
 {(tab==='Resumen'||tab==='Clientes')&&(!data.imported||data.monthlyEnabled)&&<details className="data-tools"><summary>{data.monthlyEnabled?'Importar clientes desde Excel':'Importar datos'}</summary>
 {data.monthlyEnabled&&<MonthlyImport clients={data.clients} busy={busy||loading||stale} save={mutate}/>}
 {!data.messagingDisabled&&<details className="mi-advanced" open={!data.testImportsEnabled}><summary>Opciones avanzadas · JSON y demostración</summary>
 {data.testImportsEnabled&&tab==='Resumen'&&<DemoLoader onChanged={async()=>{await load();setDemoRevision(v=>v+1)}}/>}
 {(!data.imported||data.testImportsEnabled)&&!loading&&<div className="import-banner"><div><Upload size={21}/><div><strong>{data.imported?'Importar casos ficticios adicionales':'Importa la cartera de septiembre de 2026'}</strong><p>{data.imported?'Modo de pruebas. Agrega clientes nuevos; rechaza duplicados y conserva los pagos existentes.':'Selecciona el archivo JSON preparado a partir de tu Excel. Confirma los saldos antes de cobrar.'}</p></div></div><label className="import-file">{busy?'Importando…':'Seleccionar JSON'}<input aria-label="Archivo de cartera" type="file" accept=".json,application/json" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];if(!file)return;if(file.size>2000000){setError('El archivo supera 2 MB.');return;}try{const rows=JSON.parse(await file.text());await mutate({action:data.imported?'importTest':'import',data:rows});}catch{setError('El archivo debe ser el JSON de cartera preparado.');}e.target.value='';}}/></label></div>}
 </details>}
</details>}</section></main>
 {detail&&!client&&!bill&&!wa&&<ClientPanel initialTab={initialClientTab} onMessage={()=>{setWaIds([detail.id]);setWa(true)}} onDemo={()=>{
   const demo=data.clients.find(c=>c.id==='demo-full-v1-001');
   if(demo){void openRecord(demo);return;}
   setDetail(null);setTab('Resumen');
   requestAnimationFrame(()=>{const demo=document.getElementById('demo-integral');const tools=demo?.closest('details');if(tools)tools.open=true;demo?.focus();});
 }} client={data.clients.find(c=>c.id===detail.id)||detail} data={data} onClose={()=>setDetail(null)} onEdit={()=>setClient(data.clients.find(c=>c.id===detail.id)||detail)} onInvoice={openInvoice} onNew={()=>newBill(data.clients.find(c=>c.id===detail.id)||detail)} save={mutate}/>}
 {client&&<ClientForm client={client} onClose={()=>setClient(null)} save={mutate}/>}
 {bill&&<InvoiceForm invoice={data.invoices.find(i=>i.id===bill.id)||bill} client={data.clients.find(c=>c.id===bill.clientId)!} data={data} onClose={()=>setBill(null)} save={mutate}/>}
 {wa&&canPrepare&&<div hidden={!!client}><WhatsAppComposer testRecipient={data.waTestEnabled?data.waTestRecipient:undefined} clients={data.clients} invoices={invoices} ids={waIds} period={period} onCorrect={c=>setClient(c)} onClose={()=>setWa(false)}/></div>}
 </div></FeedbackContext.Provider>
}

function DueBill({bills,open}:{bills:Invoice[];open:(i:Invoice)=>void}){
 const unpaid=bills.filter(i=>!i.review&&i.amount>i.paid).sort((a,b)=>
  Number(debt(b)>0)-Number(debt(a)>0)||a.due.localeCompare(b.due));
 const first=unpaid[0];
 if(!first)return <>—</>;
 const days=Math.floor((Date.parse(today())-Date.parse(deadline(first)))/86400000);
 return <div className="portfolio-due">
  <button title={'Abrir mensualidad de '+first.period} onClick={()=>open(first)}>{first.due.split('-').reverse().join('/')}</button>
  {days>0?<small>{days} {days===1?'día':'días'} de mora</small>:<small>Plazo hasta {deadline(first).split('-').reverse().join('/')}</small>}
  {unpaid.length>1&&<small>+{unpaid.length-1} con saldo</small>}
 </div>
}
