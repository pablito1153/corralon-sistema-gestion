import {DOMAIN_MODELS} from './domain-schema';
import type {BusinessChanges,DomainTables} from './domain-data';
import type {Json} from './types';

export interface BusinessOperation {name:string;context?:Record<string,Json>}
const up=(c:BusinessChanges,t:string)=>c[t]?.upsert??[];
const key=(table:string)=>{const m=DOMAIN_MODELS.find(m=>m.table===table)!;return (m.columns as Record<string,{column:string}>)[m.key]?.column??'id';};
const previous=(tables:DomainTables,table:string,row:any)=>tables[table]?.find(p=>String(p[key(table)])===String(row[key(table)]));
/** Routing only. SQL authorizes the chosen operation and validates every row/cause.
 * Client selection never grants a permission or establishes a monetary value.
 */
export function inferBusinessOperation(changes:BusinessChanges,before:DomainTables):BusinessOperation|null{
 const has=(...tables:string[])=>tables.some(t=>!!changes[t]);
 // Una sucursal nueva trae sus cajas cerradas y su stock en cero: no es un movimiento de caja.
 if(up(changes,'sucursales').some(r=>!previous(before,'sucursales',r)))return {name:'branch.manage'};
 if(up(changes,'notas_credito').length)return {name:'sale.return'};
 if(up(changes,'liquidaciones_sueldo').length)return {name:'payroll.pay'};
 if(up(changes,'pagos_chofer').length)return {name:'transport.settle'};
 const eventosNuevos=(r:any)=>{const a=(r.metadata as any)?.eventos,b=(previous(before,'cierres_caja',r)?.metadata as any)?.eventos;return Array.isArray(a)&&a.length>(Array.isArray(b)?b.length:0)?a.slice(Array.isArray(b)?b.length:0):[];};
 if(up(changes,'cierres_caja').length){
  const nuevos=up(changes,'cierres_caja').flatMap(r=>previous(before,'cierres_caja',r)?eventosNuevos(r):[]);
  if(nuevos.some((e:any)=>e?.tipo==='ajuste_rendicion'))return {name:'cash.adjust'};
  if(nuevos.some((e:any)=>e?.tipo==='reversion'))return {name:'transfer.revert'};
  if(nuevos.some((e:any)=>e?.tipo==='conciliacion'))return {name:'transfer.verify'};
  return {name:up(changes,'cierres_caja').some(r=>previous(before,'cierres_caja',r))?'cash.approve':'cash.close'};
 }
 // 21/12/2026 · El Dueño revierte una acreditación: vuelve a pendiente.
 if(up(changes,'movimientos_caja').some(r=>{const old=previous(before,'movimientos_caja',r);return old?.acreditacion==='acreditada'&&r.acreditacion==='pendiente';}))return {name:'transfer.revert'};
 if(up(changes,'movimientos_caja').some(r=>{const old=previous(before,'movimientos_caja',r);return old&&r.acreditacion!==old.acreditacion;}))return {name:'transfer.verify'};
 if(up(changes,'movimientos_caja').some(r=>{const old=previous(before,'movimientos_caja',r);return !!old&&r.acreditacion===old.acreditacion&&JSON.stringify((r.metadata as any)?.diferencia??null)!==JSON.stringify((old.metadata as any)?.diferencia??null);}))return {name:'transfer.resolve'};
 if(has('asistencias'))return {name:'attendance.clock'};
 if(up(changes,'adelantos_sueldo').some(r=>{const old=previous(before,'adelantos_sueldo',r);return !!old&&!(old.metadata as any)?.anulado&&!!(r.metadata as any)?.anulado;}))return {name:'payroll.advance.void'};
 if(has('adelantos_sueldo')&&!has('liquidaciones_sueldo'))return {name:'payroll.advance'};
 const sales=up(changes,'ventas');
 const orders=up(changes,'pedidos_venta');
 if(sales.some(r=>r.estado==='cancelado'&&previous(before,'ventas',r)?.estado!=='cancelado'))return {name:'sale.cancel'};
 if(orders.some(r=>r.etapa==='cancelado'&&previous(before,'pedidos_venta',r)?.etapa!=='cancelado'))return {name:'order.cancel'};
 if(sales.some(r=>['pagado','pendiente_pago'].includes(String(r.estado))&&r.estado!==previous(before,'ventas',r)?.estado)||has('venta_pagos'))return {name:'sale.collect'};
 if(orders.some(r=>['solicitado','recibido'].includes(String(r.etapa))&&['presupuesto','rechazado',undefined].includes(previous(before,'pedidos_venta',r)?.etapa)))return {name:'order.confirm'};
 if(up(changes,'pedido_venta_pagos').some(r=>!previous(before,'pedido_venta_pagos',r)))return {name:'order.collect'};
 if(up(changes,'acopios').some(r=>r.pedido_venta_numero!=null&&!previous(before,'acopios',r)))return {name:'order.acopio'};
 if(up(changes,'orden_compra_items').some(r=>Number(r.cantidad_recibida)>Number(previous(before,'orden_compra_items',r)?.cantidad_recibida??0)))return {name:'purchase.receive'};
 if(up(changes,'acopio_materiales').some(r=>Number(r.retirado)>Number(previous(before,'acopio_materiales',r)?.retirado??0)))return {name:'acopio.retire'};
 if(has('intercambios_stock'))return {name:'stock.exchange'};
 // Despacho descuenta el stock al retirar (reserva de retiro inmediato) o toma lo que faltaba en un reparto.
 if(has('movimientos_stock')&&up(changes,'entregas').some(r=>{const old=previous(before,'entregas',r);return !!old&&['faltantes','reservado'].some(k=>JSON.stringify((old.metadata as any)?.[k]??null)!==JSON.stringify((r.metadata as any)?.[k]??null));}))return {name:'delivery.stock'};
 if(has('movimientos_stock')){
  const moves=up(changes,'movimientos_stock');
  const out=moves.filter(r=>r.tipo==='egreso'),incoming=moves.filter(r=>r.tipo==='ingreso');
  if(!has('ventas','venta_items','pedidos_venta','pedido_venta_items','acopios')&&out.length&&incoming.length&&moves.every(m=>/Transferencia (?:a|desde) /.test(String(m.observacion))))return {name:'stock.transfer'};
  return {name:'stock.adjust'};
 }
 if(has('entregas','entrega_items','hojas_reparto','hoja_reparto_entregas'))return {name:'delivery.edit'};
 // Volver a pedirle a un proveedor lo de un cliente: nace otra orden y el pedido solo cambia a cuál sigue. Es una compra, no una venta.
 const mismaEtapa=(t:string,campo:string)=>up(changes,t).every(r=>{const old=previous(before,t,r);return !!old&&old[campo]===r[campo];});
 if(up(changes,'ordenes_compra').some(r=>!previous(before,'ordenes_compra',r))&&!has('venta_items','pedido_venta_items')&&mismaEtapa('ventas','estado')&&mismaEtapa('pedidos_venta','etapa'))return {name:'purchase.edit'};
 if(has('ventas','venta_items'))return {name:'sale.prepare'};
 if(has('pedidos_venta','pedido_venta_items')){
  if(orders.some(r=>['recibido','entregado'].includes(String(r.etapa))))return {name:'order.progress'};
  return {name:'order.prepare'};
 }
 if(has('acopio_pagos'))return {name:'acopio.collect'};
 // El Dueño responde un pedido de mejora de presupuesto (mejorado o no se puede mejorar).
 if(up(changes,'presupuestos').some(r=>{const e=(r.metadata as any)?.mejora?.estado,old=(previous(before,'presupuestos',r)?.metadata as any)?.mejora?.estado;return old==='pedida'&&(e==='mejorada'||e==='rechazada');}))return {name:'quote.improve'};
 if(has('presupuestos','presupuesto_items'))return {name:'sale.quote'};
 if(has('ordenes_compra','orden_compra_items'))return {name:'purchase.edit'};
 if(up(changes,'movimientos_proveedor').some(r=>r.tipo==='reverso_pago'))return {name:'provider.void_payment'};
 if(has('movimientos_proveedor'))return {name:up(changes,'movimientos_proveedor').some(r=>r.tipo==='pago')?'provider.pay':'provider.record'};
 // Un cheque rechazado vuelve a cargar su importe en la cuenta del cliente dentro de la misma gestión.
 if(up(changes,'cheques').some(r=>r.estado==='rechazado'&&previous(before,'cheques',r)?.estado!=='rechazado'))return {name:'cheque.manage'};
 if(has('cuenta_corriente_movimientos'))return {name:has('movimientos_caja')?'account.collect':'account.compensate'};
 if(has('empleados'))return {name:'employee.manage'};
 if(has('fletes','trabajos_transporte','viajes_proveedor','adelantos_chofer','movimientos_transporte','vehiculos'))return {name:'transport.edit'};
 if(up(changes,'cajas').some(r=>r.abierta===true&&previous(before,'cajas',r)?.abierta!==true))return {name:'cash.open'};
 if(has('movimientos_manuales','movimientos_caja','caja_movimientos','cajas'))return {name:'cash.entry'};
 if(up(changes,'stock_sucursal').some(r=>Number(r.cantidad)!==Number(previous(before,'stock_sucursal',r)?.cantidad??0)))return {name:'stock.adjust'};
 // Depositar, acreditar o rechazar un cheque cambia solo su estado.
 if(has('cheques'))return {name:'cheque.manage'};
 return null;
}
