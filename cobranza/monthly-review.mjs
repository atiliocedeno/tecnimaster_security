import {phoneInfo} from './calculations.mjs';

export function cleanName(value){
  return String(value??'').normalize('NFD').replace(/\p{M}/gu,'').trim().replace(/\s+/g,' ').toUpperCase();
}
export function inactiveKind(status){
  switch(cleanName(status)){
    case 'ELIMINAR':return 'pending_retirement';
    case 'DESACTIVADO':return 'suspended';
    case 'ELIMINADO':case 'ELIMINADA':return 'retired';
    default:return null;
  }
}
export function inactiveLabel(kind){
  return kind==='suspended'?'Suspendido':kind==='pending_retirement'?'Baja pendiente':'Retirado';
}
export const departureReasons=['Precio','Atención al cliente','Falla técnica','Venta del vehículo','Cambio de proveedor','Falta de pago','Fin del servicio','Otro'];

export function clientIndex(clients){
  const names=new Set(),phones=new Set();
  for(const c of clients){
    names.add(cleanName(c.name));
    for(const value of [c.phone,c.whatsapp]){
      const number=phoneInfo(value).normalized;
      if(number)phones.add(number);
    }
  }
  return {names,phones};
}
function index(rows,field){
  const map=new Map();
  for(const row of rows){
    const key=row[field];
    if(!key)continue;
    if(!map.has(key))map.set(key,[]);
    map.get(key).push(row);
  }
  return map;
}
function normalize(rows){
  return rows.map(r=>({...r,key:cleanName(r.name),number:phoneInfo(r.phone).normalized,state:cleanName(r.status)}));
}
export function reviewMonthly(current,previous,clients){
  const rows=normalize(current),old=normalize(previous);
  const names=index(rows,'key'),numbers=index(rows,'number'),byName=index(old,'key'),byPhone=index(old,'number');
  const db=clientIndex(clients);
  const reviewed=rows.map(r=>{
    const issues=[],inactive=inactiveKind(r.state);
    const matches=byName.get(r.key)??[],phones=byPhone.get(r.number)??[];
    const prior=matches[0]??phones[0];
    const existing=db.names.has(r.key)||db.phones.has(r.number);
    const identity=!matches.length&&phones.length>0;
    const duplicate=names.get(r.key)?.length>1||numbers.get(r.number)?.length>1;
    const contact=!r.number||numbers.get(r.number)?.length>1;
    if(existing)issues.push('Nombre o teléfono ya registrado en Cobranza');
    if(duplicate)issues.push('Nombre o teléfono repetido en la hoja');
    if(identity)issues.push('Mismo teléfono con otro nombre en el período anterior');
    if(matches.length>1||phones.length>1||phones.some(p=>p!==prior))issues.push('Cruce ambiguo con el mes anterior');
    if(!inactive&&!r.number)issues.push('Teléfono ausente o inválido');
    if(r.name.length<2||r.name.length>200||!r.key||r.cars.length>80)issues.push('Revisar datos de la ficha');
    if(prior&&prior.number!==r.number&&(!inactive||r.number))issues.push('Cambio de teléfono');
    if(inactive){
      if((r.note||'').length>5000||r.phone.length>100)issues.push('Revisar la longitud de la nota o teléfono');
      return {...r,inactive,issues,existing,identity,contact,duplicate,reconcile:false,prior,eligible:!issues.length};
    }
    if(prior&&prior.amount!==r.amount)issues.push('Cambio en el monto mensual');
    const reconcile=r.state==='PAGO'&&(r.amount==null||r.amount!==r.total);
    if(reconcile)issues.push('Conciliar monto y total');
    if(!r.amount||r.amount>1000000000)issues.push('Revisar el monto');
    if(r.state!=='PAGO')issues.push(({
      ABONO:'Distribuir el abono por período','ULTIMO AVISO':'Comprobar saldo y pagos posteriores',
      'MES POR ADELANTADO':'Confirmar período cubierto','ANO COMPLETO':'Confirmar vigencia anual',
      EXONERADO:'Confirmar exoneración'
    })[r.state]||'Revisar el estado');
    return {...r,inactive,issues,existing,identity,contact,duplicate,reconcile,prior,eligible:!issues.length};
  });
  const absent=old.filter(r=>!names.has(r.key)&&!numbers.has(r.number));
  return {reviewed,absent};
}
