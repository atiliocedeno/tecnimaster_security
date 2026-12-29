import {todayCL} from '../calculations.mjs';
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
