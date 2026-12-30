import {todayCL,monthDay,addDays} from '../calculations.mjs';
import {collectionMutation} from '../../server/collections.mjs';
import {departureReasons} from '../monthly-review.mjs';
export async function seed(tx){
 const month=todayCL().slice(0,7), year=month.slice(0,4);
 for(const [i,name] of ['Andes','Pacífico','Cordillera','Atacama'].entries()){
  await tx.query("INSERT INTO clients(id,name,phone,cars,notes,lifecycle) VALUES($1,$2,'','1','','active')",['demo-'+i,'Demo '+name]);
  await tx.query(`INSERT INTO invoices(id,"clientId",period,due,amount,paid,review,kind,grace_until,issued_on)
   VALUES($1,$2,$3,$4,20000,$5,$6,'renewal',$4,$7)`,
   ['ren-'+i,'demo-'+i,year,String(Number(year)+1)+'-01-05',[0,8000,20000,0][i],i===3?1:0,year+'-01-01']);
 }
 await tx.query(`INSERT INTO reported_payments(id,target_kind,target_id,amount,method,paid_on,actor) VALUES('demo-pago','invoice','ren-0',5000,'cash',$1,'Simulador')`,[todayCL()]);
 for(const [idx,issues] of [['Conciliar monto y total','Cambio en el monto mensual'],
   ['Nombre o teléfono repetido en la hoja'],['Conciliar monto y total']].entries()){
  const id=crypto.randomUUID(),closed=idx===2;
  const original={line:idx+2,name:['Demo Andes','Demo Pacífico','Demo Cordillera'][idx],phone:'',cars:'1',amount:15000,total:10000,status:'PAGO'};
  await tx.query(`INSERT INTO monthly_records(id,period,source_row,original,issues,imported_by,client_id,resolved_at,review_version)
   VALUES($1,$2,$3,$4,$5,'Simulador',$6,$7,$8)`,[id,month,idx+2,JSON.stringify(original),JSON.stringify(issues),
   closed?'demo-2':null,closed?new Date():null,closed?1:0]);
  if(closed)await tx.query("INSERT INTO monthly_review_log(record_id,revision,actor,detail) VALUES($1,1,'Simulador',$2)",[id,
    JSON.stringify({stage:'Resuelto',team:'Administración',reason:'Pago parcial verificado',findings:[
     {issue:issues[0],option:'Pago parcial verificado',values:{fee:'15000',paid:'10000'}}]})]);
 }
}

// One atomic upgrade per browser. Never reset the four original clients or user edits.
export async function expandDemo(tx){
 await tx.exec('CREATE TABLE IF NOT EXISTS preview_batches(id text primary key)');
 const marker=await tx.query("INSERT INTO preview_batches VALUES('portfolio-100') ON CONFLICT DO NOTHING RETURNING id");
 if(!marker.rows.length)return;
 const date=todayCL(),month=date.slice(0,7),prior=monthDay(month,1,-1).slice(0,7);
 const labels=['Mora','Parcial','Pagado','Pendiente','Adelanto','Retiro','Renovación','Revisión'];
 const adapter={transaction:fn=>fn(tx)};
 const run=(action,data)=>collectionMutation(adapter,{action,data},'Simulador');
 for(const [group,label] of labels.entries()){
  for(let i=0;i<12;i++){
   const num=String(5+group*12+i).padStart(3,'0');
   const clientId='qa-demo-'+num,name='Demo '+label+' '+num;
   const amount=[15000,17850,21000,25000][i%4];
   await run('client',{id:clientId,name,active:1,phone:'',delivery_method:'email',
    email:num+'@example.invalid',cars:'1',notes:'Ficha ficticia',legacy_ref:'DEMO-'+num});
   if(label==='Adelanto'){
    await run('advancePayment',{id:crypto.randomUUID(),clientId,start:month,months:3,monthlyAmount:amount,
     tax_mode:'included',total:amount*3,paid_on:date,reference:'DEMO-ADV-'+num});
    continue;
   }
   const renewal=label==='Renovación',retired=label==='Retiro';
   const late=label==='Mora'||retired||(renewal&&i<4);
   const due=addDays(date,late?-10-i:10+i),invoiceId='qa-charge-'+num;
   const fee=renewal?20000:amount;
   await run('invoice',{id:invoiceId,clientId,kind:renewal?'renewal':'monthly',
    period:renewal?due.slice(0,4):late?prior:month,amount:fee,tax_mode:'included',
    issued_on:late?addDays(due,-7):date,due,grace_until:due,review:label==='Revisión'?1:0});
   const full=label==='Pagado'||(retired&&i%2===0)||(renewal&&i>=8);
   if(full||label==='Parcial')await run('payment',{id:'qa-pay-'+num,invoiceId,
    amount:full?fee:5000,paid_on:retired?due:date,reference:'DEMO-PAY-'+num});
   if(retired){
    const reason=departureReasons[i%departureReasons.length];
    await run('retire',{clientId,date,reason,version:0});
    await run('departureDetail',{clientId,date,category:reason,reason,version:1});
   }
   if(label==='Revisión'){
    // Paired source rows test duplicate handling without duplicate financial charges.
    const line=10001+i;
    const original={line,name:'Demo Revisión '+String(89+i-i%2).padStart(3,'0'),phone:'',cars:'1',
     amount,status:'PAGO',total:5000};
    const issues=['Nombre o teléfono repetido en la hoja',i%2?'Conciliar monto y total':'Distribuir el abono por período'];
    await tx.query(`INSERT INTO monthly_records(id,period,source_row,original,issues,imported_by)
     VALUES($1,$2,$3,$4,$5,'Simulador') ON CONFLICT(period,source_row) DO NOTHING`,
     [crypto.randomUUID(),month,line,JSON.stringify(original),JSON.stringify(issues)]);
   }
  }
 }
}
