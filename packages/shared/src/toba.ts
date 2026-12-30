import {ncEsDe,ncNumeroVenta,ncReintegro,pedidoDevuelto} from './returns';
/** TOBA reconciliation. Cash collected, supplier payments and financing are independent. */
export const isTobaName=(value:unknown)=>String(value??'').trim().toLocaleLowerCase('es-AR')==='toba';
const amount=(value:unknown)=>Number.isFinite(Number(value))?Number(value):0;
const round=(value:number)=>Math.round((value+Number.EPSILON)*100)/100;
export function tobaList(state:any):any{return (state.listasPrecio??[]).find((list:any)=>list.id==='toba')??{id:'toba',nombre:'TOBA · precio con interés',overrides:{}};}
export function tobaProvider(state:any):any{
 const id=tobaList(state).proveedorId;
 return id?(state.proveedores??[]).find((p:any)=>p.id===id):(state.proveedores??[]).find((p:any)=>isTobaName(p.nombre));
}
/* ================= 18/12/2026 · POSNET TOBA como medio de pago propio =================
   TOBA es proveedor de Peuser y presta su POSNET. Lo que se cobra por ese POSNET lo cobra y lo factura TOBA
   directamente al consumidor final: NO entra a la caja ni a los bancos de Peuser. Sus tarjetas y planes se
   configuran aparte de los del POSNET propio (configuracion.tobaTarjetas). La liquidación posterior de TOBA
   todavía no está confirmada: cada operación queda «pendiente de liquidación» y la estructura de liquidación
   queda lista, sin fórmulas ni movimientos automáticos. */
export const TOBA_MEDIO='TOBA';
export const TOBA_ESTADOS:Record<string,string>={pendiente:'Pendiente de liquidación',anulada_parcial:'Anulada parcialmente',anulada:'Anulada'};
/** Conceptos de la liquidación que esperan la confirmación del cliente: se guardan en null, nunca se calculan. */
export const TOBA_LIQUIDACION_PENDIENTE=['Margen comercial de TOBA','Tratamiento del IVA','Compensación de deuda con TOBA como proveedor','Reintegros bancarios','Saldos comerciales a favor','Liquidaciones parciales'];
export const isTobaMedio=(payment:any)=>payment?.medio===TOBA_MEDIO||payment?.medioPago===TOBA_MEDIO;
export function tobaTarjetas(state:any):any[]{return Array.isArray(state.configuracion?.tobaTarjetas)?state.configuracion.tobaTarjetas:[];}
/** Planes que se ofrecen (los deshabilitados se conservan para el historial; el ya elegido se sigue mostrando). */
export function tobaPlanesDe(card:any,actual?:string):any[]{return (card?.planes??[]).filter((p:any)=>p.activo!==false||p.id===actual).slice().sort((a:any,b:any)=>amount(a.cuotas)-amount(b.cuotas)||amount(a.recargoPct)-amount(b.recargoPct));}
export function tobaTarjetasDisponibles(state:any,actualTarjeta?:string,actualPlan?:string):any[]{
 return tobaTarjetas(state).filter((c:any)=>(c.activa!==false&&tobaPlanesDe(c).length>0)||(c.id===actualTarjeta&&(c.planes??[]).some((p:any)=>p.id===actualPlan)));
}
export const tobaHabilitado=(state:any)=>tobaTarjetasDisponibles(state).length>0;
export function tobaPlan(state:any,tarjetaId:unknown,planId:unknown):any{
 const card=tobaTarjetas(state).find((c:any)=>c.id===tarjetaId);const plan=card?.planes?.find((p:any)=>p.id===planId);
 return card&&plan?{card,plan}:null;
}
export function tobaCuotasTexto(cuotas:unknown):string{const n=Math.max(1,Math.trunc(amount(cuotas))||1);return n===1?'1 pago':n+' cuotas';}
export function tobaPlanTexto(plan:any):string{return plan?(plan.nombre?String(plan.nombre)+' · ':'')+tobaCuotasTexto(plan.cuotas)+' · recargo '+amount(plan.recargoPct)+'%':'';}
/** Recargo del plan sobre el importe original (en pesos enteros, como los planes del POSNET propio). */
export function tobaCalcular(recargoPct:unknown,cuotas:unknown,base:unknown):any{
 const original=round(amount(base)),recargo=Math.round(original*amount(recargoPct)/100),total=round(original+recargo),n=Math.max(1,Math.trunc(amount(cuotas))||1);
 return {importeOriginal:original,recargo,total,cuotas:n,valorCuota:round(total/n)};
}
/** Ficha histórica de la operación: condiciones financieras congeladas al cobrar. Devuelve null si el plan no existe. */
export function tobaFicha(state:any,payment:any):any{
 const found=tobaPlan(state,payment.tobaTarjetaId,payment.tobaPlanId);
 if(!found)return null;
 const calc=tobaCalcular(found.plan.recargoPct,found.plan.cuotas,payment.monto);
 return {version:2,posnet:'TOBA',procesadoPor:'TOBA',facturadoPor:'TOBA',
  tarjetaId:found.card.id,tarjeta:String(found.card.nombre??''),planId:found.plan.id,plan:String(found.plan.nombre??''),
  cuotas:calc.cuotas,recargoPct:amount(found.plan.recargoPct),importeOriginal:calc.importeOriginal,recargo:calc.recargo,total:calc.total,valorCuota:calc.valorCuota,
  cupon:String(payment.cupon??'').trim(),
  liquidacion:{estado:'pendiente',margenComercial:null,tratamientoIva:null,compensacionDeuda:null,reintegroBancario:null,saldoComercial:null,liquidaciones:[]}};
}
export function isTobaPayment(payment:any,state:any):boolean{
 if(payment.medio!=='Tarjeta'&&payment.medioPago!=='Tarjeta')return false;
 if(payment.toba?.version===1)return true;
 return isTobaName((state.configuracion?.tarjetas??[]).find((p:any)=>p.id===payment.planId)?.tarjeta);
}
export function tobaProducts(state:any,sale:any):any[]{
 const provider=tobaProvider(state),list=tobaList(state);
 return (sale.items??[]).map((item:any)=>{
  const product=(state.productos??[]).find((p:any)=>p.codigo===item.codigo);
  const rel=(product?.proveedores??[]).find((r:any)=>provider&&r.proveedorId===provider.id);
  const manual=list.overrides?.[item.codigo];
  return {codigo:item.codigo,nombre:item.nombre,cantidad:amount(item.cantidad),
   costoUnitario:rel&&Number.isFinite(Number(rel.costo))?Number(rel.costo):null,
   precioBase:amount(item.precio),precioConInteres:manual!=null&&manual!==''?amount(manual):null,
   proveedorToba:!!rel};
 });
}
/** Suggest the manual list proportionally for partial/mixed payments; never add interest twice. */
export function tobaSuggestedTotal(state:any,sale:any,base:number):number|null{
 const products=tobaProducts(state,sale);
 if(!products.length||products.some((p:any)=>!p.proveedorToba||p.precioConInteres===null))return null;
 const subtotal=products.reduce((sum:number,p:any)=>sum+p.precioBase*p.cantidad,0);
 const discountFactor=subtotal?Math.max(0,(subtotal-amount(sale.descuento))/subtotal):1;
 const total=amount(sale.total);
 if(total<=0)return null;
 const listTotal=products.reduce((sum:number,p:any)=>sum+p.precioConInteres*p.cantidad,0)*discountFactor;
 const freight=Math.max(0,total-(subtotal-amount(sale.descuento)));
 const suggestion=round((listTotal+freight)*base/total);
 return suggestion>=base?suggestion:null;
}
export function tobaSnapshot(state:any,sale:any,payment:any,includeCosts=true):any{
 const plan=(state.configuracion?.tarjetas??[]).find((p:any)=>p.id===payment.planId);
 const provider=tobaProvider(state);
 return {version:1,tarjeta:plan?.tarjeta??'TOBA',tipo:plan?.tipo??'',cuotas:amount(plan?.cuotas)||1,
  recargoPct:amount(plan?.recargoPct),proveedorId:provider?.id??null,proveedorNombre:provider?.nombre??'TOBA',
  productos:tobaProducts(state,sale).map((p:any)=>({...p,costoUnitario:includeCosts?p.costoUnitario:null})),totalVenta:amount(sale.total),origenPrecio:payment.tobaTotal!=null?'manual':'plan'};
}
function day(value:unknown):string{
 const text=String(value??'');
 if(/^\d{4}-\d{2}-\d{2}$/.test(text))return text;
 const match=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
 return match?match[3]+'-'+match[2]+'-'+match[1]:'';
}
/** Anulaciones de operaciones TOBA (las reintegra TOBA en su POSNET; Peuser no devuelve dinero de su caja):
    devoluciones con «Anulación en el POSNET TOBA» y pedidos cancelados porque no se consiguió el producto (en los demás lo pagado no se devuelve). Devuelve importe original anulado por cobro. */
export function tobaAnulaciones(state:any):Map<string,any>{
 const out=new Map<string,any>();
 const add=(id:string,base:number,ref:string)=>{const a=out.get(id)??{base:0,refs:[]};a.base=round(a.base+base);if(!a.refs.includes(ref))a.refs.push(ref);out.set(id,a);};
 const movs=(state.movimientosCaja??[]).filter((m:any)=>isTobaMedio(m));
 for(const nc of state.notasCredito??[]){
  if(nc.medioReintegro!==TOBA_MEDIO||ncNumeroVenta(nc)==null)continue;
  let restante=ncReintegro(nc);
  for(const m of movs.filter((m:any)=>ncEsDe(nc,m.pedidoVentaNumero!=null?'pedidos':'pos',m.pedidoVentaNumero??m.pedidoNumero))){
   if(restante<=0)break;
   const libre=round(amount(m.monto)-(out.get(m.id)?.base??0));const parte=Math.min(libre,restante);
   if(parte>0){add(m.id,parte,nc.numero);restante=round(restante-parte);}
  }
 }
 for(const pv of state.pedidosVenta??[]){
  if(!pedidoDevuelto(pv))continue;
  for(const m of movs.filter((m:any)=>m.pedidoVentaNumero===pv.numero))add(m.id,round(amount(m.monto)-(out.get(m.id)?.base??0)),'PV-'+pv.numero+' cancelado');
 }
 return out;
}
const norm=(v:unknown)=>String(v??'').trim().toLocaleLowerCase('es-AR');
export function buildTobaReport(state:any,options:{branchIds:string[];from:string;to:string;global:boolean;tarjeta?:string;cuotas?:string;estado?:string}):any{
 const provider=tobaProvider(state),list=tobaList(state),warnings:string[]=[];
 const inPeriod=(value:unknown)=>{const d=day(value);return !!d&&d>=day(options.from)&&d<=day(options.to);};
 const anulaciones=tobaAnulaciones(state);
 const all=(state.movimientosCaja??[]).filter((m:any)=>options.branchIds.includes(m.sucursal)&&inPeriod(m.fecha)&&(isTobaMedio(m)||isTobaPayment(m,state))&&!['pendiente','rechazada'].includes(m.acreditacion)).map((m:any)=>{
  const order=m.pedidoVentaNumero!=null;
  const sale=(order?state.pedidosVenta:state.pedidos)?.find((p:any)=>p.numero===(order?m.pedidoVentaNumero:m.pedidoNumero));
  const nuevo=isTobaMedio(m),ficha=nuevo&&m.toba?.version===2?m.toba:null;
  const snapshot=!nuevo&&m.toba?.version===1?m.toba:null;
  const plan=nuevo?ficha:snapshot??(state.configuracion?.tarjetas??[]).find((p:any)=>p.id===m.planId);
  const client=(state.clientes??[]).find((p:any)=>p.id===sale?.clienteId);
  const cf=String(sale?.entrega?.nombreCF??'').trim();
  const products=snapshot?.productos??(!nuevo&&sale?tobaProducts(state,sale):[]);
  const base=round(amount(m.monto)),interes=round(amount(m.recargo)),cobrado=round(base+interes);
  const an=anulaciones.get(m.id),anuladoBase=Math.min(base,an?.base??0),anulado=base>0?round(cobrado*anuladoBase/base):0;
  const estado=base>0&&anuladoBase>=base-0.01?'anulada':anuladoBase>0?'anulada_parcial':(ficha?.liquidacion?.estado||'pendiente');
  const cuotas=plan?amount(plan.cuotas)||1:null;
  return {id:m.id,fecha:m.fecha,hora:m.hora??'',ref:order?'PV-'+m.pedidoVentaNumero:m.pedidoNumero!=null?'#'+m.pedidoNumero:'Sin venta vinculada',
   sucursal:m.sucursal,cliente:cf?cf+' (consumidor final)':client?.nombre??'—',cupon:m.cupon||ficha?.cupon||'',
   medio:nuevo?'POSNET TOBA':'Tarjeta / posnet TOBA (registro anterior)',posnet:nuevo?'TOBA':'legacy',facturadoPor:nuevo?'TOBA':'',
   tarjeta:nuevo?(ficha?.tarjeta||'Sin dato'):(plan?.tarjeta??'TOBA'),
   plan:nuevo?[ficha?.tarjeta,tobaCuotasTexto(cuotas)].filter(Boolean).join(' · ')+(ficha?.plan?' ('+ficha.plan+')':''):plan?[plan.tarjeta,plan.tipo].filter(Boolean).join(' '):'Plan no disponible',
   cuotas,recargoPct:plan?amount(plan.recargoPct):null,valorCuota:cuotas?round(cobrado/cuotas):null,
   base,interes,cobrado,anuladoBase:round(anuladoBase),anulado,pendiente:estado==='anulada'?0:round(cobrado-anulado),
   estadoLiquidacion:estado,estadoTexto:TOBA_ESTADOS[estado]??estado,anulaciones:an?.refs??[],
   productos:products,historico:nuevo?!!ficha:!!snapshot,estado:sale?.estado??sale?.etapa??'',totalVenta:snapshot?.totalVenta??sale?.total??null};
 }).sort((a:any,b:any)=>day(a.fecha).localeCompare(day(b.fecha))||a.hora.localeCompare(b.hora));
 /* Opciones de filtro: lo que aparece en el período más lo configurado. */
 const filtros={tarjetas:[...new Set([...tobaTarjetas(state).map((c:any)=>String(c.nombre??'')),...all.map((s:any)=>s.tarjeta)].filter(Boolean))].sort(),
  cuotas:[...new Set([...tobaTarjetas(state).flatMap((c:any)=>(c.planes??[]).map((p:any)=>amount(p.cuotas)||1)),...all.map((s:any)=>s.cuotas).filter((c:any)=>c!=null)])].sort((a:any,b:any)=>a-b),
  estados:Object.keys(TOBA_ESTADOS)};
 const sales=all.filter((s:any)=>(!options.tarjeta||norm(s.tarjeta)===norm(options.tarjeta))&&(!options.cuotas||String(s.cuotas)===String(options.cuotas))&&(!options.estado||s.estadoLiquidacion===options.estado));
 if(sales.some((s:any)=>!s.historico))warnings.push('Hay cobros anteriores sin detalle TOBA congelado: las listas y el plan se muestran como referencia actual. Los importes cobrados y el interés sí provienen del cobro registrado.');
 if(!provider)warnings.push('Elegí el proveedor TOBA en Listas TOBA para identificar sus pagos y sus costos.');
 const unknown:any[]=[];
 const payments=(state.provMovimientos??[]).filter((p:any)=>provider&&p.proveedorId===provider.id&&p.tipo==='pago'&&inPeriod(p.fecha)&&!(state.provMovimientos??[]).some((r:any)=>r.tipo==='reverso_pago'&&r.anulaPagoId===p.id)).flatMap((p:any)=>{
  const order=(state.ordenesCompra??[]).find((o:any)=>o.id===p.ocId);
  const cheque=(state.cheques??[]).find((c:any)=>c.id===p.chequeId);
  const branch=p.sucursal||order?.sucursal||cheque?.sucursal||((state.sucursales??[]).length===1?state.sucursales[0].id:null);
  if(!branch&&!options.global){unknown.push(p);return [];}
  if(branch&&!options.branchIds.includes(branch))return [];
  return [{id:p.id,fecha:p.fecha,ref:p.comprobante??'',medio:p.medio??'',detalle:p.detalle??'',monto:round(amount(p.total)),sucursal:branch,oc:order?'OC-'+order.numero:'—'}];
 });
 if(unknown.length)warnings.push(unknown.length+' pago(s) a TOBA sin sucursal no se incluyen en esta sucursal. Consultá la vista Global para verlos.');
 const collected=round(sales.reduce((sum:number,s:any)=>sum+s.cobrado,0));
 const anulado=round(sales.reduce((sum:number,s:any)=>sum+s.anulado,0)),pendiente=round(sales.reduce((sum:number,s:any)=>sum+s.pendiente,0));
 const paid=round(payments.reduce((sum:number,p:any)=>sum+p.monto,0));
 const interest=round(sales.reduce((sum:number,s:any)=>sum+s.interes,0));
 // No accounting definition is inferred from the supplier purchase price.
 const profit=list.criterioGanancia==='interes'?interest:null;
 return {sales,payments,warnings,collected,paid,profit,interest,base:round(collected-interest),anulado,pendiente,filtros,criterioGanancia:list.criterioGanancia??'',provider};
}

/** R37 · ESTRUCTURA del reporte de liquidación TOBA. NO define fórmula: el mecanismo de liquidación sigue sin confirmar, así que
    retención, margen comercial, IVA, compensación, reintegros, saldos y `liquidacionNeta` salen en null y `formulaDefinida` en false. Solo agrupa por plan lo que ya está registrado. */
export function tobaLiquidacionEstructura(report:any):any{
 const groups=new Map<string,any>();
 for(const sale of report.sales??[]){
  const key=[sale.plan,sale.cuotas??''].join('|');
  const g=groups.get(key)??{plan:sale.plan,cuotas:sale.cuotas??null,cobros:0,base:0,interes:0,cobrado:0,anulado:0,pendiente:0,
   retencionPct:null,margenComercial:null,tratamientoIva:null,compensacionDeuda:null,reintegroBancario:null,saldoComercial:null,liquidacionNeta:null};
  g.cobros++;g.base=round(g.base+sale.base);g.interes=round(g.interes+sale.interes);g.cobrado=round(g.cobrado+sale.cobrado);
  g.anulado=round(g.anulado+(sale.anulado??0));g.pendiente=round(g.pendiente+(sale.pendiente??sale.cobrado));groups.set(key,g);
 }
 return {formulaDefinida:false,pendientes:['Mecanismo de liquidación de TOBA',...TOBA_LIQUIDACION_PENDIENTE],
  planes:[...groups.values()].sort((a,b)=>String(a.plan).localeCompare(String(b.plan))||(a.cuotas??0)-(b.cuotas??0)),
  totales:{cobros:(report.sales??[]).length,base:report.base??0,interes:report.interest??0,cobrado:report.collected??0,anulado:report.anulado??0,pendiente:report.pendiente??0,liquidacionNeta:null}};
}
