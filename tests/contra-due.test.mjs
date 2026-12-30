import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';
const {dayKey,addDays,contraWindow,scheduleContra,contraDebt}=createTsLoader()(root+'/packages/shared/src/contra-due.ts');
const noAccount={limiteCredito:0};
const sale=()=>({entrega:{contrarrembolso:true},estado:'pendiente_pago',fecha:'15/10/2026',fechaDespacho:'15/10/2026'});
test('contrarreembolso vence al terminar el día elegido y admite hasta dos días corridos',()=>{
 const p=sale();p.cobroDomicilio=scheduleContra(p,noAccount,null,'2026-10-17','2026-10-15');
 assert.equal(contraWindow(p,noAccount,null,'2026-10-17').expired,false);assert.equal(contraWindow(p,noAccount,null,'2026-10-18').expired,true);
 assert.throws(()=>scheduleContra(sale(),noAccount,null,'2026-10-18','2026-10-15'),/máximo de 2 días/);
 assert.equal(addDays('30/10/2026',2),'2026-11-01');assert.equal(dayKey('31/02/2026'),'');
});
test('un cobro parcial o tardío conserva el vencimiento original',()=>{
 const p=sale();p.cobroDomicilio=scheduleContra(p,noAccount,null,'2026-10-16','2026-10-15');p.fechaCobro='20/10/2026';
 assert.equal(scheduleContra(p,noAccount,null,undefined,'2026-10-20').fechaVencimiento,'2026-10-16');
 assert.throws(()=>scheduleContra(p,noAccount,null,'2026-10-17','2026-10-20'),/fecha original/);
});
test('la regla no afecta cuenta corriente, retiro ni pagos parciales comunes',()=>{
 assert.equal(contraWindow(sale(),{limiteCredito:100000},null,'2026-10-20'),null);
 const p=sale();p.entrega.contrarrembolso=false;assert.equal(contraWindow(p,noAccount,null,'2026-10-20'),null);
});
test('deuda histórica distingue pagos a término y pagos tardíos, incluso tras saldar',()=>{
 const p=sale();p.cobroDomicilio=scheduleContra(p,noAccount,null,'2026-10-17','2026-10-15');
 const payments=[{medio:'Efectivo',monto:40000,fecha:'15/10/2026'},{medio:'Efectivo',monto:20000,fecha:'16/10/2026'},{medio:'Efectivo',monto:40000,fecha:'18/10/2026'}];
 p.estado='pagado';const debt=contraDebt(p,noAccount,null,100000,payments,0,'2026-10-18');assert.equal(debt.atDue,40000);assert.equal(debt.latePaid,40000);assert.equal(debt.status,'Saldada fuera de plazo');
 assert.equal(contraDebt(p,noAccount,null,100000,[{medio:'Efectivo',monto:100000,fecha:'17/10/2026'}],0,'2026-10-18'),null);
});
function seed(data){
 data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];data.tables.clientes=[{id:'cliente',nombre:'Cliente QA deuda',limite_credito:0,telefono:'123456'}];
 data.tables.productos=[{codigo:'QA',nombre:'Material QA',categoria:'Materiales',unidad:'Unidad',costo:100000,estado:'activo',por_encargo:false}];
 data.tables.stock_sucursal=[{id:'["QA","qa"]',producto_codigo:'QA',sucursal:'qa',cantidad:20}];
 data.tables.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0,fecha_apertura:'2026-10-15'}];
 data.tables.ventas=[{numero:1,cliente_id:'cliente',vendedor:'Propietario QA',sucursal:'qa',subtotal:100000,total:100000,descuento:0,estado:'esperando_cobro',modalidad:'reparto',condicion:'contado',fecha:'2026-10-15',hora:'10:00',entrega:{tipo:'envio',direccion:'Dirección QA',zonaId:'zona',costoEnvio:0}}];
 data.tables.venta_items=[{id:'[1,0]',venta_numero:1,codigo:'QA',nombre:'Material QA',cantidad:1,precio:100000,costo:100000,orden:0}];
}
async function withClock(run,configure=seed){
 const RealDate=globalThis.Date;let day='2026-10-15';
 globalThis.Date=class extends RealDate{constructor(...args){if(args.length)super(...args);else super(day+'T12:00:00');}};
 try{await withSystem(h=>run({...h,advance:value=>{day=value;}}),configure);}finally{globalThis.Date=RealDate;}
}
async function openSale(h){await h.nav('caja');await h.change('#caja-filtro','todos');await h.click('.caja-ver[data-numero="1"]');}
async function partial(h,value){h.enter(h.$('.ep-monto'),String(value));h.$('#cobro-parcial').checked=true;await h.$('#cobro-parcial').onchange();await h.click('#cobro-confirmar');}
async function debts(h){await h.nav('reportes');await h.click('[data-rtab2="deudas"]');}
test('despacho fija plazo, bloquea más de dos días y mueve el vencido a reporte sin escrituras al pasar el día',()=>withClock(async h=>{
 await openSale(h);assert.equal(h.$('#cobro-fecha-limite').value,'2026-10-15');h.$('#cobro-fecha-limite').value='2026-10-18';await h.click('#cobro-contra');assert.equal(h.commits.length,0);assert.match(document.body.textContent,/máximo de 2 días/);
 h.$('#cobro-fecha-limite').value='2026-10-17';await h.click('#cobro-contra');assert.equal(h.data.tables.ventas[0].metadata.cobroDomicilio.fechaVencimiento,'2026-10-17');assert.equal(h.data.tables.movimientos_caja.length,0);const count=h.commits.length;
 h.advance('2026-10-17');await h.nav('caja');await h.change('#caja-filtro','pendiente_pago');assert.ok(document.querySelector('.caja-ver[data-numero="1"]'));
 h.advance('2026-10-18');await h.nav('caja');await h.change('#caja-filtro','todos');assert.equal(document.querySelector('.caja-ver[data-numero="1"]'),null);
 await h.nav('cajadiaria');assert.doesNotMatch(h.$('#content').textContent,/Pagos pendientes/);
 await debts(h);assert.match(h.$('#content').textContent,/Cliente QA deuda/);assert.match(h.$('#content').textContent,/100\.000/);assert.match(h.$('#content').textContent,/17\/10\/2026/);assert.equal(h.commits.length,count);assert.equal(h.data.tables.cuenta_corriente_movimientos.length,0);
 let csv;const original=URL.createObjectURL;URL.createObjectURL=blob=>{csv=blob;return 'blob:qa-debt';};const prevent=e=>{if(e.target.closest('a[download]'))e.preventDefault();};document.addEventListener('click',prevent);try{await h.click('#rep-csv');const exported=await csv.text();assert.match(exported,/Todas las deudas vencidas al 18\/10\/2026/);assert.match(exported,/Cliente QA deuda/);assert.match(exported,/100\.000/);}finally{URL.createObjectURL=original;document.removeEventListener('click',prevent);}
 await h.reload();await h.nav('caja');await h.change('#caja-filtro','todos');assert.equal(document.querySelector('.caja-ver[data-numero="1"]'),null);
}));
test('rendiciones parciales no renuevan plazo; cobros tardíos mantienen historia y no duplican stock ni entregas',()=>withClock(async h=>{
 await openSale(h);h.$('#cobro-fecha-limite').value='2026-10-17';await h.click('#cobro-contra');await openSale(h);await partial(h,40000);
 h.advance('2026-10-16');await openSale(h);await partial(h,20000);assert.equal(h.data.tables.ventas[0].metadata.cobroDomicilio.fechaVencimiento,'2026-10-17');
 h.advance('2026-10-18');await debts(h);await h.click('.deuda-cobrar');assert.equal(h.$('#cobro-fecha-limite').disabled,true);assert.equal(h.$('.ep-monto').value,'40000');await partial(h,20000);
 await debts(h);assert.match(h.$('#content').textContent,/40\.000/);assert.match(h.$('#content').textContent,/20\.000/);assert.equal(h.data.tables.entregas[0].metadata.aCobrar,20000);
 await h.nav('caja');await h.change('#caja-filtro','todos');assert.equal(document.querySelector('.caja-ver[data-numero="1"]'),null);
 h.advance('2026-10-19');await debts(h);await h.click('.deuda-cobrar');await h.click('#cobro-confirmar');assert.equal(h.data.tables.ventas[0].estado,'pagado');
 assert.deepEqual(h.data.tables.movimientos_caja.map(m=>[m.monto,m.fecha]),[[40000,'2026-10-15'],[20000,'2026-10-16'],[20000,'2026-10-18'],[20000,'2026-10-19']]);
 assert.equal(h.data.tables.cuenta_corriente_movimientos.length,0);assert.equal(h.data.tables.movimientos_stock.length,1);assert.equal(h.data.tables.stock_sucursal[0].cantidad,19);assert.equal(h.data.tables.entregas.length,1);assert.equal(h.data.tables.entregas[0].metadata.aCobrar,0);
 await debts(h);assert.match(h.$('#content').textContent,/Saldada fuera de plazo/);assert.equal(document.querySelector('.deuda-cobrar'),null);
}));
test('los contrarreembolsos anteriores sin plazo usan su despacho y no reaparecen en caja',()=>withClock(async h=>{
 h.advance('2026-10-20');await h.nav('caja');await h.change('#caja-filtro','todos');assert.equal(document.querySelector('.caja-ver[data-numero="1"]'),null);await debts(h);assert.match(h.$('#content').textContent,/operaciones anteriores/);assert.equal(h.commits.length,0);
},data=>{seed(data);data.tables.ventas[0].estado='pendiente_pago';data.tables.ventas[0].entrega.contrarrembolso=true;data.tables.ventas[0].metadata={fechaDespacho:'15/10/2026'};}));

test('pedidos por encargo fija la fecha al repartir y cobra el saldo vencido desde el reporte',()=>withClock(async h=>{
 await h.nav('pedidos');await h.click('.pv-abrir[data-n="7"]');await h.click('#pv-reparto-contra');assert.equal(h.$('#pv-contra-fecha').value,'2026-10-15');h.$('#pv-contra-fecha').value='2026-10-16';await h.click('#pv-contra-confirmar');
 assert.equal(h.data.tables.pedidos_venta[0].metadata.cobroDomicilio.fechaVencimiento,'2026-10-16');const count=h.data.tables.entregas.length;
 await h.nav('caja');await h.click('[data-cajatab="pedidos"]');await h.click('.caja-pv-cobrar[data-n="7"]');h.enter(h.$('.ep-monto'),'40000');await h.click('#pg-ok');assert.equal(h.data.tables.entregas[0].metadata.aCobrar,60000);
 h.advance('2026-10-17');await h.nav('caja');await h.click('[data-cajatab="pedidos"]');assert.equal(document.querySelector('.caja-pv-cobrar[data-n="7"]'),null);await debts(h);assert.match(h.$('#content').textContent,/PV-7/);await h.click('.deuda-cobrar');assert.equal(h.$('#pg-fecha-limite').disabled,true);assert.equal(h.$('.ep-monto').value,'60000');await h.click('#pg-ok');
 assert.equal(h.data.tables.entregas.length,count);assert.equal(h.data.tables.entregas[0].metadata.aCobrar,0);assert.equal(h.data.tables.entregas[0].metadata.cobrado,true);assert.equal(h.data.tables.cuenta_corriente_movimientos.length,0);assert.deepEqual(h.data.tables.movimientos_caja.map(m=>[m.monto,m.fecha]),[[40000,'2026-10-15'],[60000,'2026-10-17']]);await debts(h);assert.match(h.$('#content').textContent,/Saldada fuera de plazo/);
},data=>{seed(data);data.tables.cajas.push({id:'["pedidos","qa"]',canal:'pedidos',sucursal:'qa',abierta:true,monto_inicial:0,fecha_apertura:'2026-10-15'});data.tables.pedidos_venta=[{numero:7,cliente_id:'cliente',vendedor:'Propietario QA',sucursal:'qa',sucursal_entrega:'qa',etapa:'recibido',total:100000,subtotal:100000,descuento:0,fecha:'2026-10-15',entrega:{tipo:'envio',direccion:'Dirección QA',zonaId:'zona'},flete:{modo:'sin'},historial:[]}];data.tables.pedido_venta_items=[{id:'[7,0]',pedido_numero:7,codigo:'QA',nombre:'Material QA',cantidad:1,precio:100000,costo:100000,orden:0}];}));
test('cuenta corriente habilitada no se archiva como deuda de contrarreembolso',()=>withClock(async h=>{
 h.advance('2026-10-20');await h.nav('caja');await h.change('#caja-filtro','todos');assert.ok(document.querySelector('.caja-ver[data-numero="1"]'));await debts(h);assert.doesNotMatch(h.$('#content').textContent,/Cliente QA deuda/);
},data=>{seed(data);data.tables.clientes[0].limite_credito=200000;data.tables.ventas[0].estado='pendiente_pago';data.tables.ventas[0].entrega.contrarrembolso=true;data.tables.ventas[0].metadata={fechaDespacho:'15/10/2026'};}));
