import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// R35 · escenarios sintéticos con totales CONOCIDOS para reportes que el inventario no ejercitaba: se verifican importes y contenido, no solo el orden.
const f = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
const money = s => Number(String(s).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.'));
function seed(d) {
  const t = d.tables; d.profiles[0].rol_id = 'dueno';
  t.categorias = [{nombre: 'Materiales'}]; t.sucursales = [{id: 'qa', nombre: 'Sucursal QA', activa: true}];
  t.clientes = [{id: 'c1', nombre: 'Cliente Uno', limite_credito: 100000}, {id: 'c2', nombre: 'Cliente Dos', limite_credito: 1000}];
  t.productos = [{codigo: 'OK', nombre: 'Artículo QA', categoria: 'Materiales', unidad: 'Unidad', costo: 1000, estado: 'activo', por_encargo: false, stock_minimo: 10}];
  t.stock_sucursal = [{id: JSON.stringify(['OK', 'qa']), producto_codigo: 'OK', sucursal: 'qa', cantidad: 5}];
  t.listas_precios = [{id: 'pos', nombre: 'Mostrador', margen_pct: 20, overrides: {}}, {id: 'pedidos', nombre: 'Pedidos', margen_pct: 50, overrides: {}}];
  t.configuracion_empresa[0].tarjetas = [{id: 'p1', tarjeta: 'Visa', tipo: 'Crédito', cuotas: 3, recargoPct: 15}];
  const mov = (id, medio, monto, extra) => ({id, tipo: 'venta', canal: 'pos', sucursal: 'qa', medio_pago: medio, monto, fecha: f(0), hora: '10:00', usuario: 'Cajera', acreditacion: 'acreditada', pedido_numero: null, pedido_venta_numero: null, metadata: {}, ...extra});
  t.movimientos_caja = [mov('t1', 'Tarjeta', 2000, {recargo: 300, cupon: 'A1', plan_id: 'p1', hora: '10:00', pedido_numero: 1}), mov('t2', 'Tarjeta', 1000, {recargo: 100, cupon: 'A2', plan_id: 'p1', hora: '11:00', pedido_numero: 2}),
    mov('a1', 'Transferencia', 700, {acreditacion: 'pendiente', hora: '12:00'}), mov('a2', 'Transferencia', 300, {acreditacion: 'rechazada', hora: '13:00'}), mov('a3', 'Transferencia', 999, {hora: '14:00'})];
  const pr = (numero, estado) => ({numero, cliente_id: 'c1', sucursal: 'qa', fecha: f(0), fecha_vencimiento: f(-10), estado, pedido_numero: null});
  t.presupuestos = [pr('P-1', 'vigente'), pr('P-2', 'convertido'), pr('P-3', 'rechazado'), pr('P-4', 'rechazado')];
  t.presupuesto_items = ['P-1', 'P-2', 'P-3', 'P-4'].map((p, i) => ({id: 'pi' + i, presupuesto_id: p, orden: 0, codigo: 'OK', nombre: 'Artículo QA', cantidad: 2, precio: 1000}));
  t.cuenta_corriente_movimientos = [
    {id: 'm1', cliente_id: 'c1', orden: 0, numero: 1, fecha: f(0), tipo: 'venta', monto: 5000, comprobante: '#1', observacion: '', usuario: 'Cajera', concepto: 'Venta'},
    {id: 'm2', cliente_id: 'c1', orden: 1, numero: 2, fecha: f(0), tipo: 'pago', monto: 2000, comprobante: 'R1', observacion: '', usuario: 'Cajera', concepto: 'Cobro'},
    {id: 'm3', cliente_id: 'c2', orden: 0, numero: 1, fecha: f(0), tipo: 'venta', monto: 4000, comprobante: '#2', observacion: '', usuario: 'Cajera', concepto: 'Venta'}];
  const en = (id, estado) => ({id, pedido_numero: null, cliente_id: 'c1', sucursal: 'qa', zona_id: null, direccion: 'Calle 1', localidad: '', telefono: '', fecha_prevista: f(0), observaciones: '', estado, historial: [], pedido_venta_numero: null, acopio_id: null, metadata: {}});
  t.entregas = [en('e1', 'pendiente'), en('e2', 'en_reparto'), en('e3', 'entregado')];
}
async function leer(h, id) {
  await h.nav('reportes'); await h.click('[data-rtab2="catalogo"]');
  document.querySelectorAll('details.rep-grupo').forEach(d => d.open = true);
  await h.click('.nav-rep[data-rep="' + id + '"]');
  const tabla = document.querySelector('#content .card:last-child table, #content table');
  const heads = tabla ? [...tabla.querySelectorAll('thead th')].map(x => x.textContent.trim()) : [];
  const rows = tabla ? [...tabla.querySelectorAll('tbody tr')].map(r => [...r.cells].map(c => c.textContent.trim())) : [];
  const foot = tabla ? [...tabla.querySelectorAll('tfoot tr')].map(r => [...r.cells].map(c => c.textContent.trim()))[0] : null;
  return {heads, rows, foot, texto: document.querySelector('#content').textContent};
}

test('R35 importes · Ventas con tarjeta: cupón, plan, base, recargo y cobrado suman lo cargado', () => withSystem(async h => {
  const r = await leer(h, 'v_tarjeta');
  assert.equal(r.rows.length, 2);
  const c = n => r.heads.indexOf(n);
  assert.deepEqual(r.rows.map(x => x[c('Cupón')]), ['A1', 'A2']);
  assert.deepEqual(r.rows.map(x => money(x[c('Importe (sin interés)')])), [2000, 1000]);
  assert.deepEqual(r.rows.map(x => money(x[c('Recargo')])), [300, 100]);
  assert.deepEqual(r.rows.map(x => money(x[c('Cobrado al cliente')])), [2300, 1100]);
  assert.match(r.rows[0][c('Plan')], /Visa/);
  assert.equal(money(r.foot[c('Cobrado al cliente')]), 3400);
}, seed));

test('R35 importes · Presupuestos pendientes, aceptados y rechazados filtran por estado y muestran el total', () => withSystem(async h => {
  for (const [id, n, num] of [['p_pend', 1, 'P-1'], ['p_acep', 1, 'P-2'], ['p_rech', 2, 'P-3']]) {
    const r = await leer(h, id);
    assert.equal(r.rows.length, n, id);
    assert.equal(r.rows[0][0], num, id);
    assert.equal(money(r.rows[0][r.heads.indexOf('Total')]), 2000, id + ' total = 2 × 1.000');
  }
}, seed));

test('R35 importes · Stock crítico: disponible 5 contra mínimo 10', () => withSystem(async h => {
  const r = await leer(h, 'a_critico');
  assert.equal(r.rows.length, 1);
  assert.deepEqual([r.rows[0][0], Number(r.rows[0][2]), Number(r.rows[0][3])], ['Artículo QA', 5, 10]);
}, seed));

test('R35 importes · Ventas a cuenta corriente y Deudores: saldos y estado Excedido/Con deuda', () => withSystem(async h => {
  let r = await leer(h, 'cc_ventas');
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows.map(x => money(x[3])).sort((a, b) => a - b), [4000, 5000], 'solo las ventas, no el pago');
  r = await leer(h, 'cc_deudores');
  const porCliente = Object.fromEntries(r.rows.map(x => [x[0], x]));
  assert.equal(money(porCliente['Cliente Uno'][2]), 3000, '5.000 − 2.000');
  assert.equal(porCliente['Cliente Uno'][3], 'Con deuda');
  assert.equal(money(porCliente['Cliente Dos'][2]), 4000);
  assert.equal(porCliente['Cliente Dos'][3], 'Excedido');
  assert.equal(money(r.foot[2]), 7000);
}, seed));

test('R35 importes · Transferencias sin acreditar: solo pendientes y rechazadas (no las acreditadas)', () => withSystem(async h => {
  const r = await leer(h, 'k_pend_acred');
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows.map(x => x[3]).sort(), ['No impactó', 'Pendiente de acreditar']);
  assert.equal(money(r.foot[5]), 1000, '700 + 300; los 999 acreditados no cuentan');
}, seed));

test('R35 importes · Remitos sin entregar: excluye los entregados', () => withSystem(async h => {
  const r = await leer(h, 'r_sin_entregar');
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rows.map(x => x[3]).sort(), ['En reparto', 'Pendiente']);
}, seed));

test('R35 importes · Pagos pendientes (domicilio): lista el saldo a cobrar y su total', () => withSystem(async h => {
  const r = await leer(h, 'k_pend_dom');
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0][r.heads.indexOf('Comprobante')], '#1');
  assert.equal(money(r.rows[0][r.heads.indexOf('A cobrar')]), 3000);
  assert.equal(money(r.foot[r.heads.indexOf('A cobrar')]), 3000);
}, d => {
  seed(d); const t = d.tables;
  t.ventas = [{numero: 1, cliente_id: 'c1', vendedor: 'Vend', sucursal: 'qa', subtotal: 3000, descuento: 0, total: 3000, descuento_pct: 0, estado: 'pendiente_pago', condicion: 'contado', modalidad: 'reparto', fecha: f(0), hora: '09:00', entrega: {tipo: 'reparto', contrarrembolso: true}, metadata: {fechaDespacho: f(0)}}];
  t.venta_items = [{id: 'i1', venta_numero: 1, codigo: 'OK', nombre: 'Artículo QA', cantidad: 3, precio: 1000, costo: 1000, orden: 0, metadata: {}}];
}));

// ---- Segunda tanda: reportes centrales con los datos ampliados compartidos (3 documentos en 2 fechas, importes conocidos) ----
import {seed as seedAmp} from './helpers/r35-seed.mjs';
const sum = (rows, i) => rows.reduce((a, r) => a + money(r[i]), 0);
test('R35 importes · Ventas entre fechas y Resumen entre fechas: 3 ventas de $1.200 = $3.600', () => withSystem(async h => {
  let r = await leer(h, 'v_fechas');
  assert.equal(r.rows.length, 3);
  assert.deepEqual(r.rows.map(x => money(x[r.heads.indexOf('Venta')])), [1200, 1200, 1200]);
  r = await leer(h, 'v_resumen_fechas');
  assert.equal(r.rows.length, 2, 'dos fechas');
  const ops = r.rows.map(x => [Number(x[1]), money(x[2])]).sort((a, b) => b[0] - a[0]);
  assert.deepEqual(ops, [[2, 2400], [1, 1200]]);
  assert.equal(money(r.foot[2]), 3600);
}, seedAmp));
test('R35 importes · Compras entre fechas e IVA Compras: 3 compras de 2 × $900; facturas neto 1.800 + IVA 378', () => withSystem(async h => {
  let r = await leer(h, 'c_fechas');
  assert.equal(r.rows.length, 3);
  assert.deepEqual(r.rows.map(x => money(x[r.heads.indexOf('Total')])), [1800, 1800, 1800]);
  r = await leer(h, 'c_iva');
  assert.equal(r.rows.length, 3);
  const c = n => r.heads.indexOf(n);
  assert.equal(sum(r.rows, c('Neto')), 5400); assert.equal(sum(r.rows, c('IVA 21%')), 1134); assert.equal(sum(r.rows, c('IVA 10,5%')), 0); assert.equal(sum(r.rows, c('Total')), 6534);
  assert.ok(r.rows.every(x => money(x[c('Neto')]) + money(x[c('IVA 10,5%')]) + money(x[c('IVA 21%')]) === money(x[c('Total')])), 'neto + IVA = total en cada factura');
}, seedAmp));
test('R35 importes · Devoluciones por NC, Gastos e Ingresos varios y Cierres: cantidades e importes cargados', () => withSystem(async h => {
  let r = await leer(h, 'd_nc'); assert.equal(r.rows.length, 3); assert.equal(sum(r.rows, r.heads.indexOf('Total')), 3600);
  r = await leer(h, 'k_gastos'); assert.equal(r.rows.length, 3); assert.equal(sum(r.rows, r.heads.indexOf('Monto')), 900);
  r = await leer(h, 'k_ingresos'); assert.equal(r.rows.length, 3); assert.equal(sum(r.rows, r.heads.indexOf('Monto')), 600);
  r = await leer(h, 'k_cierres'); assert.equal(r.rows.length, 3);
}, seedAmp));
