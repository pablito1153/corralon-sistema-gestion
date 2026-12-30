/** Reparto de ganancias entre socios (23/12/2026). Se reparte lo GANADO y COBRADO: cada cobro trae su parte de la ganancia de la venta.
    Es una cuenta pura sobre los datos del negocio; la base guarda socios, retiros, gastos fuera de caja y los meses cerrados. */
import {ncCanal,ncNumeroVenta,ncReintegro,pagoVuelveACuenta,pedidoDevuelto} from './returns';
import {sellerDay} from './seller-performance';
import {TOBA_MEDIO,isTobaPayment} from './toba';
import {esComisionVendedor,isPurchaseOutflow,outsideAdvances} from './expenses';
const n=(v:any):number=>Number.isFinite(Number(v))?Number(v):0;
const r2=(v:number):number=>{const x=Math.round((v+Number.EPSILON)*100)/100;return x===0?0:x;};
export const RETIRO_RUBRO='Retiro del dueño';
const REINTEGRO=/^Reintegro por cancelación PV-/;
const A_ACREDITAR=new Set(['Transferencia','Billetera virtual / QR','E-cheq']);

export interface Partner {id:string;nombre:string;perfilId:string|null;porcentaje:number;activo:boolean}
export interface OutsideExpense {id:string;fecha:string;monto:number;detalle:string;anulado?:boolean;rubro?:string}
export interface Withdrawal {id:string;socioId:string;fecha:string;monto:number;detalle:string;manualId:string|null;anulado?:boolean}
export interface Share {socioId:string;nombre:string;porcentaje:number;monto:number}
/** `congelado` guarda el costo y la comisión con que se cerró cada venta: si después cambian, el mes cerrado no se mueve. */
export interface ClosedMonth {periodo:string;distribuible:number;partes:Share[];resumen:MonthResult&{congelado:Record<string,[number,number]>};cerradoEn?:string;cerradoPor?:string}
export interface SharingData {socios:Partner[];gastos:OutsideExpense[];retiros:Withdrawal[];meses:ClosedMonth[]}
export interface MonthResult {ganancia:number;comisiones:number;gastos:number;sueldos:number;gastosFuera:number;propio:number;ajustes:number;arrastre:number;resultado:number;distribuible:number}
export interface Month extends MonthResult {periodo:string;cerrado:boolean;partes:Share[];ventas:{ref:string;ganancia:number}[]}

export const monthOf=(day:string):string=>day.slice(0,7);
export function nextMonth(period:string):string{const [y,m]=period.split('-').map(Number);return m===12?(y+1)+'-01':y+'-'+String(m+1).padStart(2,'0');}

interface Sale {key:string;ref:string;p:any;canal:'pos'|'pedidos';total:number;ganancia:number;cobrado:number;reconocido:number;toba:number;pct:number;vendedor:string;valida:boolean}
interface Lot {sale:Sale;monto:number}
type Step={day:string;hora:string;orden:number;run:(day:string)=>void};

/** Recorre toda la historia en orden y devuelve cuánta ganancia entró cada mes. */
function collectedProfit(state:any,frozen:Record<string,[number,number]>,frozenAt:Record<string,number>={}){
 const products=new Map<string,any>((state.productos??[]).map((p:any)=>[p.codigo,p]));
 const unitCost=(i:any):number=>{
  if(i.esCombo)return i.costo!=null?n(i.costo):(i.componentes??[]).reduce((a:number,c:any)=>a+n(products.get(c.codigo)?.costo)*n(c.cantidad),0);
  return i.costo!=null?n(i.costo):n(products.get(i.codigo)?.costo);
 };
 const costOf=(items:any[]):number=>r2((items??[]).reduce((a,i)=>a+unitCost(i)*n(i.cantidad),0));
 const rate=(p:any,canal:string):number=>{const u=(state.usuarios??[]).find((x:any)=>x.id===p.vendedorId)??(state.usuarios??[]).find((x:any)=>x.nombre===p.vendedor);return n(u?.comision?.[canal]);};
 const used:Record<string,[number,number]>={},desde:Record<string,string>={},sales=new Map<string,Sale>(),sinCosto=new Set<string>();
 const add=(p:any,canal:'pos'|'pedidos')=>{
  const key=canal+':'+p.numero,cerrado=frozen[key];
  /* Una venta corregida después de cerrar el mes suma el costo de lo que se le agregó: la diferencia cae en el mes abierto. */
  const extra=cerrado?r2((p.items??[]).reduce((a:number,i:any)=>a+unitCost(i)*(i.agregados??[]).filter((x:any)=>Date.parse(x.en)>(frozenAt[key]??Infinity)).reduce((q:number,x:any)=>q+n(x.cantidad),0),0)):0;
  const [costo,pct]=used[key]=cerrado?[r2(cerrado[0]+extra),cerrado[1]]:[costOf(p.items),rate(p,canal)];
  const valida=canal==='pos'?['pagado','pendiente_pago'].includes(p.estado):['solicitado','recibido','entregado'].includes(p.etapa);
  if(valida&&(p.items??[]).some((i:any)=>!(unitCost(i)>0)))sinCosto.add(canal==='pos'?'#'+p.numero:'PV-'+p.numero);
  sales.set(key,{key,ref:canal==='pos'?'#'+p.numero:'PV-'+p.numero,p,canal,total:n(p.total),ganancia:r2(n(p.subtotal)-n(p.descuento)-costo),cobrado:0,reconocido:0,toba:0,pct,vendedor:String(p.vendedorId||p.vendedor||''),valida});
 };
 for(const p of state.pedidos??[])add(p,'pos');
 for(const p of state.pedidosVenta??[])add(p,'pedidos');

 const gains:{day:string;sale:Sale;monto:number}[]=[],toba:{day:string;monto:number}[]=[];
 const lots=new Map<string,Lot[]>(),credit=new Map<string,number>();
 /* La ganancia reconocida siempre es la parte cobrada: así una devolución o un cheque rechazado la corrigen solos. */
 const settle=(s:Sale,day:string)=>{
  const target=s.total>0?r2(s.ganancia*Math.min(1,Math.max(0,s.cobrado/s.total))):0,delta=r2(target-s.reconocido);
  if(delta){s.reconocido=target;desde[s.key]??=day;gains.push({day,sale:s,monto:delta});}
 };
 const collect=(s:Sale,monto:number,day:string)=>{s.cobrado=r2(s.cobrado+monto);settle(s,day);};
 const pay=(client:string,monto:number,day:string)=>{
  const queue=lots.get(client)??[];
  while(monto>0&&queue.length){const lot=queue[0],x=Math.min(lot.monto,monto);lot.monto=r2(lot.monto-x);monto=r2(monto-x);if(!lot.monto)queue.shift();collect(lot.sale,x,day);}
  credit.set(client,r2((credit.get(client)??0)+monto));
 };
 const owe=(client:string,sale:Sale,monto:number,day:string)=>{
  if(!lots.has(client))lots.set(client,[]);lots.get(client)!.push({sale,monto});
  const favor=credit.get(client)??0;if(favor>0){credit.set(client,0);pay(client,favor,day);}
 };

 const steps:Step[]=[],step=(fecha:any,hora:any,orden:number,run:(day:string)=>void)=>{const day=sellerDay(fecha);if(day)steps.push({day,hora:String(hora||'00:00').padStart(5,'0'),orden,run});};
 const cheques=new Map<string,any>((state.cheques??[]).map((c:any)=>[c.id,c]));
 for(const m of state.movimientosCaja??[]){
  const sale=m.tipo==='venta'?sales.get('pos:'+m.pedidoNumero):m.tipo==='cobro_pedido'?sales.get('pedidos:'+m.pedidoVentaNumero):null;
  if(!sale&&m.tipo!=='cobro_cc')continue;
  const client=String(sale?sale.p.clienteId:m.clienteId),monto=n(m.monto),medio=m.medioPago;
  const enter=(x:number)=>(day:string)=>sale?collect(sale,x,day):pay(client,x,day);
  if(sale&&(medio==='Cuenta corriente'||medio==='Saldo a favor'))step(m.fecha,m.hora,0,day=>owe(client,sale,monto,day));
  else if(sale&&(medio===TOBA_MEDIO||isTobaPayment(m,state)))step(m.fecha,m.hora,0,day=>{const x=sale.total>0?r2(sale.ganancia*Math.min(1,monto/sale.total)):0;sale.toba=r2(sale.toba+x);toba.push({day,monto:x});});
  else if(A_ACREDITAR.has(medio)){
   const estado=m.acreditacion||'acreditada';
   if(estado==='acreditada')step(m.fechaVerificacion||m.fecha,m.fechaVerificacion?m.horaVerificacion:m.hora,1,enter(m.diferencia?n(m.diferencia.recibido):monto));
   /* Lo que no impactó vuelve a ser deuda de esa venta. */
   else if(estado==='rechazada'&&sale)step(m.fechaVerificacion||m.fecha,m.horaVerificacion,1,day=>owe(client,sale,monto,day));
  }
  else if(m.chequeId&&cheques.has(m.chequeId)){
   let entro=false;
   for(const h of cheques.get(m.chequeId).historial??[]){
    if(['acreditado','endosado'].includes(h.estado)&&!entro){entro=true;step(h.fecha,h.hora,1,enter(monto));}
    else if(h.estado==='rechazado'){const antes=entro;entro=false;step(h.fecha,h.hora||'23:58',1,day=>{if(!sale)return;if(antes)collect(sale,-monto,day);owe(client,sale,monto,day);});}
   }
  }
  else step(m.fecha,m.hora,1,enter(monto));
 }
 /* Compensaciones de cuenta corriente: el cliente pagó con un servicio o una compra. */
 for(const [client,cuenta] of Object.entries(state.cuentasCorrientes??{}) as [string,any][])for(const m of cuenta.movimientos??[])if(m.tipo==='compensacion')step(m.fecha,m.hora||'23:57',1,day=>pay(client,n(m.monto),day));
 for(const nc of state.notasCredito??[]){
  const sale=sales.get(ncCanal(nc)+':'+ncNumeroVenta(nc));if(!sale)continue;
  const key='nc:'+(nc.id??nc.numero),items=(nc.items??[]).map((i:any)=>({...(i.idx!=null?sale.p.items?.[i.idx]:(sale.p.items??[]).find((x:any)=>x.codigo===i.codigo&&x.comboId===i.comboId))??i,cantidad:i.cantidad}));
  const [costo]=used[key]=frozen[key]??[costOf(items),0],total=n(nc.total),reintegro=ncReintegro(nc),medio=nc.medioReintegro;
  step(nc.fecha,nc.hora||'23:56',2,day=>{
   desde[key]??=day;
   sale.total=r2(sale.total-total);sale.ganancia=r2(sale.ganancia-(total-costo));
   if(medio==='Cuenta corriente'){
    const client=String(sale.p.clienteId),queue=lots.get(client)??[];let resta=reintegro;
    for(const lot of queue)if(lot.sale===sale&&resta>0){const x=Math.min(lot.monto,resta);lot.monto=r2(lot.monto-x);resta=r2(resta-x);}
    lots.set(client,queue.filter(l=>l.monto>0));
    if(resta>0){sale.cobrado=r2(sale.cobrado-resta);settle(sale,day);pay(client,resta,day);}
   }else if(medio===TOBA_MEDIO){const x=Math.min(sale.toba,total>0?r2((total-costo)*reintegro/total):0);sale.toba=r2(sale.toba-x);toba.push({day,monto:-x});}
   else sale.cobrado=r2(sale.cobrado-reintegro);
   settle(sale,day);
  });
 }
 for(const sale of sales.values()){
  if(sale.canal!=='pedidos'||sale.p.etapa!=='cancelado')continue;
  const h=(sale.p.historial??[]).filter((x:any)=>x.etapa==='cancelado').pop();
  if(pedidoDevuelto(sale.p)){
   step(h?.fecha||sale.p.fecha,'23:59',3,day=>{const client=String(sale.p.clienteId),q=lots.get(client)??[],debe=q.filter(l=>l.sale===sale).reduce((a,l)=>a+l.monto,0);lots.set(client,q.filter(l=>l.sale!==sale));
    /* Lo cobrado a cuenta corriente vuelve a la cuenta: lo que el cliente ya había pagado de ahí cubre el resto de su deuda o queda a favor. */
    const aFavor=r2((sale.p.pagos??[]).filter((g:any)=>pagoVuelveACuenta(state,g)).reduce((a:number,g:any)=>a+n(g.monto),0)-debe);if(aFavor>0)pay(client,aFavor,day);
    sale.total=0;sale.ganancia=0;sale.cobrado=0;if(sale.toba)toba.push({day,monto:-sale.toba});sale.toba=0;settle(sale,day);});
   continue;
  }
  /* Lo pagado no se devuelve (30/12/2026): desde la cancelación es todo ganancia, porque la mercadería queda en el negocio, y no paga comisión. */
  const cobros=(state.movimientosCaja??[]).filter((m:any)=>m.tipo==='cobro_pedido'&&m.pedidoVentaNumero===sale.p.numero&&m.acreditacion!=='anulada');
  const esToba=(m:any)=>m.medioPago===TOBA_MEDIO||isTobaPayment(m,state),suma=(l:any[])=>r2(l.reduce((a:number,m:any)=>a+n(m.diferencia?m.diferencia.recibido:m.monto),0));
  const retenido=suma(cobros),porToba=suma(cobros.filter(esToba));
  sale.pct=0;if(retenido>0)sale.ref+=' (cancelado: pago retenido)';
  step(h?.fecha||sale.p.fecha,'23:59',3,day=>{
   sale.total=retenido;sale.ganancia=retenido;sale.valida=retenido>0;
   if(porToba!==sale.toba)toba.push({day,monto:r2(porToba-sale.toba)});sale.toba=porToba;settle(sale,day);});
 }
 steps.sort((a,b)=>a.day.localeCompare(b.day)||a.hora.localeCompare(b.hora)||a.orden-b.orden);
 for(const s of steps)s.run(s.day);
 const pendiente=r2([...sales.values()].filter(s=>s.valida).reduce((a,s)=>a+s.ganancia-s.reconocido-s.toba,0));
 return {gains,toba,pendiente,used,desde,sinCosto:[...sinCosto]};
}

/** Gastos que achican la ganancia. Quedan afuera los pagos a proveedores y fletes de compras (ya están en el costo), los retiros de socios, los reintegros (ya bajan la venta) y las comisiones pagadas (ya se restan al calcularlas). */
export function deductibleExpenses(state:any):{day:string;monto:number;sueldo:boolean;detalle:string}[]{
 const all:any[]=state.movimientosManuales??[],reversed=new Set(all.filter(m=>m.reversoDe).map(m=>m.reversoDe)),anulados=new Set((state.adelantos??[]).filter((a:any)=>a.anulado).map((a:any)=>a.manualId));
 return all.filter(m=>m.tipo==='egreso'&&!m.reversoDe&&!reversed.has(m.id)&&!(m.categoria==='Sueldos'&&anulados.has(m.id))&&m.categoria!==RETIRO_RUBRO&&!isPurchaseOutflow(state,m)&&!esComisionVendedor(m.categoria)&&!REINTEGRO.test(m.descripcion||'')).concat(outsideAdvances(state))
  .map(m=>({day:sellerDay(m.fecha),monto:n(m.monto),sueldo:m.categoria==='Sueldos',detalle:[m.categoria,m.descripcion].filter(Boolean).join(' · ')})).filter(m=>m.day);
}
/** Retiros sacados de la caja que todavía no se anotaron a nombre de un socio. */
export function unassignedWithdrawals(state:any,data:SharingData):any[]{
 const all:any[]=state.movimientosManuales??[],reversed=new Set(all.filter(m=>m.reversoDe).map(m=>m.reversoDe)),taken=new Set(data.retiros.filter(r=>!r.anulado).map(r=>r.manualId).filter(Boolean));
 return all.filter(m=>m.tipo==='egreso'&&m.categoria===RETIRO_RUBRO&&!m.reversoDe&&!reversed.has(m.id)&&!taken.has(m.id));
}
/** Un retiro deja de contar si se anuló o si la caja reversó el movimiento. */
export function validWithdrawals(state:any,data:SharingData):Withdrawal[]{
 const reversed=new Set((state.movimientosManuales??[]).filter((m:any)=>m.reversoDe).map((m:any)=>m.reversoDe));
 return data.retiros.filter(r=>!r.anulado&&!(r.manualId&&reversed.has(r.manualId)));
}
export function splitShares(amount:number,partners:Partner[]):Share[]{return partners.filter(s=>s.activo&&s.porcentaje>0).map(s=>({socioId:s.id,nombre:s.nombre,porcentaje:s.porcentaje,monto:r2(amount*s.porcentaje/100)}));}

export function buildProfitSharing(state:any,data:SharingData,today:string){
 const closed=[...data.meses].sort((a,b)=>a.periodo.localeCompare(b.periodo)),frozen:Record<string,[number,number]>={},frozenAt:Record<string,number>={};
 for(const m of closed)for(const [k,v] of Object.entries(m.resumen.congelado??{}))if(!frozen[k]){frozen[k]=v;frozenAt[k]=m.cerradoEn?Date.parse(m.cerradoEn):Infinity;}
 const {gains,toba,pendiente,used,desde,sinCosto}=collectedProfit(state,frozen,frozenAt),expenses=deductibleExpenses(state),outside=data.gastos.filter(g=>!g.anulado&&!esComisionVendedor(g.rubro)).map(g=>({...g,day:sellerDay(g.fecha)})).filter(g=>g.day);
 const current=monthOf(sellerDay(today)),active=[...gains.map(g=>g.day),...expenses.map(e=>e.day),...outside.map(g=>g.day)].map(monthOf).concat(closed.map(m=>m.periodo)).sort();
 const own=(periodo:string)=>{
  const mine=gains.filter(g=>monthOf(g.day)===periodo),porVendedor=new Map<string,number>(),porVenta=new Map<string,number>();
  for(const g of mine){const k=g.sale.vendedor+'|'+g.sale.canal;porVendedor.set(k,(porVendedor.get(k)??0)+g.monto*g.sale.pct/100);porVenta.set(g.sale.ref,r2((porVenta.get(g.sale.ref)??0)+g.monto));}
  const ganancia=r2(mine.reduce((a,g)=>a+g.monto,0)),comisiones=r2([...porVendedor.values()].reduce((a,x)=>a+Math.round(Math.max(0,x)),0));
  const sum=(l:{monto:number}[])=>r2(l.reduce((a,x)=>a+x.monto,0)),caja=expenses.filter(e=>monthOf(e.day)===periodo);
  const gastos=sum(caja.filter(e=>!e.sueldo)),sueldos=sum(caja.filter(e=>e.sueldo)),gastosFuera=sum(outside.filter(g=>monthOf(g.day)===periodo));
  return {ganancia,comisiones,gastos,sueldos,gastosFuera,propio:r2(ganancia-comisiones-gastos-sueldos-gastosFuera),ventas:[...porVenta].map(([ref,g])=>({ref,ganancia:g}))};
 };
 const months:Month[]=[];let desvio=0,arrastre=0;
 for(const m of closed){
  const o=own(m.periodo);desvio=r2(desvio+o.propio-m.resumen.propio-m.resumen.ajustes);arrastre=Math.min(0,m.resumen.resultado);
  const {congelado:_,...resumen}=m.resumen;months.push({...resumen,periodo:m.periodo,cerrado:true,partes:m.partes,ventas:o.ventas});
 }
 const last=closed.at(-1)?.periodo;
 let p=last?nextMonth(last):active[0]&&active[0]<current?active[0]:current,ajustes=desvio;
 for(;p<=current;p=nextMonth(p)){
  const o=own(p),resultado=r2(o.propio+ajustes+arrastre),distribuible=Math.max(0,resultado);
  months.push({...o,periodo:p,cerrado:false,ajustes,arrastre,resultado,distribuible,partes:splitShares(distribuible,data.socios)});
  arrastre=Math.min(0,resultado);ajustes=0;
 }
 const open=months.filter(m=>!m.cerrado),retiros=validWithdrawals(state,data);
 const cuentas=data.socios.map(s=>{
  const ganado=r2(closed.reduce((a,m)=>a+(m.partes.find(x=>x.socioId===s.id)?.monto??0),0)),retirado=r2(retiros.filter(r=>r.socioId===s.id).reduce((a,r)=>a+r.monto,0));
  return {...s,ganado,retirado,saldo:r2(ganado-retirado)};
 });
 /* Solo se cierra el mes más viejo sin cerrar, y recién cuando terminó. */
 const cerrable=open[0]&&open[0].periodo<current?open[0].periodo:null;
 return {months,cuentas,cerrable,pendiente,toba:r2(toba.reduce((a,t)=>a+t.monto,0)),sinCosto,sinAsignar:unassignedWithdrawals(state,data),congelar:(periodo:string)=>Object.fromEntries(Object.entries(used).filter(([k])=>!frozen[k]&&desde[k]&&monthOf(desde[k])<=periodo))};
}
/** Lo que se guarda al cerrar un mes. */
export function closingPayload(report:ReturnType<typeof buildProfitSharing>,periodo:string){
 const m=report.months.find(x=>x.periodo===periodo&&!x.cerrado);if(!m||report.cerrable!==periodo)return null;
 const {ventas:_,partes,cerrado:__,periodo:___,...resumen}=m;
 return {periodo,distribuible:m.distribuible,partes,resumen:{...resumen,congelado:report.congelar(periodo)}};
}
/** Reparte lo retirado entre los meses cerrados, del más viejo al más nuevo: cuánto se pagó de cada uno. */
export function paidByMonth(shares:{periodo:string;monto:number}[],withdrawn:number):{periodo:string;monto:number;pagado:number;falta:number}[]{
 return [...shares].sort((a,b)=>a.periodo.localeCompare(b.periodo)).map(s=>{const pagado=r2(Math.min(s.monto,Math.max(0,withdrawn)));withdrawn=r2(withdrawn-pagado);return {...s,pagado,falta:r2(s.monto-pagado)};});
}
