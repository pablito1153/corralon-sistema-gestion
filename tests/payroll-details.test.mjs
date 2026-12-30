import test from 'node:test';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';
const {readPayrollPayment,payrollExpenses,payrollPaymentId}=createTsLoader()(root+'/packages/shared/src/payroll-payment.ts');
const options={today:'2026-10-15',amount:14000,branchIds:['a'],cashAllowed:()=>true};
const input={fecha:'2026-10-15',sucursal:'a',medioPago:'Efectivo',origenFondos:'caja_pos',origenDetalle:'Caja mostrador · Central'};
test('datos de pago validan fecha, medio, origen y disponibilidad de caja',()=>{
 assert.equal(readPayrollPayment(input,options).fecha,'15/10/2026');
 assert.throws(()=>readPayrollPayment({...input,fecha:'2026-10-16'},options),/fecha/);assert.throws(()=>readPayrollPayment({...input,fecha:'2026-10-14'},options),/turno abierto/);assert.throws(()=>readPayrollPayment(input,{...options,cashAllowed:()=>false}),/abierta/);assert.throws(()=>readPayrollPayment({...input,medioPago:'Transferencia'},options),/medio de pago/);assert.throws(()=>readPayrollPayment({...input,sucursal:'otra'},options),/sucursal/);assert.throws(()=>readPayrollPayment(input,{...options,amount:-1}),/negativo/);
});
test('pagos externos admiten fecha real anterior y exigen identificar cuenta o fondo',()=>{
 const facts=readPayrollPayment({...input,fecha:'2026-10-14',medioPago:'Transferencia',origenFondos:'banco',origenDetalle:'Banco Nación · empresa',referencia:'OP-23'},options);assert.equal(facts.fecha,'14/10/2026');assert.equal(facts.referencia,'OP-23');assert.throws(()=>readPayrollPayment({...input,origenFondos:'fondos_dueno',origenDetalle:''},options),/Indicá/);assert.throws(()=>readPayrollPayment({...input,medioPago:'Cheque',origenFondos:'banco'},options),/cheque/);assert.equal(readPayrollPayment({...input,medioPago:'Cheque',origenFondos:'banco',referencia:'001'},options).referencia,'001');
});
test('neto cero no exige salida de dinero y transporte admite su caja independiente',()=>{
 assert.equal(readPayrollPayment({fecha:input.fecha,sucursal:'a'},{...options,amount:0}).medioPago,'Sin desembolso');assert.equal(readPayrollPayment({...input,origenFondos:'caja_transporte'},{...options,transport:true}).origenFondos,'caja_transporte');assert.throws(()=>readPayrollPayment(input,{...options,transport:true}),/origen/);
});
function seed(data){
 data.tables.sucursales=[{id:'a',nombre:'Central',activa:true},{id:'b',nombre:'Depósito',activa:true}];
 data.tables.empleados=[{id:'e',nombre:'Empleado QA',puesto:'Operario',sucursal:'a',activo:true},{id:'ch',nombre:'Chofer QA',puesto:'Chofer',sucursal:'a',activo:true}];
 data.tables.configuracion_empresa[0].puestos=[{nombre:'Operario',valorDia:30000}];
 data.tables.asistencias=[{id:'as',empleado_id:'e',fecha:'2026-10-12',turno:'mañana',ingreso:'08:00',salida:'12:00'}];data.tables.adelantos_sueldo=[{id:'ad',empleado_id:'e',fecha:'2026-10-12',monto:1000}];
 data.tables.cajas=['pos','pedidos'].map(c=>({id:JSON.stringify([c,'a']),canal:c,sucursal:'a',abierta:true,fecha_apertura:'2026-10-15',hora_apertura:'08:00',monto_inicial:50000,turno:'mañana',usuario:'Cajera'}));data.tables.caja_movimientos=['pos','pedidos'].map(c=>({id:JSON.stringify([JSON.stringify([c,'a']),0]),caja_id:JSON.stringify([c,'a']),orden:0,tipo:'apertura',monto:50000,medio_pago:'Efectivo',metadata:{fecha:'15/10/2026'}}));
}
async function clock(run,configure=seed){const RealDate=globalThis.Date;globalThis.Date=class extends RealDate{constructor(...args){if(args.length)super(...args);else super('2026-10-15T11:00:00-03:00');}};try{await withSystem(run,configure);}finally{globalThis.Date=RealDate;}}
async function open(h){await h.nav('personal');await h.click('[data-ptab="sueldos"]');await h.click('.sueldo-pagar[data-e="e"]');}
async function report(h){await h.nav('reportes');await h.click('[data-rtab2="catalogo"]');await h.click('[data-rep="k_sueldos"]');}
test('pagar desde mostrador descuenta solo esa caja y muestra fecha, origen y gasto en todos los reportes',()=>clock(async h=>{
 await open(h);assert.equal(h.commits.length,0);assert.equal(h.$('#sp-origen').value,'caja_pos');h.$('#sp-ref').value='REC-001';h.$('#sp-obs').value='Pago semanal completo';await h.click('#sp-confirmar');
 const p=h.data.tables.liquidaciones_sueldo[0],m=h.data.tables.movimientos_manuales[0];assert.equal(p.neto,14000);assert.equal(p.fecha,'2026-10-15');assert.equal(p.metadata.medioPago,'Efectivo');assert.equal(p.metadata.origenDetalle,'Caja de mostrador · Central');assert.equal(m.metadata.sueldoId,p.id);assert.equal(m.metadata.referencia,'REC-001');assert.equal(h.data.tables.adelantos_sueldo[0].metadata.descontadoEn,p.id);assert.equal(h.data.tables.caja_movimientos.filter(r=>r.tipo==='egreso').length,1);assert.equal(h.data.tables.caja_movimientos.find(r=>r.tipo==='egreso').caja_id,'["pos","a"]');assert.match(h.$('#content').textContent,/Pago semanal completo/);
 await report(h);assert.match(h.$('#content').textContent,/Empleado QA/);assert.match(h.$('#content').textContent,/14.000/);assert.match(h.$('#content').textContent,/Caja de mostrador · Central/);assert.match(h.$('#content').textContent,/REC-001/);await h.click('[data-rtab2="ingresos"]');assert.match(h.$('#content').textContent,/Sueldos y adelantos/);/* 14.000 del pago + 1.000 del adelanto que no salió de una caja (29/12/2026) */assert.match(h.$('#content').textContent,/15.000/);await h.click('[data-rtab2="mensual"]');assert.match(h.$('#content').textContent,/Sueldos/);assert.match(h.$('#content').textContent,/14.000/);
 await h.reload();await h.nav('personal');await h.click('[data-ptab="historial"]');assert.match(h.$('#content').textContent,/Caja de mostrador · Central/);assert.match(h.$('#content').textContent,/15\/10\/2026/);await h.nav('cajadiaria');await h.click('[data-ctab="resumen"]');assert.match(h.$('.cash-day-report').textContent,/36.000/);assert.match(h.$('.cash-day-report').textContent,/14.000/);
}));
test('caja de pedidos registra un egreso vinculado y deja mostrador intacto',()=>clock(async h=>{
 await open(h);await h.change('#sp-origen','caja_pedidos');await h.click('#sp-confirmar');const m=h.data.tables.movimientos_manuales[0];assert.equal(m.caja,'pedidos');assert.equal(m.metadata.origenFondos,'caja_pedidos');assert.equal(h.data.tables.caja_movimientos.filter(r=>r.tipo==='egreso'&&r.caja_id==='["pos","a"]').length,0);assert.equal(h.data.tables.caja_movimientos.filter(r=>r.tipo==='egreso'&&r.caja_id==='["pedidos","a"]').length,1);
}));
test('transferencia de fecha anterior queda como gasto ese día, conserva datos y no toca el efectivo',()=>clock(async h=>{
 await open(h);await h.change('#sp-medio','Transferencia');assert.equal(h.$('#sp-origen').value,'banco');h.$('#sp-fecha').value='2026-10-14';h.$('#sp-detalle').value='Banco Nación · cuenta empresa';h.$('#sp-ref').value='OP-123';await h.click('#sp-confirmar');assert.equal(h.data.tables.caja_movimientos.filter(r=>r.tipo==='egreso').length,0);const m=h.data.tables.movimientos_manuales[0];assert.equal(m.caja,'externa');assert.equal(m.fecha,'2026-10-14');assert.equal(m.metadata.medioPago,'Transferencia');await report(h);assert.match(h.$('#content').textContent,/14\/10\/2026/);assert.match(h.$('#content').textContent,/Banco Nación/);await h.change('#rep-periodo','hoy');assert.doesNotMatch(h.$('#content').textContent,/OP-123/);await h.change('#rep-periodo','mes');
 let blob;const create=URL.createObjectURL,click=window.HTMLAnchorElement.prototype.click;URL.createObjectURL=b=>{blob=b;return 'blob:qa'};window.HTMLAnchorElement.prototype.click=function(){};try{await h.click('#rep-csv');const csv=await blob.text();assert.match(csv,/Transferencia/);assert.match(csv,/Banco Nación/);assert.match(csv,/OP-123/);assert.match(csv,/14.000/);}finally{URL.createObjectURL=create;window.HTMLAnchorElement.prototype.click=click;}
 await h.nav('cajadiaria');await h.click('[data-ctab="resumen"]');assert.doesNotMatch(h.$('.cash-day-report').textContent,/Sueldo semanal/);
}));
test('cancelar no liquida ni descuenta adelantos; origen incompleto, caja cerrada y fecha futura no guardan',()=>clock(async h=>{
 await open(h);globalThis.confirm=()=>false;await h.click('#sp-confirmar');assert.equal(h.commits.length,0);assert.equal(h.data.tables.adelantos_sueldo[0].metadata?.descontadoEn,undefined);await h.close();globalThis.confirm=()=>true;await h.click('.sueldo-pagar[data-e="e"]');await h.change('#sp-medio','Transferencia');await h.click('#sp-confirmar');assert.equal(h.commits.length,0);h.$('#sp-detalle').value='Banco';h.$('#sp-fecha').value='2026-10-16';await h.click('#sp-confirmar');assert.equal(h.commits.length,0);await h.close();
},data=>{seed(data);data.tables.cajas.forEach(c=>c.abierta=false);}));
test('fondos del dueño registra el origen como gasto sin descontar cajas, aun estando abiertas',()=>clock(async h=>{
 await open(h);await h.change('#sp-origen','fondos_dueno');h.$('#sp-detalle').value='Caja chica de Pablo';await h.click('#sp-confirmar');assert.equal(h.data.tables.movimientos_manuales[0].metadata.origenDetalle,'Caja chica de Pablo');assert.equal(h.data.tables.caja_movimientos.filter(r=>r.tipo==='egreso').length,0);await report(h);assert.match(h.$('#content').textContent,/Caja chica de Pablo/);assert.equal(document.querySelectorAll('.nav-rep.active').length,1);
}));
test('gasto neto y adelanto se suman una sola vez, y un registro viejo no inventa su origen',()=>{
 const state={movimientosManuales:[{id:'ad',tipo:'egreso',categoria:'Sueldos',sucursal:'a',fecha:'12/10/2026',monto:1000,descripcion:'Adelanto'},{id:'net',tipo:'egreso',categoria:'Sueldos',sucursal:'a',fecha:'15/10/2026',monto:14000,descripcion:'Sueldo',medioPago:'Efectivo',origenDetalle:'Mostrador'}],pagosSueldo:[{bruto:15000,neto:14000}]};const r=payrollExpenses(state,['a']);assert.equal(r.reduce((a,p)=>a+p.monto,0),15000);assert.equal(r[0].origenDetalle,'Origen no registrado');assert.equal(payrollExpenses(state,['b']).length,0);
});
test('pago al chofer conserva el origen bancario y entra una sola vez en reporte del sector transporte',()=>clock(async h=>{
 await h.nav('transporte');await h.click('[data-trtab="sueldos"]');await h.click('#trs-pagar');await h.change('#sp-medio','Transferencia');h.$('#sp-detalle').value='Banco transporte';h.$('#sp-ref').value='TR-001';await h.click('#sp-confirmar');assert.equal(h.data.tables.pagos_chofer[0].neto,25000);assert.equal(h.data.tables.pagos_chofer[0].metadata.origenDetalle,'Banco transporte');assert.equal(h.data.tables.movimientos_manuales.length,0);assert.equal(h.data.tables.viajes_proveedor[0].pagado_chofer,h.data.tables.pagos_chofer[0].id);await report(h);assert.match(h.$('#content').textContent,/Transporte/);assert.match(h.$('#content').textContent,/Banco transporte/);assert.match(h.$('#content').textContent,/25.000/);
},data=>{seed(data);data.tables.viajes_proveedor=[{id:'v',fecha:'2026-10-15',chofer_id:'ch',motivo:'Viaje QA',pago_chofer:25000,egresos:[]}];}));

test('la misma persona y semana tienen una identidad estable para rechazar pagos concurrentes repetidos',async()=>{
 const a=await payrollPaymentId('empleado','12/10/2026'),b=await payrollPaymentId('empleado','2026-10-12');assert.equal(a,b);assert.notEqual(a,await payrollPaymentId('otro','2026-10-12'));assert.notEqual(a,await payrollPaymentId('empleado','2026-10-19'));assert.equal(a.length,67);
});
test('cancelar la confirmación con caja abierta conserva el sueldo y los adelantos pendientes',()=>clock(async h=>{
 await open(h);let calls=0;globalThis.confirm=()=>{calls++;return false;};await h.click('#sp-confirmar');assert.equal(calls,1);assert.equal(h.commits.length,0);assert.equal(h.data.tables.liquidaciones_sueldo.length,0);assert.equal(h.data.tables.adelantos_sueldo[0].metadata?.descontadoEn,undefined);await h.close();
}));

test('respuesta real de Supabase conserva fecha y origen, y el reporte suma solo los gastos pagados',async()=>{
 const f=JSON.parse(await fs.readFile(new URL('./fixtures/payroll-details-db.json',import.meta.url),'utf8')),{inflateBusiness}=createTsLoader()(root+'/packages/shared/src/domain-data.ts'),s=inflateBusiness(f.snapshot).data;
 assert.equal(f.status,'pass');assert.equal(f.idempotentRetry,true);assert.equal(f.concurrentDuplicateRejected,true);assert.equal(f.atomicNegativeExpenseRejected,true);const p=s.pagosSueldo[0];assert.equal(p.id,f.stableId);assert.equal(p.fecha,'14/10/2026');assert.equal(p.medioPago,'Transferencia');assert.equal(p.origenDetalle,'Banco QA · cuenta empresa');const rows=payrollExpenses(s,[f.branch],true);assert.equal(rows.length,2);assert.equal(rows.reduce((a,r)=>a+r.monto,0),f.expected.total);assert.equal(rows.find(r=>r.sector==='Corralón').monto,f.expected.corralon);assert.equal(rows.find(r=>r.sector==='Transporte').monto,f.expected.transporte);assert.equal(payrollExpenses(s,[f.branch],false).length,1);
});
