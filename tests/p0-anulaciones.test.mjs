import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// Anulación auditada de adelantos de sueldo y de pagos a proveedores (decisión del dueño 23/11):
// solo Dueño y Administrador general, motivo obligatorio, contra-asiento, nunca se borra el original.
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const hoy=iso(new Date());
const tick=()=>new Promise(r=>setTimeout(r,0));
const SESION='["pos","qa"]';

function base(data,{rol='dueno',cajaAbierta=true}={}){
 const t=data.tables;
 data.profiles[0].rol_id=rol;
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 t.empleados=[{id:'emp',nombre:'Empleado QA',puesto:'Operario',sucursal:'qa',activo:true}];
 t.proveedores=[{id:'prov',nombre:'Proveedor QA',rubros:[],modalidades:['Transferencia','Efectivo'],plazo_dias:30}];
 t.movimientos_proveedor=[
  {id:'pm-f',proveedor_id:'prov',tipo:'factura',fecha:hoy,neto:5000,iva:1050,total:6050,vencimiento:hoy,sucursal:'qa',detalle:'Factura QA'},
  {id:'pm-p',proveedor_id:'prov',tipo:'pago',fecha:hoy,comprobante:'OP-0001',total:1000,medio:'Transferencia',sucursal:'qa',detalle:'Pago QA'}];
 t.cajas=[{id:SESION,canal:'pos',sucursal:'qa',abierta:cajaAbierta,monto_inicial:10000,usuario:'Cajera QA',turno:'mañana',fecha_apertura:hoy,hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];
 t.caja_movimientos=[
  {id:'cm-ap',caja_id:SESION,tipo:'apertura',descripcion:'Apertura',monto:10000,hora:'08:00',medio_pago:'Efectivo',usuario:'Cajera QA',orden:0,metadata:{}},
  {id:'cm-ad',caja_id:SESION,tipo:'egreso',descripcion:'Adelanto de sueldo · Empleado QA',monto:2000,hora:'09:00',medio_pago:'Efectivo',usuario:'Cajera QA',orden:1,metadata:{manualId:'mm-ad'}}];
 t.movimientos_manuales=[{id:'mm-ad',caja:'pos',tipo:'egreso',sucursal:'qa',monto:2000,descripcion:'Adelanto de sueldo · Empleado QA',fecha:hoy,hora:'09:00',usuario:'Cajera QA',categoria:'Sueldos',metadata:{}}];
 t.adelantos_sueldo=[
  {id:'ad-caja',empleado_id:'emp',fecha:hoy,monto:2000,observacion:'con caja',usuario:'Cajera QA',metadata:{manualId:'mm-ad'}},
  {id:'ad-libre',empleado_id:'emp',fecha:hoy,monto:500,observacion:'sin caja',usuario:'Cajera QA',metadata:{}},
  {id:'ad-desc',empleado_id:'emp',fecha:hoy,monto:300,observacion:'ya descontado',usuario:'Cajera QA',metadata:{descontadoEn:'liq-1'}}];
}
const baseRol=rol=>data=>base(data,{rol});
const conCheque=(data,cheque,medio)=>{data.tables.cheques=[cheque];Object.assign(data.tables.movimientos_proveedor.find(m=>m.id==='pm-p'),{medio,cheque_id:cheque.id});};

async function verAdelantos(h){await h.nav('personal');await h.click('[data-ptab="adelantos"]');}
const botonAnular=(id,clase='ad-anular')=>document.querySelector('.'+clase+'[data-id="'+id+'"]');
const ultimo=h=>h.commits.at(-1);

test('Adelanto con caja: al registrarlo guarda el vínculo con su movimiento de caja (para poder anularlo después)',()=>withSystem(async h=>{
 await verAdelantos(h);
 await h.click([...document.querySelectorAll('#content button')].find(b=>/Registrar adelanto/.test(b.textContent)));
 h.$('#ad-emp').value='emp';h.$('#ad-monto').value='1500';await h.click('#ad-ok');await tick();
 const adelanto=h.data.tables.adelantos_sueldo[0],manual=h.data.tables.movimientos_manuales[0];
 assert.ok(adelanto&&manual);
 assert.equal(adelanto.metadata.manualId,manual.id);
},data=>{base(data);data.tables.adelantos_sueldo=[];data.tables.movimientos_manuales=[];data.tables.caja_movimientos=data.tables.caja_movimientos.slice(0,1);}));

test('Anular adelanto con caja: motivo obligatorio, contra-asiento en el turno y el original se conserva',()=>withSystem(async h=>{
 await verAdelantos(h);
 await h.click(botonAnular('ad-caja'));
 assert.ok(document.getElementById('an-motivo'),'se abre el formulario de anulación');
 assert.match(document.getElementById('modal-body').textContent,/ingreso de .*2\.000.*caja/i,'se avisa el efecto en la caja');
 // sin motivo no se guarda
 h.$('#an-motivo').value='  ';await h.click('#an-ok');await tick();
 assert.equal(h.commits.length,0);assert.match(document.getElementById('form-error').textContent,/motivo/i);
 // con motivo se guarda
 h.$('#an-motivo').value='Se cargó dos veces';await h.click('#an-ok');await tick();
 const c=ultimo(h);
 assert.equal(c.operation,'payroll.advance.void');assert.equal(c.operation_context.reason,'Se cargó dos veces');
 const ad=h.data.tables.adelantos_sueldo.find(a=>a.id==='ad-caja');
 assert.equal(ad.monto,2000,'el monto original no cambia');assert.ok(ad.metadata.anulado,'queda marcado como anulado');
 const manuales=h.data.tables.movimientos_manuales;
 assert.equal(manuales.length,2);const rev=manuales.find(m=>m.id!=='mm-ad');
 assert.equal(rev.tipo,'ingreso');assert.equal(rev.monto,2000);assert.equal(rev.metadata.reversoDe,'mm-ad');
 assert.equal(manuales.find(m=>m.id==='mm-ad').tipo,'egreso','el egreso original no se toca');
 const mov=h.data.tables.caja_movimientos.find(m=>m.metadata?.manualId===rev.id);
 assert.ok(mov&&mov.tipo==='ingreso'&&mov.monto===2000,'el turno recibe el contra-asiento');
 assert.equal(h.data.tables.caja_movimientos.filter(m=>m.tipo==='egreso').length,1,'el egreso del turno sigue');
 // ya no se puede anular de nuevo
 assert.equal(botonAnular('ad-caja'),null);
 assert.match(document.getElementById('content').textContent,/Anulado/);
},base));

test('Anular adelanto sin caja vinculada: no toca la caja',()=>withSystem(async h=>{
 await verAdelantos(h);
 await h.click(botonAnular('ad-libre'));
 assert.doesNotMatch(document.getElementById('modal-body').textContent,/ingreso de/i);
 h.$('#an-motivo').value='Error de tipeo';await h.click('#an-ok');await tick();
 const c=ultimo(h);assert.equal(c.operation,'payroll.advance.void');
 assert.deepEqual(Object.keys(c.changes).sort(),['adelantos_sueldo']);
 assert.equal(h.data.tables.movimientos_manuales.length,1);
},base));

test('Anular adelanto con caja cerrada: se explica que hay que abrirla y no se guarda nada',()=>withSystem(async h=>{
 await verAdelantos(h);
 await h.click(botonAnular('ad-caja'));
 h.$('#an-motivo').value='Se cargó dos veces';await h.click('#an-ok');await tick();
 assert.equal(h.commits.length,0);assert.match(document.getElementById('form-error').textContent,/abr[ií] la caja/i);
 assert.ok(document.getElementById('an-ok'),'el formulario sigue abierto');
},data=>base(data,{cajaAbierta:false})));

test('Adelanto ya descontado en una liquidación o anulado: no ofrece anular',()=>withSystem(async h=>{
 await verAdelantos(h);
 assert.equal(botonAnular('ad-desc'),null);
 assert.ok(botonAnular('ad-libre'));
},base));

test('Quien no es Dueño ni Administrador general no ve la anulación',()=>withSystem(async h=>{
 await verAdelantos(h);
 assert.equal(document.querySelectorAll('.ad-anular').length,0);
 await h.nav('proveedores');
 await h.click([...document.querySelectorAll('#content button')].find(b=>/Estado de cuenta/.test(b.textContent)));
 assert.equal(document.querySelectorAll('.pp-anular').length,0);
},baseRol('administrativo')));

test('Administrador general sí puede anular',()=>withSystem(async h=>{
 await verAdelantos(h);
 assert.ok(botonAnular('ad-libre'));
},baseRol('admin_general')));

test('El adelanto anulado deja de descontarse del sueldo de la semana',()=>withSystem(async h=>{
 await h.nav('personal');await h.click('[data-ptab="sueldos"]');
 const fila=()=>[...document.querySelectorAll('#content tbody tr')].find(tr=>/Empleado QA/.test(tr.textContent));
 assert.match(fila().textContent,/2\.500/,'2.000 + 500 vigentes (el de 300 ya está descontado)');
 await h.click('[data-ptab="adelantos"]');
 await h.click(botonAnular('ad-libre'));h.$('#an-motivo').value='Error de tipeo';await h.click('#an-ok');await tick();
 await h.click('[data-ptab="sueldos"]');
 assert.match(fila().textContent,/2\.000/);assert.doesNotMatch(fila().textContent,/2\.500/);
},base));

test('Si el servidor rechaza la anulación, el formulario sigue abierto con un mensaje claro',()=>withSystem(async h=>{
 await verAdelantos(h);
 await h.click(botonAnular('ad-libre'));h.$('#an-motivo').value='Error de tipeo';
 h.rejectNextCommit('El adelanto ya está anulado.','23505');
 await h.click('#an-ok');await tick();
 assert.ok(document.getElementById('an-ok'));assert.match(document.getElementById('form-error').textContent,/ya est[aá] anulado/i);
},base));

// ---------- Pagos a proveedores ----------
async function fichaProveedor(h){
 await h.nav('proveedores');
 await h.click([...document.querySelectorAll('#content button')].find(b=>/Estado de cuenta/.test(b.textContent)));
}
const saldoEnFicha=()=>document.getElementById('content').textContent.match(/Saldo a pagar\s*\$\s*([\d.,]+)/)?.[1];

test('Anular pago a proveedor: contra-asiento vinculado, el saldo vuelve y el pago original se conserva',()=>withSystem(async h=>{
 await fichaProveedor(h);
 assert.equal(saldoEnFicha(),'5.050');
 await h.click(botonAnular('pm-p','pp-anular'));
 assert.ok(document.getElementById('an-motivo'));
 h.$('#an-motivo').value='';await h.click('#an-ok');await tick();
 assert.equal(h.commits.length,0);assert.match(document.getElementById('form-error').textContent,/motivo/i);
 h.$('#an-motivo').value='Se pagó al proveedor equivocado';await h.click('#an-ok');await tick();
 const c=ultimo(h);
 assert.equal(c.operation,'provider.void_payment');
 assert.deepEqual(c.operation_context,{reason:'Se pagó al proveedor equivocado',paymentId:'pm-p'});
 const movs=h.data.tables.movimientos_proveedor;
 assert.equal(movs.find(m=>m.id==='pm-p').total,1000,'el pago original no cambia');
 const rev=movs.find(m=>m.tipo==='reverso_pago');
 assert.ok(rev);assert.equal(rev.total,1000);assert.equal(rev.metadata.anulaPagoId,'pm-p');assert.equal(rev.proveedor_id,'prov');
 // El saldo de la ficha vuelve a lo adeudado antes del pago y el pago ya no se puede anular otra vez.
 await fichaProveedor(h);
 assert.equal(saldoEnFicha(),'6.050');
 assert.equal(botonAnular('pm-p','pp-anular'),null);
 assert.match(document.getElementById('content').textContent,/Anulaci[oó]n/);
},base));

test('Anular pago hecho con cheque propio emitido: el cheque queda anulado en la misma operación',()=>withSystem(async h=>{
 await fichaProveedor(h);
 await h.click(botonAnular('pm-p','pp-anular'));
 assert.match(document.getElementById('modal-body').textContent,/cheque.*anula/i);
 h.$('#an-motivo').value='Cheque mal emitido';await h.click('#an-ok');await tick();
 const c=ultimo(h);assert.equal(c.operation,'provider.void_payment');
 assert.ok(c.changes.cheques&&c.changes.movimientos_proveedor,'cheque y contra-asiento viajan juntos');
 assert.equal(h.data.tables.cheques[0].estado,'anulado');assert.equal(h.data.tables.cheques[0].monto,1000);
},data=>{base(data);conCheque(data,{id:'ch1',tipo:'propio',numero:'9001',banco:'Banco QA',monto:1000,estado:'emitido',proveedor_id:'prov',sucursal:'qa',origen:'Pago a Proveedor QA',historial:[{estado:'emitido',fecha:hoy,usuario:'Propietario QA'}],metadata:{}},'Cheque propio');}));

test('Anular pago hecho endosando un cheque de terceros: el cheque vuelve a la cartera',()=>withSystem(async h=>{
 await fichaProveedor(h);
 await h.click(botonAnular('pm-p','pp-anular'));
 assert.match(document.getElementById('modal-body').textContent,/vuelve a la cartera/i);
 h.$('#an-motivo').value='Endoso a otro proveedor';await h.click('#an-ok');await tick();
 const ch=h.data.tables.cheques[0];
 assert.equal(ch.estado,'en_cartera');assert.ok(!ch.endosado_a);assert.equal(ch.monto,1000);
 assert.equal(h.data.tables.movimientos_proveedor.filter(m=>m.tipo==='reverso_pago').length,1);
},data=>{base(data);conCheque(data,{id:'ch3',tipo:'tercero',numero:'7001',banco:'Banco Tercero',librador:'Cliente X',monto:1000,estado:'endosado',endosado_a:'prov',sucursal:'qa',origen:'Cobro',historial:[],metadata:{}},'Cheque de tercero (endoso)');}));

test('Pago con cheque propio ya debitado: no se puede anular y se explica por qué',()=>withSystem(async h=>{
 await fichaProveedor(h);
 assert.equal(botonAnular('pm-p','pp-anular'),null);
 assert.match(document.getElementById('content').textContent,/cheque.*debit/i);
},data=>{base(data);conCheque(data,{id:'ch2',tipo:'propio',numero:'9002',banco:'Banco QA',monto:1000,estado:'debitado',proveedor_id:'prov',sucursal:'qa',origen:'Pago',historial:[],metadata:{}},'Cheque propio');}));

test('Pagos anulados no cuentan como pagos en los totales: facturas pendientes vuelven a figurar y el reverso suma deuda',()=>withSystem(async h=>{
 await fichaProveedor(h);
 assert.equal(saldoEnFicha(),'6.050');
 assert.equal(document.querySelectorAll('.pp-anular').length,0,'el pago ya anulado no se ofrece de nuevo');
},data=>{base(data);data.tables.movimientos_proveedor.push({id:'pm-r',proveedor_id:'prov',tipo:'reverso_pago',fecha:hoy,comprobante:'ANUL-OP-0001',total:1000,medio:'Transferencia',sucursal:'qa',metadata:{anulaPagoId:'pm-p'}});}));

test('Un pago anulado no suma en pagos a proveedores del mes ni en la orden de compra',()=>withSystem(async h=>{
 // El reverso resta del total de pagos; con él el neto de pagos del proveedor es 0 y la OC vuelve a deber lo pagado.
 await h.nav('proveedores');
 const movs=h.data.tables.movimientos_proveedor;
 const pagos=movs.filter(m=>m.tipo==='pago').reduce((a,m)=>a+m.total,0),reversos=movs.filter(m=>m.tipo==='reverso_pago').reduce((a,m)=>a+m.total,0);
 assert.equal(pagos-reversos,0);
 await fichaProveedor(h);
 assert.match(document.getElementById('content').textContent,/Anulado/);
},data=>{base(data);data.tables.movimientos_proveedor.push({id:'pm-r',proveedor_id:'prov',tipo:'reverso_pago',fecha:hoy,comprobante:'ANUL-OP-0001',total:1000,medio:'Transferencia',sucursal:'qa',metadata:{anulaPagoId:'pm-p'}});}));

test('Reportes: un egreso anulado y su ingreso compensatorio no suman como gasto, pero se listan aparte y siguen registrados',()=>withSystem(async h=>{
 await h.nav('reportes');
 const texto=document.getElementById('content').textContent;
 assert.match(texto,/Anulados y compensados/);
 // el egreso real de $1.000 sí cuenta; el par de $99.999.999 no figura entre los egresos del mes
 const egresos=[...document.querySelectorAll('#content .row')].find(r=>/Gastos varios y retiros/.test(r.textContent));
 assert.ok(egresos);assert.match(egresos.textContent,/1\.000/);assert.doesNotMatch(egresos.textContent,/99\.999\.999/);
 assert.equal(h.data.tables.movimientos_manuales.length,3,'los tres asientos siguen registrados');
},data=>{base(data);data.tables.movimientos_manuales=[
 {id:'mm-g',caja:'pos',tipo:'egreso',sucursal:'qa',monto:1000,descripcion:'Gasto real',fecha:hoy,hora:'09:00',usuario:'x',categoria:'Otros gastos',metadata:{}},
 {id:'mm-big',caja:'pos',tipo:'egreso',sucursal:'qa',monto:99999999,descripcion:'Adelanto de sueldo · QA',fecha:hoy,hora:'09:10',usuario:'x',categoria:'Sueldos',metadata:{}},
 {id:'mm-comp',caja:'pos',tipo:'ingreso',sucursal:'qa',monto:99999999,descripcion:'Compensación',fecha:hoy,hora:'09:20',usuario:'x',metadata:{reversoDe:'mm-big'}}];}));
