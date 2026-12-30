import {cashDay,cashRound} from './cash-report';
const n=(v:any)=>Number.isFinite(Number(v))?Number(v):0;
export function transportHours(a:any,b:any):number{
 if(!a||!b)return 0;
 const stamp=(v:any)=>{const text=String(v);if(/^\d{1,2}:\d{2}$/.test(text)){const [h,m]=text.split(':').map(Number);return (h*60+m)*60000;}return Date.parse(text.replace(/^(\d{2})\/(\d{2})\/(\d{4})/,'$3-$2-$1').replace(' ','T'));};
 const start=stamp(a),end=stamp(b);return Number.isFinite(start)&&Number.isFinite(end)?((end<start&&/^\d{1,2}:\d{2}$/.test(String(a)))?end-start+86400000:Math.max(0,end-start))/3600000:0;
}
export function transportDriverAmount(s:any,tipo:string,t:any):number{
 if(t.pagoChoferCalculado!=null)return cashRound(n(t.pagoChoferCalculado));
 if(tipo==='viaje')return cashRound(n(t.pagoChofer));
 const pct=n(t.pctChofer??s.configuracion?.transporte?.pctChofer);
 const hours=(t.marcas?.length?t.marcas:[{ingreso:t.ingreso,salida:t.salida}]).reduce((a:number,m:any)=>a+transportHours(m.ingreso,m.salida),0);
 const base=tipo==='flete'?Math.round(n(t.netoTn)*n(t.tarifa)):Math.round(t.modo==='hora'?hours*n(t.tarifa):n(t.tarifa));
 return Math.round(base*pct/100);
}
export function transportTrips(s:any):any[]{
 const T=s.transporte||{},rows:any[]=[];
 for(const [tipo,key,cat] of [['viaje','viajesCorralon','A'],['flete','fletes','B'],['interno','interno','C']]){
  for(const t of T[key]||[]){
   const tramos=t.tramos||[],hours=tipo==='flete'?tramos.reduce((a:number,x:any)=>a+transportHours(x.inicio,x.llegada),0):tipo==='interno'?(t.marcas?.length?t.marcas:[{ingreso:t.ingreso,salida:t.salida}]).reduce((a:number,x:any)=>a+transportHours(x.ingreso,x.salida),0):transportHours(t.inicio,t.llegada);
   const detail=String(t.detalle||t.motivo||'Viaje'),km=tipo==='flete'?tramos.reduce((a:number,x:any)=>a+n(x.km),0):n(t.km);
   const snapshot=(T.pagosChofer||[]).find((p:any)=>p.id===t.pagadoChofer)?.detalle?.items?.find((i:any)=>i.tipo===tipo&&i.id===t.id);
   const monto=snapshot?cashRound(n(snapshot.monto)):transportDriverAmount(s,tipo,t);
   const base=tipo==='viaje'?0:tipo==='flete'?Math.round(n(t.netoTn)*n(t.tarifa)):Math.round(t.modo==='hora'?hours*n(t.tarifa):n(t.tarifa));
   rows.push({key:tipo+':'+t.id,tipo,cat,id:t.id,fecha:t.fecha,dia:cashDay(t.fecha),detalle:detail,choferId:t.choferId,vehiculoId:t.vehiculoId||'',km,horas:hours,litros:n(t.litros),monto,pagadoChofer:t.pagadoChofer||null,egresos:t.egresos||[],base,pct:n(t.pctChofer??s.configuracion?.transporte?.pctChofer),ref:t});
  }
 }
 return rows.sort((a,b)=>a.dia.localeCompare(b.dia)||a.key.localeCompare(b.key));
}
export function driverPeriod(modo:string,fecha:string):{desde:string;hasta:string}{
 const day=cashDay(fecha);if(!day)return {desde:'',hasta:''};
 if(modo!=='semanal')return {desde:day,hasta:day};
 const d=new Date(day+'T00:00:00Z'),weekday=(d.getUTCDay()+6)%7;
 d.setUTCDate(d.getUTCDate()-weekday);const desde=d.toISOString().slice(0,10);d.setUTCDate(d.getUTCDate()+6);return {desde,hasta:d.toISOString().slice(0,10)};
}
export function filterDriverPending(p:any,modo:string,fecha:string,viajeKey:string):any{
 const period=driverPeriod(modo,fecha),inPeriod=(d:any)=>{const day=cashDay(d);return !!day&&day>=period.desde&&day<=period.hasta;};
 const items=p.items.filter((i:any)=>modo==='viaje'?i.tipo+':'+i.id===viajeKey:inPeriod(i.fecha));
 const reint=p.reint.filter((i:any)=>modo==='viaje'?i.viajeKey===viajeKey:inPeriod(i.fecha));
 const cutoff=modo==='viaje'?cashDay(items[0]?.fecha)||period.hasta:period.hasta;
 return {items,reint,ads:p.ads.filter((a:any)=>cashDay(a.fecha)&&cashDay(a.fecha)<=cutoff),...period};
}
export function driverSettlementDetail(s:any,empId:string,selection:any[],period:any):any{
 const trips=transportTrips(s),items=selection.map(c=>{
  if(c.tipo==='adelanto'){const a=s.transporte.adelantos.find((a:any)=>a.id===c.id&&a.empleadoId===empId);if(!a)throw new Error('Adelanto inválido');return {tipo:c.tipo,id:a.id,fecha:a.fecha,detalle:a.observacion||'Adelanto',monto:-n(a.monto),vehiculoId:'',choferId:empId};}
  if(c.tipo==='reint'){const t=trips.find(t=>t.choferId===empId&&(!c.viajeKey||t.key===c.viajeKey)&&t.egresos.some((e:any)=>e.id===c.id&&e.abona==='chofer'));const e=t?.egresos.find((e:any)=>e.id===c.id);if(!t||!e)throw new Error('Reintegro inválido');return {tipo:c.tipo,id:e.id,fecha:e.fecha,detalle:e.descripcion,viajeKey:t.key,viajeDetalle:t.detalle,vehiculoId:t.vehiculoId,choferId:empId,monto:cashRound(n(e.cantidad)*n(e.pu))};}
  const t=trips.find(t=>t.tipo===c.tipo&&t.id===c.id&&t.choferId===empId);if(!t)throw new Error('Viaje inválido');
  return {tipo:t.tipo,id:t.id,cat:t.cat,fecha:t.fecha,detalle:t.detalle,vehiculoId:t.vehiculoId,vehiculoNombre:(s.flota||[]).filter((v:any)=>v.id===t.vehiculoId).map((v:any)=>v.nombre+' · '+v.dominio)[0]||'Sin camión',choferId:empId,monto:t.monto,base:t.base,pct:t.pct,km:t.km,horas:t.horas};
 });
 return {version:1,...period,items,total:cashRound(items.reduce((a:number,i:any)=>a+i.monto,0))};
}
export function buildTransportReport(s:any,dimension:'chofer'|'camion',id:string,desde:string,hasta:string):any{
 const rows=transportTrips(s).filter(t=>(!id||(dimension==='chofer'?t.choferId:t.vehiculoId)===id)&&(!desde||t.dia>=desde)&&(!hasta||t.dia<=hasta));
 const totals=rows.reduce((a,t)=>{a.viajes++;a.km+=t.km;a.horas+=t.horas;a.litros+=t.litros;a.devengado+=t.monto;a[t.pagadoChofer?'liquidado':'pendiente']+=t.monto;a.ingresoNeto+=t.base;a.gastos+=t.egresos.reduce((b:number,e:any)=>b+n(e.cantidad)*n(e.pu),0);return a;},{viajes:0,km:0,horas:0,litros:0,devengado:0,liquidado:0,pendiente:0,ingresoNeto:0,gastos:0});
 for(const key of ['devengado','liquidado','pendiente','ingresoNeto','gastos'])totals[key]=cashRound(totals[key]);
 const pagos=(s.transporte?.pagosChofer||[]).filter((p:any)=>(dimension==='chofer'&&(!id||p.empleadoId===id))&&(!desde||cashDay(p.fecha)>=desde)&&(!hasta||cashDay(p.fecha)<=hasta));
 const adelantos=(s.transporte?.adelantos||[]).filter((p:any)=>(dimension==='chofer'&&(!id||p.empleadoId===id))&&(!desde||cashDay(p.fecha)>=desde)&&(!hasta||cashDay(p.fecha)<=hasta));
 const gastos=rows.flatMap(t=>t.egresos.map((e:any)=>({fecha:e.fecha,detalle:e.descripcion,viaje:t.detalle,vehiculoId:t.vehiculoId,choferId:t.choferId,abona:e.abona,monto:cashRound(n(e.cantidad)*n(e.pu))})));
 const movimientos=(s.transporte?.movimientos||[]).filter((m:any)=>m.tipo==='egreso'&&(!id||(dimension==='chofer'?m.choferId:m.vehiculoId)===id)&&(!desde||cashDay(m.fecha)>=desde)&&(!hasta||cashDay(m.fecha)<=hasta));
 return {rows,totals,pagos,adelantos,gastos,movimientos,gastosAsignados:cashRound(movimientos.reduce((a:number,m:any)=>a+n(m.monto),0)),netoPagado:cashRound(pagos.reduce((a:number,p:any)=>a+n(p.neto),0)),adelantado:cashRound(adelantos.reduce((a:number,p:any)=>a+n(p.monto),0))};
}
