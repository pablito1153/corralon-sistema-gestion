import {cashDay,cashRound} from './cash-report';
import {outsideAdvances} from './expenses';
/** A week has one identity across browsers; optimistic row revisions reject a second concurrent payment. */
export async function payrollPaymentId(employeeId:string,week:string):Promise<string>{
 const data=new TextEncoder().encode(JSON.stringify([employeeId,cashDay(week)]));
 const digest=await crypto.subtle.digest('SHA-256',data);
 return 'ps-'+[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
}
export const payrollMethods=['Efectivo','Transferencia','Billetera virtual / QR','Cheque'];
export function payrollSources(medio:string,transport=false):Array<{id:string;label:string}>{
 if(medio==='Efectivo')return transport?[{id:'caja_transporte',label:'Caja del servicio de transporte'},{id:'fondos_dueno',label:'Fondos del dueño / caja chica'}]:[{id:'caja_pos',label:'Caja de mostrador'},{id:'caja_pedidos',label:'Caja de ventas por pedidos'},{id:'fondos_dueno',label:'Fondos del dueño / caja chica'}];
 return medio==='Billetera virtual / QR'?[{id:'billetera',label:'Billetera virtual'}]:[{id:'banco',label:'Cuenta bancaria'}];
}
export function readPayrollPayment(input:any,options:{today:string;amount:number;transport?:boolean;branchIds:string[];cashAllowed:(branch:string,channel:string)=>boolean}):any{
 const fecha=cashDay(input.fecha),today=cashDay(options.today),amount=cashRound(options.amount);
 if(!fecha||fecha>today)throw new Error('Ingresá una fecha de pago válida, hasta el día de hoy.');
 if(!Number.isFinite(amount)||amount<0)throw new Error('El importe a pagar no puede ser negativo.');
 if(!options.branchIds.includes(input.sucursal))throw new Error('Elegí una sucursal habilitada para el pago.');
 const base={pagoVersion:1,fecha:fecha.split('-').reverse().join('/'),sucursal:input.sucursal,referencia:String(input.referencia||'').trim(),observacion:String(input.observacion||'').trim()};
 if(amount===0)return {...base,medioPago:'Sin desembolso',origenFondos:'sin_desembolso',origenDetalle:'Liquidación con neto cero; sin salida de dinero'};
 const medioPago=String(input.medioPago||''),origenFondos=String(input.origenFondos||'');
 if(!payrollMethods.includes(medioPago)||!payrollSources(medioPago,options.transport).some(s=>s.id===origenFondos))throw new Error('Revisá el medio de pago y el origen del dinero.');
 if(['caja_pos','caja_pedidos'].includes(origenFondos)){
  if(fecha!==today)throw new Error('Para descontar de un turno abierto, la fecha del pago debe ser hoy.');
  if(!options.cashAllowed(input.sucursal,origenFondos==='caja_pos'?'pos':'pedidos'))throw new Error('La caja elegida debe estar abierta y tenés que tener permiso para operarla.');
 }
 const origenDetalle=String(input.origenDetalle||'').trim();
 if(!origenDetalle)throw new Error('Indicá de qué cuenta, billetera o fondo salió el dinero.');
 if(medioPago==='Cheque'&&!base.referencia)throw new Error('Indicá el número de cheque.');
 return {...base,medioPago,origenFondos,origenDetalle};
}
/** Actual outflows only: net payroll + advances, never gross payroll a second time. */
export function payrollExpenses(state:any,branchIds:string[],includeTransport=false):any[]{
 const rows=(state.movimientosManuales||[]).concat(outsideAdvances(state)).filter((m:any)=>m.tipo==='egreso'&&m.categoria==='Sueldos'&&branchIds.includes(m.sucursal)).map((m:any)=>({...m,sector:'Corralón',empleado:m.empleadoNombre||'',medioPago:m.medioPago||'No registrado',origenDetalle:m.origenDetalle||'Origen no registrado',comprobante:m.referencia||'',concepto:m.descripcion,monto:cashRound(m.monto)}));
 if(includeTransport){
  for(const p of state.transporte?.pagosChofer||[]){const employee=state.empleados?.find((e:any)=>e.id===p.empleadoId),branch=p.sucursal||employee?.sucursal;if(!branchIds.includes(branch))continue;rows.push({...p,sucursal:branch,sector:'Transporte',empleado:p.empleadoNombre||employee?.nombre||'',medioPago:p.medioPago||'No registrado',origenDetalle:p.origenDetalle||'Origen no registrado',comprobante:p.referencia||'',concepto:'Pago a chofer · '+(p.modalidad||''),monto:cashRound(p.neto)});}
  for(const a of state.transporte?.adelantos||[]){const employee=state.empleados?.find((e:any)=>e.id===a.empleadoId),branch=a.sucursal||employee?.sucursal;if(!branchIds.includes(branch))continue;rows.push({...a,sucursal:branch,sector:'Transporte',empleado:employee?.nombre||'',medioPago:a.medioPago||'No registrado',origenDetalle:a.origenDetalle||'Origen no registrado',comprobante:a.referencia||'',concepto:'Adelanto a chofer',monto:cashRound(a.monto)});}
 }
 return rows.filter((r:any)=>r.monto>0).sort((a:any,b:any)=>cashDay(a.fecha).localeCompare(cashDay(b.fecha))||String(a.id).localeCompare(String(b.id)));
}
