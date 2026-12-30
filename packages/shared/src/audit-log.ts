/** Resumen legible de una fila de la tabla de auditoría (quién cambió qué). */
export interface AuditEntry{id:number;tabla:string;registro:string;operacion:string;usuario_id:string|null;antes:Record<string,unknown>|null;despues:Record<string,unknown>|null;created_at:string}
const OPERATIONS:Record<string,string>={INSERT:'Alta',UPDATE:'Cambio',DELETE:'Baja'};
export const AUDIT_TABLES:Record<string,string>={
 productos:'Artículos',stock_sucursal:'Stock',movimientos_stock:'Movimientos de stock',clientes:'Clientes',proveedores:'Proveedores',ventas:'Ventas',
 venta_items:'Ítems de venta',pedidos_venta:'Ventas por pedidos',movimientos_caja:'Movimientos de caja',cierres_caja:'Cierres de caja',
 ordenes_compra:'Órdenes de compra',cheques:'Cheques',empleados:'Empleados',asistencias:'Asistencias',perfiles:'Usuarios',listas_precios:'Listas de precios',
 configuracion:'Configuración',sucursales:'Sucursales',historial_precios:'Historial de precios',
 socios:'Socios',socios_retiros:'Retiros de socios',socios_gastos:'Gastos fuera de caja',socios_repartos:'Reparto de ganancias'
};
const SKIP=new Set(['version','updated_at','created_at','actualizado_en','creado_en']);
export const auditTableLabel=(table:string)=>AUDIT_TABLES[table]??table.replace(/_/g,' ');
export const auditOperationLabel=(operation:string)=>OPERATIONS[String(operation).toUpperCase()]??operation;
const short=(value:unknown)=>{
 if(value===null||value===undefined)return '—';
 const text=typeof value==='object'?JSON.stringify(value):String(value);
 return text.length>60?text.slice(0,57)+'…':text;
};
/** Campos que cambiaron en un UPDATE; en altas y bajas, los primeros datos del registro. */
export function auditChanges(entry:Pick<AuditEntry,'operacion'|'antes'|'despues'>):{campo:string;antes:string;despues:string}[]{
 const before=entry.antes??{},after=entry.despues??{};
 const keys=[...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>!SKIP.has(k));
 if(String(entry.operacion).toUpperCase()==='UPDATE')
  return keys.filter(k=>JSON.stringify(before[k])!==JSON.stringify(after[k])).map(k=>({campo:k,antes:short(before[k]),despues:short(after[k])}));
 const source=entry.despues??entry.antes??{};
 return keys.filter(k=>source[k]!==null&&source[k]!==''&&source[k]!==undefined).slice(0,6).map(k=>({campo:k,antes:'',despues:short(source[k])}));
}
