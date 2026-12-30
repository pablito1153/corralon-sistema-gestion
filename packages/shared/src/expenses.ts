/** Qué cuenta como gasto del negocio (29/12/2026). Lo usan el módulo Gastos, los reportes y el reparto de ganancias. */
export const PROVEEDOR_RUBRO='Pago a proveedor',FLETE_COMPRA_RUBRO='Flete de compra';
/** Rubros con pantalla propia: no se ofrecen ni se crean como gasto común. */
export const RUBROS_RESERVADOS=['Sueldos',PROVEEDOR_RUBRO,FLETE_COMPRA_RUBRO];
/** Comisión de un vendedor: el reparto ya la resta al calcularla, así que pagarla no vuelve a restar. «Comisión bancaria» sí es un gasto. */
export const esComisionVendedor=(rubro:unknown):boolean=>/^comisi[oó]n(es)?(\s+(de|a)\s+(l[oa]s?\s+)?(vendedor|preventista).*)?$/i.test(String(rubro??'').trim());
/** Un rubro renombrado recuerda en `antes` sus nombres anteriores: los asientos no se tocan y se muestran con el nombre de hoy. */
export const rubroVigente=(rubros:any[],nombre:any):any=>rubros.find(r=>r.nombre===nombre)?nombre:rubros.find(r=>(r.antes??[]).includes(nombre))?.nombre??nombre;
export function renombrarRubro(rubros:any[],viejo:string,nuevo:string):any[]{
 return rubros.map(r=>r.nombre!==viejo?r:{...r,nombre:nuevo,antes:[...new Set([...(r.antes??[]),viejo])].filter(x=>x!==nuevo)});
}
export const esViatico=(rubro:unknown):boolean=>/vi[aá]tico/i.test(String(rubro??''));
/** Plata que salió por mercadería: ya resta como costo de lo vendido. El flete de una compra cancelada no quedó en ningún costo, así que sí es gasto. */
export function isPurchaseOutflow(state:any,m:any):boolean{
 if(m.categoria===PROVEEDOR_RUBRO)return true;
 return m.categoria===FLETE_COMPRA_RUBRO&&(state.ordenesCompra??[]).find((o:any)=>o.id===m.ocId)?.estado!=='cancelada';
}
/** Adelantos que no salieron de una caja: no tienen asiento, pero son plata del negocio (al pagar el sueldo solo se anota el neto). */
export function outsideAdvances(state:any):any[]{
 const manuales:any[]=state.movimientosManuales??[];
 return (state.adelantos??[]).filter((a:any)=>!a.anulado&&!a.manualId&&Number(a.monto)>0).map((a:any)=>{
  const e=(state.empleados??[]).find((x:any)=>x.id===a.empleadoId);
  return {id:'adelanto:'+a.id,tipo:'egreso',caja:'externa',sucursal:e?.sucursal??null,monto:Number(a.monto),fecha:a.fecha,hora:'',usuario:a.usuario??'',categoria:'Sueldos',descripcion:'Adelanto de sueldo · '+(e?.nombre??'empleado'),empleadoNombre:e?.nombre??'',origenDetalle:'Fuera de la caja',medioPago:'Efectivo'};
 }).filter((x:any)=>!manuales.some(m=>m.categoria==='Sueldos'&&m.fecha===x.fecha&&m.descripcion===x.descripcion&&Number(m.monto)===x.monto));
}
