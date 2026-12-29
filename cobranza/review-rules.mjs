import {phoneInfo} from './calculations.mjs';
import {cleanName} from './monthly-review.mjs';
export const teams=['Cobranza','Administración','Atención al cliente','Comercial'];
export const stages=['Sin asignar','En revisión','Falta respaldo','Derivado'];
const [collections,admin,support,sales]=teams;
const rule=(team,why,check,options,fields=[])=>({team,why,check,options,fields});
const plans={
 payment:rule(admin,'La fila indica PAGO, pero el total no coincide con la mensualidad o falta un importe.',
  'Compara el comprobante con la tarifa. Verifica si incluye otro mes, IVA o renovación. No supongas que la diferencia es deuda.',
  ['Pago completo verificado','Pago parcial verificado','Incluye otros conceptos','Error de digitación corregido','Sin pago acreditado'],['fee','paid']),
 balance:rule(collections,'Último aviso indica que hubo una gestión, pero no confirma la deuda actual.',
  'Revisa el último pago, su fecha y los períodos cubiertos. Indica el saldo confirmado para este mes.',
  ['Saldo pendiente confirmado','Regularizado','Acuerdo vigente'],['balance']),
 partial:rule(collections,'El abono requiere identificar cuánto corresponde a este mes.',
  'Contrasta el comprobante y los otros meses. Registra el abono total y la parte aplicable a este período. Detalla el destino del resto en el fundamento.',
  ['Abono aplicado al período','Distribuido entre períodos','Corresponde a otro período'],['paid','applied']),
 coverage:rule(admin,'El Excel indica una cobertura adelantada sin confirmar sus límites.',
  'Verifica el contrato y el comprobante. Indica el primer y último mes cubiertos, ambos incluidos.',
  ['Cobertura verificada','Cobertura descartada'],['start','end']),
 tariff:rule(sales,'El importe es cero, falta o difiere del mes anterior.',
  'Verifica cantidad de vehículos, precio pactado, descuentos e IVA contra el contrato. Registra la tarifa confirmada.',
  ['Tarifa vigente confirmada','Cambio autorizado','Importe corregido'],['fee']),
 exempt:rule(sales,'La exoneración requiere respaldo y plazo.',
  'Verifica quién la autorizó y durante qué meses. Si se rechaza, explica la decisión.',
  ['Exoneración confirmada','Exoneración descartada'],['start','end']),
 identity:rule(support,'La identidad puede coincidir con otra ficha o haber cambiado entre meses.',
  'Compara nombre, vehículo y teléfono contra la ficha o el contrato. Un número compartido no prueba que sea el mismo cliente.',
  ['Corresponde a ficha existente','Cliente distinto verificado']),
 contact:rule(support,'Falta el teléfono, tiene un formato inválido o cambió respecto del período anterior.',
  'Contrasta con el contrato o ficha. Para un móvil chileno usa 56, el 9 y ocho dígitos. Revisa si hay dos números en una celda.',
  ['Contacto corregido','Contacto existente verificado']),
 other:rule(admin,'El registro no se puede interpretar automáticamente.',
  'Contrasta el registro con el documento original. Describe la corrección y su respaldo.',
  ['Datos verificados','Corrección documentada'])
};
const issueCodes={
  'Conciliar monto y total':'payment','Comprobar saldo y pagos posteriores':'balance',
  'Distribuir el abono por período':'partial','Confirmar período cubierto':'coverage',
  'Confirmar vigencia anual':'coverage','Cambio en el monto mensual':'tariff','Revisar el monto':'tariff',
  'Confirmar exoneración':'exempt','Cambio de teléfono':'contact','Teléfono ausente o inválido':'contact',
  'Nombre o teléfono repetido en la hoja':'identity','Nombre o teléfono ya registrado en Cobranza':'identity',
  'Cruce ambiguo con el mes anterior':'identity','Mismo teléfono con otro nombre en el período anterior':'identity',
  'Referencia ya registrada':'identity'
 };
export const issueNames=Object.keys(issueCodes);
export function issuePlan(issue){
 const key=issueCodes[issue];
 const code=Object.hasOwn(plans,key)?key:'other';
 return {code,...plans[code]};
}
export const fieldNames={fee:'Monto mensual confirmado',paid:'Pago verificado',applied:'Aplicable a este mes',balance:'Saldo confirmado',start:'Desde',end:'Hasta'};
export function requiredFields(issue,option){
 const {fields,options,code}=issuePlan(issue);
 return (code==='coverage'||code==='exempt')&&option===options[1]?[]:fields;
}
export function checkFinding(issue,finding,mode){
 const {code,options}=issuePlan(issue);
 if(!finding||!options.includes(finding.option))return 'Selecciona un resultado.';
 const x=finding.values||{},i=options.indexOf(finding.option);
 const fields=requiredFields(issue,finding.option);
 if(Object.keys(x).some(k=>!fields.includes(k)))return 'Verifica los campos de este resultado.';
 for(const key of fields){
  if(['start','end'].includes(key)){
   if(!/^20\d\d-(0[1-9]|1[0-2])$/.test(x[key]||''))return 'Completa los meses de vigencia.';
  }else if(!/^\d{1,10}$/.test(x[key]??'')||Number(x[key])>1000000000)return 'Escribe importes enteros en pesos, sin puntos.';
 }
 if(code==='tariff'&&+x.fee===0&&i!==0)return 'Usa tarifa vigente confirmada si se acordó una tarifa cero.';
 if(x.start&&x.end&&x.start>x.end)return 'El mes final debe ser igual o posterior al inicial.';
 if(code==='identity'&&mode!==(i===0?'link':'create'))return 'La decisión de identidad debe coincidir con la acción sobre la ficha.';
 if(code==='contact'&&mode!==(i===0?'create':'link'))return 'Selecciona la opción de contacto correspondiente a la ficha.';
 if(code==='balance'&&(i===1?+x.balance!==0:+x.balance<=0))return 'Regularizado requiere saldo cero. Un saldo pendiente o acordado debe ser positivo.';
 if(code==='partial'&&(+x.paid<=0||+x.applied>+x.paid||(i===0&&+x.applied!==+x.paid)||(i===1&&(+x.applied<=0||+x.applied>=+x.paid))||(i===2&&+x.applied!==0)))return 'El monto aplicado debe corresponder al tipo de distribución elegido.';
 if(code==='payment'&&((i===0&&(+x.paid!==+x.fee||+x.fee<=0))||(i===1&&(+x.paid<=0||+x.paid>=+x.fee))||(i===2&&+x.paid<=0)||(i===4&&+x.paid!==0)))return 'El resultado elegido no coincide con el pago y la tarifa.';
 return '';
}
export function relatedContacts(row,clients,rows){
 const r=row.original,tel=phoneInfo(r.phone).normalized;
 const matches=c=>cleanName(c.name)===cleanName(r.name)||!!tel&&[c.phone,c.whatsapp].some(n=>phoneInfo(n).normalized===tel);
 return {clients:clients.filter(matches),rows:rows.filter(x=>x.id!==row.id&&matches(x.original))};
}

// History is newest first. Earlier unscoped assignments belonged to the first issue.
export function taskFor(row,issue){
 const entry=row.history.find(h=>(h.detail.issue||row.issues[0])===issue);
 const detail=entry?.detail;
 return {issue,team:detail?.team||issuePlan(issue).team,stage:detail?.stage||stages[0],
  owner:detail?.owner||'',due:detail?.due||'',detail,complete:detail?.stage==='Resuelta'};
}
export function openTasks(row){
 return row.issues.map(i=>taskFor(row,i)).filter(t=>!t.complete);
}
export function needsDecision(issue){
 return ['contact','identity'].includes(issuePlan(issue).code);
}
export function sameDecision(current,saved){
 return current.mode===saved.mode&&(current.mode==='link'?current.clientId===saved.clientId:
  ['name','phone','cars'].every(k=>current[k].trim()===saved[k].trim()));
}
