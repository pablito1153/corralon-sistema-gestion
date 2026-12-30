// Backend SIMULADO y local para probar el sistema en un navegador real sin tocar producción.
// Escucha solo en 127.0.0.1. Guarda todo en memoria: al reiniciar vuelve al escenario inicial.
// Responde lo que usa el sistema: auth (signIn/refresh/user/logout) y las RPC get_business_identity,
// load_business_data, commit_business_operation / commit_business_changes / commit_product_code_change.
// Las reglas de servidor que reproduce (topes, sobrepago, anulaciones) son una SIMULACIÓN para ejercitar la
// interfaz; la prueba de las reglas reales es supabase/tests/*.sql contra PostgreSQL (scripts/test-security-sql.mjs).
import {purchaseCosts} from '../tests/helpers/purchase-costs.mjs';
import {profitSharing} from '../tests/helpers/profit-sharing.mjs';
import http from 'node:http';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.MOCK_SUPABASE_PORT || 54321);
const LATENCY_MS = Number(process.env.MOCK_LATENCY_MS || 0);
const RETURN_SNAPSHOT = process.env.MOCK_RETURN_SNAPSHOT !== '0';
// MOCK_LEGACY=1 emula el servidor ANTERIOR: sin sync_changes y con snapshot completo en cada guardado (línea base "antes").
const LEGACY = process.env.MOCK_LEGACY === '1';
export const LOGIN_PASSWORD = 'qa-local-only';

const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const hoy = iso(new Date());

export function buildScenario() {
  const data = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/empty-business.json'), 'utf8'));
  const t = data.tables;
  const owner = data.profiles[0];
  owner.nombre = 'Dueño (simulado)'; owner.email = 'dueno@aislado.invalid';
  data.profiles.push(
    {id: '22222222-2222-4222-8222-222222222222', nombre: 'Admin general (simulado)', email: 'admin@aislado.invalid', rol_id: 'admin_general', activo: true, todas_sucursales: true, comision_pos: 0, comision_pedidos: 0, sucursales: []},
    {id: '33333333-3333-4333-8333-333333333333', nombre: 'Cajera (simulada)', email: 'cajera@aislado.invalid', rol_id: 'administrativo', activo: true, todas_sucursales: true, comision_pos: 0, comision_pedidos: 0, sucursales: []});
  const SES = '["pos","qa"]';
  t.sucursales = [{id: 'qa', nombre: 'Sucursal aislada', activa: true}];
  t.empleados = [{id: 'emp', nombre: 'Empleado simulado', puesto: 'Operario', sucursal: 'qa', activo: true}];
  t.proveedores = [{id: 'prov', nombre: 'Proveedor simulado', rubros: [], modalidades: ['Transferencia', 'Efectivo'], plazo_dias: 30}];
  t.movimientos_proveedor = [
    {id: 'pm-f', proveedor_id: 'prov', tipo: 'factura', fecha: hoy, neto: 50000, iva: 10500, total: 60500, vencimiento: hoy, sucursal: 'qa', detalle: 'Factura simulada'},
    {id: 'pm-p1', proveedor_id: 'prov', tipo: 'pago', fecha: hoy, comprobante: 'OP-0001', total: 10000, medio: 'Transferencia', sucursal: 'qa', detalle: 'Pago simulado'},
    {id: 'pm-p2', proveedor_id: 'prov', tipo: 'pago', fecha: hoy, comprobante: 'OP-0002', total: 5000, medio: 'Cheque propio', cheque_id: 'ch-propio', sucursal: 'qa', detalle: 'Pago con cheque'},
    {id: 'pm-p3', proveedor_id: 'prov', tipo: 'pago', fecha: hoy, comprobante: 'OP-0003', total: 7000, medio: 'Cheque de tercero (endoso)', cheque_id: 'ch-tercero', sucursal: 'qa', detalle: 'Endoso'}];
  t.cheques = [
    {id: 'ch-propio', tipo: 'propio', numero: '9001', banco: 'Banco simulado', monto: 5000, estado: 'emitido', proveedor_id: 'prov', sucursal: 'qa', origen: 'Pago a Proveedor simulado', fecha_emision: hoy, fecha_cobro: hoy, historial: [{estado: 'emitido', fecha: hoy, usuario: 'Dueño (simulado)'}], metadata: {}},
    {id: 'ch-tercero', tipo: 'tercero', numero: '7001', banco: 'Banco tercero', librador: 'Cliente simulado', monto: 7000, estado: 'endosado', endosado_a: 'prov', sucursal: 'qa', origen: 'Cobro', fecha_cobro: hoy, historial: [], metadata: {}}];
  t.cajas = [{id: SES, canal: 'pos', sucursal: 'qa', abierta: true, monto_inicial: 100000, usuario: 'Cajera (simulada)', turno: 'mañana', fecha_apertura: hoy, hora_apertura: '08:00', metadata: {sesionId: 'ses-aislada'}}];
  t.caja_movimientos = [
    {id: 'cm-ap', caja_id: SES, tipo: 'apertura', descripcion: 'Apertura', monto: 100000, hora: '08:00', medio_pago: 'Efectivo', usuario: 'Cajera (simulada)', orden: 0, metadata: {}},
    {id: 'cm-ad', caja_id: SES, tipo: 'egreso', descripcion: 'Adelanto de sueldo · Empleado simulado', monto: 20000, hora: '09:00', medio_pago: 'Efectivo', usuario: 'Cajera (simulada)', orden: 1, metadata: {manualId: 'mm-ad'}}];
  t.movimientos_manuales = [{id: 'mm-ad', caja: 'pos', tipo: 'egreso', sucursal: 'qa', monto: 20000, descripcion: 'Adelanto de sueldo · Empleado simulado', fecha: hoy, hora: '09:00', usuario: 'Cajera (simulada)', categoria: 'Sueldos', metadata: {}}];
  t.adelantos_sueldo = [
    {id: 'ad-caja', empleado_id: 'emp', fecha: hoy, monto: 20000, observacion: 'con caja', usuario: 'Cajera (simulada)', metadata: {manualId: 'mm-ad'}},
    {id: 'ad-libre', empleado_id: 'emp', fecha: hoy, monto: 5000, observacion: 'sin caja', usuario: 'Cajera (simulada)', metadata: {}},
    {id: 'ad-desc', empleado_id: 'emp', fecha: hoy, monto: 3000, observacion: 'ya descontado', usuario: 'Cajera (simulada)', metadata: {descontadoEn: 'liq-1'}}];
  // MOCK_SEED_INVENTARIO=1: catálogo FICTICIO para revisar visualmente Inventario (nunca se usa en producción).
  if (process.env.MOCK_SEED_INVENTARIO === '1') {
    const cats = ['Cementos', 'Áridos', 'Hierros', 'Ladrillos', 'Pinturas', 'Sanitarios', 'Electricidad'];
    const nombres = ['Cemento Portland 50 kg', 'Cemento de albañilería 40 kg', 'Cal hidratada 25 kg', 'Arena fina por bolsa', 'Piedra partida 6-20', 'Hierro del 8 mm barra 12 m', 'Hierro del 10 mm barra 12 m', 'Malla sima Q188 2x6 m', 'Ladrillo hueco 12x18x33', 'Ladrillo común', 'Bloque de hormigón 20x20x40', 'Pintura látex interior 20 L', 'Esmalte sintético blanco 4 L', 'Rodillo lana 22 cm', 'Caño PVC 110 mm cloacal 4 m', 'Codo PVC 110 mm 90°', 'Cable unipolar 2,5 mm rollo 100 m', 'Tomacorriente doble empotrable', 'Inodoro depósito completo', 'Grifería lavatorio monocomando', 'Cerámica 36x36 beige', 'Pegamento cerámico 30 kg', 'Impermeabilizante 20 kg', 'Alambre de atar kg', 'Clavos 2 pulgadas kg', 'Tanque de agua 1000 L', 'Membrana asfáltica 4 mm', 'Tirante pino 3x3', 'Chapa acanalada 3 m', 'Pintura para pisos 4 L (por encargo)'];
    t.productos = nombres.map((nombre, i) => ({codigo: String(i + 1).padStart(4, '0'), nombre, categoria: cats[i % cats.length], unidad: 'Unidad', costo: i % 7 === 3 ? 0 : 1500 + i * 730, estado: i === 9 ? 'inactivo' : 'activo', por_encargo: i === 29, stock_minimo: i % 5 === 0 ? 0 : 5 + (i % 4) * 5, publicado: i % 3 !== 0, metadata: {ivaPct: 21}}));
    t.stock_sucursal = t.productos.flatMap((p, i) => [{id: JSON.stringify([p.codigo, 'qa']), producto_codigo: p.codigo, sucursal: 'qa', cantidad: i % 6 === 0 ? 0 : i % 6 === 1 ? 3 : 20 + i * 4}]);
    t.categorias = cats.map(nombre => ({nombre}));
    t.producto_proveedores = t.productos.filter((p, i) => i % 3 === 0).map((p, i) => ({id: JSON.stringify([p.codigo, 'prov']), producto_codigo: p.codigo, proveedor_id: 'prov', costo: p.costo, principal: true, orden: i, metadata: {}}));
    t.combos = [{id: 'kit-1', nombre: 'Kit albañilería básico', descripcion: 'Cemento, cal y arena', precio: 24000, precio_pedidos: 23280, publicado: true, orden: 0, metadata: {}}, {id: 'kit-2', nombre: 'Kit pintura interior', descripcion: 'Látex y rodillo', precio: 52000, precio_pedidos: 50440, publicado: false, orden: 1, metadata: {}}];
    t.combo_componentes = [['kit-1', '0001', 2], ['kit-1', '0003', 1], ['kit-1', '0004', 3], ['kit-2', '0012', 1], ['kit-2', '0014', 2]].map(([k, c, n], i) => ({id: JSON.stringify([k, i]), combo_id: k, codigo: c, cantidad: n, orden: i}));
    t.movimientos_stock = [['0002', 'ingreso', 40, 'Carga inicial'], ['0005', 'egreso', 3, 'Uso interno'], ['0008', 'rotura', 2, 'Se cayó en la descarga'], ['0011', 'ajuste', -4, 'Conteo físico'], ['0002', 'egreso', 6, 'Retiro de mostrador'], ['0014', 'ingreso', 25, 'Recepción de mercadería']].map(([codigo, tipo, cantidad, observacion], i) => ({id: 'ms' + i, codigo, tipo, cantidad, sucursal: 'qa', usuario: i % 2 ? 'Cajera (simulada)' : 'Dueño (simulado)', observacion, fecha: hoy.split('-').reverse().join('/'), hora: '0' + (8 + i) + ':15', orden: i}));
  }
  // MOCK_SEED_ADMIN=1: clientes, cuentas corrientes, proveedores, compras, acopios, entregas y cheques FICTICIOS para revisar visualmente los módulos administrativos.
  if (process.env.MOCK_SEED_ADMIN === '1') {
    const fa = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('es-AR', {day: '2-digit', month: '2-digit', year: 'numeric'}); };
    const nombres = ['Zárate Ana', 'Álvarez Luis', 'Bravo Marta', 'Constructora Norte SRL', 'Díaz Pedro', 'Estrada Julia', 'Fernández Hnos.', 'Gómez Carlos', 'Herrera Lucía', 'Ibarra Tomás', 'Juárez Elena', 'Kraft Mario'];
    t.clientes = nombres.map((nombre, i) => ({id: 'c' + i, nombre, dni: i % 4 === 1 ? '' : String(20000000 + i * 1111111), telefono: i % 5 === 2 ? '' : '3856-' + (100000 + i * 7919), localidad: ['Centro', 'Norte', 'Sur', 'Villa Ojo de Agua'][i % 4], limite_credito: i % 3 === 0 ? 150000 : i % 3 === 1 ? 20000 : 0}));
    t.cuenta_corriente_movimientos = [['c0', 'venta', 90000, -20], ['c0', 'pago', 20000, -6], ['c1', 'venta', 35000, -9], ['c3', 'venta', 12000, -2], ['c3', 'pago', 12000, -1], ['c6', 'venta', 60000, -30]].map(([c, tipo, monto, d], i) => ({id: JSON.stringify([c, i]), cliente_id: c, orden: i, fecha: fa(d), tipo, monto, comprobante: (tipo === 'venta' ? 'V-' : 'R-') + (100 + i), usuario: 'Cajera (simulada)'}));
    t.proveedores = [{id: 'prov', nombre: 'Proveedor simulado', cuit: '30-70000000-1', contacto: 'Pedro Gómez', telefono: '3856-100100', rubros: ['Cementos'], modalidades: ['Transferencia', 'Efectivo'], plazo_dias: 30}, {id: 'prov2', nombre: 'Aceros del Norte SA', cuit: '30-70000000-2', contacto: 'Sara Ruiz', telefono: '', rubros: ['Hierros'], modalidades: ['Cheque propio'], plazo_dias: 15}, {id: 'prov3', nombre: 'Cerámicas Sur', cuit: '30-70000000-3', contacto: 'Raúl Paz', telefono: '3856-200200', rubros: ['Sanitarios'], modalidades: ['Efectivo'], plazo_dias: 0}];
    t.movimientos_proveedor = [{id: 'pm-f1', proveedor_id: 'prov', tipo: 'factura', fecha: fa(-40), neto: 100000, iva: 21000, total: 121000, vencimiento: fa(-10), comprobante: 'OC-1', detalle: 'Factura OC-1', orden: 0}, {id: 'pm-f2', proveedor_id: 'prov2', tipo: 'factura', fecha: fa(-5), neto: 80000, iva: 16800, total: 96800, vencimiento: fa(10), comprobante: 'OC-2', detalle: 'Factura OC-2', orden: 1}];
    t.productos = [{codigo: 'P1', nombre: 'Cemento Portland 50 kg', categoria: 'Cementos', unidad: 'Unidad', costo: 8000, estado: 'activo', por_encargo: false, stock_minimo: 10, publicado: true, metadata: {ivaPct: 21}}, {codigo: 'P2', nombre: 'Hierro del 8 mm', categoria: 'Hierros', unidad: 'Unidad', costo: 9000, estado: 'activo', por_encargo: false, stock_minimo: 10, publicado: true, metadata: {ivaPct: 21}}];
    t.stock_sucursal = [{id: '["P1","qa"]', producto_codigo: 'P1', sucursal: 'qa', cantidad: 40}, {id: '["P2","qa"]', producto_codigo: 'P2', sucursal: 'qa', cantidad: 25}];
    t.ordenes_compra = [{id: 'oc1', numero: 1, proveedor_id: 'prov', sucursal: 'qa', fecha: fa(-40), estado: 'recibida', factura_id: 'pm-f1', pago: {modalidad: 'Cuenta corriente', plazoDias: 30, ivaPct: 21}, orden: 0}, {id: 'oc2', numero: 2, proveedor_id: 'prov2', sucursal: 'qa', fecha: fa(-5), estado: 'enviada', factura_id: 'pm-f2', pago: {modalidad: 'Cuenta corriente', plazoDias: 15, ivaPct: 21}, orden: 1}, {id: 'oc3', numero: 3, proveedor_id: 'prov3', sucursal: 'qa', fecha: fa(-1), estado: 'enviada', orden: 2}];
    t.orden_compra_items = [['oc1', 'P1', 'Cemento Portland 50 kg', 20, 20, 5000], ['oc2', 'P2', 'Hierro del 8 mm', 10, 0, 8000], ['oc3', 'P1', 'Cemento Portland 50 kg', 5, 0, 5000]].map(([o, c, n, q, r, k]) => ({id: JSON.stringify([o, 0]), orden_compra_id: o, codigo: c, nombre: n, cantidad: q, cantidad_recibida: r, costo_unitario: k}));
    t.acopios = [{id: 'a1', cliente_id: 'c0', sucursal: 'qa', fecha: fa(-3), total_venta: 150000, historial: [], orden: 0}, {id: 'a2', cliente_id: 'c3', sucursal: 'qa', fecha: fa(-20), total_venta: 50000, historial: [], orden: 1}];
    t.acopio_materiales = [{id: '["a1",0]', acopio_id: 'a1', codigo: 'P1', nombre: 'Cemento Portland 50 kg', comprado: 20, retirado: 5, orden: 0}, {id: '["a2",0]', acopio_id: 'a2', codigo: 'P2', nombre: 'Hierro del 8 mm', comprado: 10, retirado: 10, orden: 0}];
    t.entregas = [['e1', 'c0', 'Av. Siempreviva 742'], ['e2', 'c1', 'Calle Larga 120'], ['e3', 'c3', 'Barrio Norte, mz 4 casa 8']].map(([id, c, dir]) => ({id, cliente_id: c, sucursal: 'qa', direccion: dir, fecha_prevista: iso(new Date()), estado: 'pendiente', observaciones: '', historial: [{estado: 'pendiente', fecha: fa(0), usuario: 'Cajera (simulada)'}], metadata: {tipo: 'inmediata', despacho: 'galpon'}}));
    t.entrega_items = [['e1', 'P1', 'Cemento Portland 50 kg', 5], ['e2', 'P2', 'Hierro del 8 mm', 3], ['e3', 'P1', 'Cemento Portland 50 kg', 2]].map(([e, c, n, q]) => ({id: JSON.stringify([e, 0]), entrega_id: e, codigo: c, nombre: n, cantidad: q, orden: 0}));
    t.cheques = [{id: 'ch1', tipo: 'tercero', numero: '55501', banco: 'Banco Simulado', monto: 85000, estado: 'en_cartera', librador: 'Constructora Norte SRL', fecha_emision: fa(-5), fecha_cobro: fa(12), sucursal: 'qa', origen: 'Venta #12', orden: 0}];
  }
  // MOCK_SEED_P0=1: transferencia con diferencia y cierre con ajuste SINTÉTICOS para las pruebas de navegador de P0.
  if (process.env.MOCK_SEED_P0 === '1') {
    const f = hoy, ev = {id: 'e1', tipo: 'ajuste_rendicion', campo: 'efectivo', anterior: 1000, nuevo: 900, diferencia: -100, motivo: 'Se contó mal el sobre', usuario: 'Dueño (simulado)', fecha: '23/11/2026', hora: '12:00'};
    t.clientes = [{id: 'cli', nombre: 'Cliente sintético', limite_credito: 0}];
    t.ventas = [{numero: 1, cliente_id: 'cli', vendedor: 'QA', sucursal: 'qa', subtotal: 1000, descuento: 0, total: 1000, descuento_pct: 0, estado: 'pagado', condicion: 'contado', modalidad: 'retiro', fecha: f, hora: '08:00', entrega: {tipo: 'retiro'}, metadata: {}},
      {numero: 2, cliente_id: 'cli', vendedor: 'Vendedor con un nombre bastante largo', sucursal: 'qa', subtotal: 98000, descuento: 0, total: 98000, descuento_pct: 0, estado: 'esperando_cobro', condicion: 'contado', modalidad: 'retiro', fecha: f, hora: '08:30', entrega: {tipo: 'retiro'}, observaciones: 'Observación larga del pedido', metadata: {}}];
    t.movimientos_caja = [{id: 'tm1', tipo: 'venta', canal: 'pos', sucursal: 'qa', medio_pago: 'Transferencia', monto: 1000, fecha: f, hora: '08:04', usuario: 'Cajera', acreditacion: 'pendiente', pedido_numero: 1, pedido_venta_numero: null, metadata: {}},
      {id: 'tm2', tipo: 'venta', canal: 'pos', sucursal: 'qa', medio_pago: 'Transferencia', monto: 1000, fecha: f, hora: '08:05', usuario: 'Cajera', acreditacion: 'acreditada', pedido_numero: 1, pedido_venta_numero: null, metadata: {diferencia: {declarado: 1000, recibido: 450, diferencia: -550, motivo: 'Comisión bancaria descontada', estado: 'abierta', historial: []}}}];
    t.cierres_caja = [{id: 'cz1', canal: 'pos', sucursal: 'qa', fecha: f, usuario: 'Cajera', turno: 'mañana', estado: 'pendiente_control', esperado: 1000, contado: 1000, diferencia: 0, monto_inicial: 0, fondo_siguiente: 0, otros_medios: {}, metadata: {rendidoEn: new Date().toISOString(), fechaCierre: '23/11/2026', horaCierre: '09:00', horaApertura: '08:00', sesionId: 's-cz1', eventos: [ev], detalleCierre: {version: 1, totals: {medios: [], efectivo: {fondo: 0, ingresos: 1000, egresos: 0, esperado: 1000}, cheques: {}}, rows: [{id: 'r1', sourceId: 'tm1', source: 'cobro', medio: 'Transferencia', estado: 'A acreditar', direccion: 'ingreso', monto: 1000, hora: '08:04', fecha: f, descripcion: 'Venta #1'}]}}}];
  }
  // MOCK_SEED_P2=1: precios, ofertas, combos, zonas, cuenta corriente numerada y vinculación usuario-empleado SINTÉTICOS para las pruebas de navegador de P2/P3.
  if (process.env.MOCK_SEED_P2 === '1') {
    const fa = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('es-AR', {day: '2-digit', month: '2-digit', year: 'numeric'}); };
    t.categorias = [{nombre: 'Materiales'}];
    t.productos = [{codigo: 'OK', nombre: 'Artículo con costo QA', categoria: 'Materiales', unidad: 'Unidad', costo: 1000, estado: 'activo', por_encargo: false, publicado: true, metadata: {ivaPct: 21}}];
    t.productos.push(
      {codigo: 'IND', nombre: 'Artículo con margen individual', categoria: 'Materiales', unidad: 'Unidad', costo: 1000, margen_pct: 40, estado: 'activo', por_encargo: false, publicado: true, metadata: {ivaPct: 21}},
      {codigo: 'MAN', nombre: 'Artículo con precio manual', categoria: 'Materiales', unidad: 'Unidad', costo: 1000, margen_pct: 40, estado: 'activo', por_encargo: false, publicado: true, metadata: {ivaPct: 21}},
      {codigo: 'BAJO', nombre: 'Artículo bajo costo', categoria: 'Materiales', unidad: 'Unidad', costo: 5000, estado: 'activo', por_encargo: false, publicado: true, metadata: {ivaPct: 21}});
    t.productos.push({codigo: 'SS', nombre: 'Artículo sin stock', categoria: 'Materiales', unidad: 'Unidad', costo: 1000, estado: 'activo', por_encargo: false, publicado: true, metadata: {ivaPct: 21}}, {codigo: 'SC', nombre: 'Artículo sin costo', categoria: 'Materiales', unidad: 'Unidad', costo: 0, estado: 'activo', por_encargo: false, publicado: true, metadata: {ivaPct: 21}});
    t.stock_sucursal = ['OK', 'IND', 'MAN', 'BAJO', 'SC'].map(c => ({id: JSON.stringify([c, 'qa']), producto_codigo: c, sucursal: 'qa', cantidad: 50})).concat([{id: JSON.stringify(['SS', 'qa']), producto_codigo: 'SS', sucursal: 'qa', cantidad: 0}]);
    // Prioridad (D6): precio manual por canal > margen individual > margen de la lista. MAN tiene manual 1500; IND no: 1000×1,4 = 1400; OK: lista 20% = 1200. BAJO: manual 3000 < costo 5000.
    t.listas_precios = [{id: 'pos', nombre: 'Mostrador', margen_pct: 20, overrides: {MAN: 1500, BAJO: 3000}}, {id: 'pedidos', nombre: 'Pedidos', margen_pct: 50, overrides: {}}];
    t.ofertas = [];
    t.combos = [{id: 'kv', nombre: 'Kit vigente QA', descripcion: '', precio: 3000, precio_pedidos: 3500, publicado: true, archivado: false, orden: 0, metadata: {}},
      {id: 'ka', nombre: 'Kit archivado QA', descripcion: '', precio: 3000, precio_pedidos: 3500, publicado: true, archivado: true, orden: 1, metadata: {}},
      {id: 'kx', nombre: 'Kit vencido QA', descripcion: '', precio: 3000, precio_pedidos: 3500, publicado: true, archivado: false, vigente_hasta: fa(-3).split('/').reverse().join('-'), orden: 2, metadata: {}}];
    t.combo_componentes = ['kv', 'ka', 'kx'].map((k, i) => ({id: JSON.stringify([k, 0]), combo_id: k, codigo: 'OK', cantidad: 1, orden: 0}));
    t.zonas_entrega = [{id: 'z1', nombre: 'Zona A QA', flete: 1000, activa: true}, {id: 'z2', nombre: 'Zona B QA', flete: 2000, activa: true}];
    t.clientes = [{id: 'cli', nombre: 'Cliente sintético', limite_credito: 100000, zona_id: 'z1'}, {id: 'cz', nombre: 'Zeta Cliente', limite_credito: 0}, {id: 'ca', nombre: 'Álvarez Cliente', limite_credito: 0}, {id: 'cm', nombre: 'Mora Cliente', limite_credito: 0}];
    t.cuenta_corriente_movimientos = [1, 2, 3].map(n => ({id: 'cc' + n, cliente_id: 'cli', orden: n, numero: n, fecha: hoy, tipo: n === 3 ? 'pago' : 'venta', monto: 1000 * n, comprobante: '#' + n, observacion: '', usuario: 'QA', concepto: 'Prueba'}));
    t.empleados = [{id: 'emp', nombre: 'Empleado simulado', puesto: 'Operario', sucursal: 'qa', activo: true}, {id: 'emp2', nombre: 'Empleada libre QA', puesto: 'Cajera', sucursal: 'qa', activo: true}];
    data.profiles.push({id: '44444444-4444-4444-8444-444444444444', nombre: 'Vendedor QA (simulado)', email: 'vendedor@aislado.invalid', rol_id: 'vendedor_pos', activo: true, todas_sucursales: true, comision_pos: 0, comision_pedidos: 0});
  }
  // MOCK_SEED_VOLUMEN=1: volumen FICTICIO (miles de artículos, cientos de clientes, ventas y acopios) para medir rendimiento en local.
  if (process.env.MOCK_SEED_VOLUMEN === '1') {
    const N_PROD = Number(process.env.MOCK_VOL_PRODUCTOS || 3000), N_CLI = 600, N_VTA = 3000, N_ACO = 300;
    const sucs = ['qa', 's2', 's3'];
    t.sucursales = [{id: 'qa', nombre: 'Sucursal aislada', activa: true}, {id: 's2', nombre: 'Sucursal Norte (sim.)', activa: true}, {id: 's3', nombre: 'Sucursal Sur (sim.)', activa: true}];
    const rubros = ['Albañilería', 'Hierros', 'Pinturas', 'Sanitarios', 'Electricidad', 'Herramientas', 'Maderas', 'Techos'];
    const cats = Array.from({length: 40}, (_, i) => rubros[i % rubros.length] + ' ' + (Math.floor(i / rubros.length) + 1));
    t.categorias = cats.map(nombre => ({nombre}));
    const pal = ['Cemento', 'Cal', 'Arena', 'Hierro', 'Malla', 'Ladrillo', 'Bloque', 'Látex', 'Esmalte', 'Caño', 'Codo', 'Llave', 'Cable', 'Tablero', 'Clavo', 'Tornillo', 'Tirante', 'Chapa', 'Membrana', 'Pegamento'];
    t.productos = Array.from({length: N_PROD}, (_, i) => ({codigo: 'V' + String(i + 1).padStart(5, '0'), nombre: pal[i % pal.length] + ' modelo ' + (i + 1) + ' x ' + (1 + i % 50) + ' u', categoria: cats[i % cats.length], unidad: 'Unidad', costo: i % 41 === 0 ? 0 : 500 + (i * 37) % 20000, estado: i % 23 === 0 ? 'inactivo' : 'activo', por_encargo: i % 97 === 0, stock_minimo: i % 5, publicado: i % 3 !== 0, metadata: {ivaPct: i % 4 === 0 ? 10.5 : 21, rubro: rubros[(i % cats.length) % rubros.length]}}));
    t.stock_sucursal = t.productos.flatMap((p, i) => sucs.map((s, k) => ({id: JSON.stringify([p.codigo, s]), producto_codigo: p.codigo, sucursal: s, cantidad: (i * 7 + k * 13) % 120})));
    t.clientes = Array.from({length: N_CLI}, (_, i) => ({id: 'vc' + i, nombre: ['García', 'López', 'Martínez', 'Rodríguez', 'Pérez', 'Gómez', 'Sánchez', 'Romero'][i % 8] + ' ' + ['Ana', 'Luis', 'Marta', 'Pedro', 'Julia', 'Carlos'][i % 6] + ' ' + i, dni: String(20000000 + i * 1013), telefono: '3856-' + (100000 + i), localidad: ['Centro', 'Norte', 'Sur'][i % 3], limite_credito: i % 4 === 0 ? 500000 : 0}));
    const f = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
    t.ventas = []; t.venta_items = []; t.venta_pagos = []; t.movimientos_caja = [];
    for (let n = 1; n <= N_VTA; n++) {
      const p1 = t.productos[(n * 7) % N_PROD], p2 = t.productos[(n * 13) % N_PROD], suc = sucs[n % 3], fecha = f(n % 60), total = 2 * (p1.costo + 1000) + (p2.costo + 1000);
      t.ventas.push({numero: n, cliente_id: 'vc' + (n % N_CLI), vendedor: 'Vendedor simulado', sucursal: suc, subtotal: total, descuento: 0, total, descuento_pct: 0, estado: 'pagado', condicion: 'contado', modalidad: 'retiro', fecha, hora: '10:00', entrega: {tipo: 'retiro'}, metadata: {}});
      t.venta_items.push({id: JSON.stringify([n, 0]), venta_numero: n, codigo: p1.codigo, nombre: p1.nombre, cantidad: 2, precio: p1.costo + 1000, costo: p1.costo, orden: 0}, {id: JSON.stringify([n, 1]), venta_numero: n, codigo: p2.codigo, nombre: p2.nombre, cantidad: 1, precio: p2.costo + 1000, costo: p2.costo, orden: 1});
      t.venta_pagos.push({id: JSON.stringify([n, 0]), venta_numero: n, medio: 'Efectivo', monto: total, orden: 0});
      t.movimientos_caja.push({id: 'vm' + n, tipo: 'venta', canal: 'pos', sucursal: suc, medio_pago: 'Efectivo', monto: total, fecha, hora: '10:00', usuario: 'Cajera', pedido_numero: n, pedido_venta_numero: null, metadata: {}});
    }
    t.acopios = Array.from({length: N_ACO}, (_, i) => ({id: 'va' + i, cliente_id: 'vc' + (i % N_CLI), sucursal: sucs[i % 3], fecha: f(i % 90), total_venta: 100000, historial: [], orden: i}));
    t.acopio_materiales = t.acopios.flatMap((a, i) => [0, 1, 2].map(k => { const p = t.productos[(i * 11 + k * 101) % N_PROD]; return {id: JSON.stringify([a.id, k]), acopio_id: a.id, codigo: p.codigo, nombre: p.nombre, comprado: 10 + k, retirado: (i + k) % 8, orden: k}; }));
    t.movimientos_stock = Array.from({length: 3000}, (_, i) => ({id: 'vs' + i, codigo: t.productos[(i * 3) % N_PROD].codigo, tipo: ['ingreso', 'egreso', 'ajuste', 'rotura'][i % 4], cantidad: 1 + i % 9, sucursal: sucs[i % 3], usuario: 'Cajera', observacion: 'Movimiento simulado', fecha: f(i % 60), hora: '09:00'}));
    t.cuenta_corriente_movimientos = Array.from({length: 1500}, (_, i) => ({id: 'vcc' + i, cliente_id: 'vc' + ((i * 4) % N_CLI), orden: i, numero: i + 1, fecha: f(i % 90), tipo: i % 3 === 0 ? 'pago' : 'venta', monto: 1000 + i, comprobante: '#' + (i + 1), observacion: '', usuario: 'Cajera', concepto: 'Simulado'}));
    t.proveedores = Array.from({length: 80}, (_, i) => ({id: i ? 'vp' + i : 'prov', nombre: 'Proveedor simulado ' + i, rubros: [rubros[i % rubros.length]], modalidades: ['Transferencia', 'Efectivo'], plazo_dias: 30}));
  }
  // Como la migración 20261027140000: el cliente de sistema «Consumidor final» existe siempre (venta puntual con nombre opcional).
  if (!(t.clientes ?? []).some(c => c.id === 'consumidor-final')) (t.clientes ??= []).push({id: 'consumidor-final', nombre: 'Consumidor final', limite_credito: 0, metadata: {sistema: true}});
  let n = 0;
  for (const c of t.clientes ?? []) if (c.id !== 'consumidor-final' && c.numero == null) c.numero = ++n;
  return data;
}

let data = buildScenario();
const log = [];
const traffic = [];
const deltas = new Map();
const KEYS = {ventas: 'numero', pedidos_venta: 'numero', presupuestos: 'numero', productos: 'codigo'};
const keyOf = table => KEYS[table] || 'id';
// Une los deltas de (since, revision]; null si falta alguno (hueco): el cliente debe pedir la carga completa.
function mergedDelta(since) {
  const merged = {};
  for (let r = since + 1; r <= data.revision; r++) {
    const d = deltas.get(r); if (!d) return null;
    for (const [t, c] of Object.entries(d)) {
      const m = (merged[t] ??= {rows: new Map(), gone: new Set()});
      for (const row of c.rows) { m.rows.set(String(row[keyOf(t)]), row); m.gone.delete(String(row[keyOf(t)])); }
      for (const g of c.gone) { m.rows.delete(g); m.gone.add(g); }
    }
  }
  return Object.fromEntries(Object.entries(merged).map(([t, m]) => [t, {rows: [...m.rows.values()], gone: [...m.gone]}]));
}
function deltaReply(since) {
  const tables = mergedDelta(since);
  if (!tables) return {full: true, revision: data.revision};
  return {revision: data.revision, since, tables, profiles: data.profiles};
}
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwtFor = (user, exp) => b64({alg: 'HS256', typ: 'JWT'}) + '.' + b64({sub: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', exp, iat: exp - 3600}) + '.firma-simulada';
const subOf = req => { try { return JSON.parse(Buffer.from((req.headers.authorization || '').replace(/^Bearer /, '').split('.')[1], 'base64url').toString()).sub; } catch { return null; } };
const profileOf = req => data.profiles.find(p => p.id === subOf(req));
const roleOf = profile => data.tables.roles.find(r => r.id === profile?.rol_id);

function fail(code, message, status = 400) { const e = new Error(message); e.code = code; e.status = status; throw e; }

// ---- Reglas de servidor SIMULADAS (espejo de las migraciones P0) ----
// SIMULACIÓN de business_internal.client_ip / require_branch_network (20261218130000): la dirección de la conexión
// es la del pedido (o MOCK_CLIENT_IP, para probar el bloqueo).
let currentIp = '127.0.0.1';
function simulatedNetwork(op, changes) {
  if (op !== 'attendance.clock') return;
  for (const a of changes.asistencias?.upsert ?? []) {
    const emp = data.tables.empleados.find(e => e.id === a.empleado_id);
    const redes = data.tables.sucursales.filter(s => !emp?.sucursal || s.id === emp.sucursal).flatMap(s => Array.isArray(s.metadata?.redesAsistencia) ? s.metadata.redesAsistencia : []);
    if (redes.length && !redes.some(r => r.ip === currentIp)) fail('42501', 'El presente solo se marca desde el WiFi del corralón. Conectate a la red de la sucursal (no con datos móviles) y volvé a intentar.');
  }
}
function simulatedRules(op, changes, ctx, profile) {
  simulatedNetwork(op, changes);
  const up = table => changes[table]?.upsert ?? [];
  const old = (table, id) => data.tables[table]?.find(r => String(r.id) === String(id));
  const authority = ['dueno', 'admin_general'].includes(profile?.rol_id);
  for (const a of up('adelantos_sueldo')) if (!(a.monto > 0 && a.monto <= 50_000_000)) fail('23514', 'new row for relation "adelantos_sueldo" violates check constraint "adelantos_sueldo_monto_razonable"');
  for (const m of up('movimientos_proveedor')) if (['pago', 'reverso_pago'].includes(m.tipo) && !(m.total > 0 && m.total <= 50_000_000)) fail('23514', 'new row for relation "movimientos_proveedor" violates check constraint "movimientos_proveedor_pago_razonable"');
  const nuevosPagos = up('movimientos_proveedor').filter(m => m.tipo === 'pago' && !old('movimientos_proveedor', m.id));
  if (nuevosPagos.length && op !== 'provider.void_payment') {
    const merged = [...data.tables.movimientos_proveedor.filter(r => !up('movimientos_proveedor').some(u => u.id === r.id)), ...up('movimientos_proveedor')];
    for (const pid of new Set(nuevosPagos.map(p => p.proveedor_id))) {
      const saldo = merged.filter(m => m.proveedor_id === pid).reduce((a, m) => a + (['factura', 'reverso_pago'].includes(m.tipo) ? m.total : -m.total), 0);
      if (saldo < -0.01 && ctx?.sobrepagoConfirmado !== true) fail('22023', 'El pago supera la deuda con el proveedor. Confirmá el sobrepago para registrarlo como saldo a favor.');
    }
  }
  if (op === 'payroll.advance.void' || op === 'provider.void_payment') {
    if (!authority) fail('42501', 'Solo el Dueño o el Administrador general pueden anular movimientos.');
    if (String(ctx?.reason || '').trim().length < 5) fail('22023', 'Explicá el motivo de la anulación (de 5 a 1.000 caracteres).');
  }
  if (op === 'payroll.advance.void') {
    for (const a of up('adelantos_sueldo')) {
      const before = old('adelantos_sueldo', a.id);
      if (before?.metadata?.anulado) fail('23505', 'El adelanto ya está anulado.');
      if (before?.metadata?.descontadoEn) fail('42501', 'El adelanto ya se descontó en una liquidación de sueldo; no se puede anular.');
      a.metadata = {...a.metadata, anulado: {...a.metadata.anulado, por: profile.nombre, porId: profile.id, en: new Date().toISOString()}};
    }
  }
  // SIMULACIÓN de business_internal.cierre_events_guard (op cash.adjust): el cliente solo propone campo, nuevo y motivo;
  // el servidor fija el valor anterior, la diferencia, el usuario y la fecha. Sin esto, la rendición corregida no cambiaba.
  if (op === 'cash.adjust') {
    if (!authority) fail('42501', 'Solo el Dueño o el Administrador general pueden ajustar una rendición.');
    for (const row of up('cierres_caja')) {
      const before = old('cierres_caja', row.id), eventos = row.metadata?.eventos ?? [], ev = eventos.at(-1);
      if (!before || ev?.tipo !== 'ajuste_rendicion') continue;
      if (String(ev.motivo || '').trim().length < 10) fail('22023', 'El ajuste de rendición exige un motivo (mínimo 10 caracteres).');
      const base = ev.campo === 'efectivo' ? Number(before.contado || 0) : Number(before.metadata?.chequesContado?.[ev.campo === 'cheques_monto' ? 'monto' : 'cantidad'] || 0);
      const previo = Math.round((base + (before.metadata?.eventos ?? []).filter(e => e.tipo === 'ajuste_rendicion' && e.campo === ev.campo).reduce((a, e) => a + Number(e.diferencia || 0), 0)) * 100) / 100;
      const nuevo = Number(ev.nuevo);
      if (nuevo === previo) fail('22023', 'El ajuste no cambia el valor declarado.');
      const ahora = new Date(), [fecha, hora] = [ahora.toLocaleDateString('es-AR', {timeZone: 'America/Argentina/Buenos_Aires', day: '2-digit', month: '2-digit', year: 'numeric'}), ahora.toLocaleTimeString('es-AR', {timeZone: 'America/Argentina/Buenos_Aires', hour: '2-digit', minute: '2-digit', hour12: false})];
      eventos[eventos.length - 1] = {id: 'aj-' + Date.now(), tipo: 'ajuste_rendicion', campo: ev.campo, anterior: previo, nuevo, diferencia: Math.round((nuevo - previo) * 100) / 100, motivo: String(ev.motivo).trim(), usuarioId: profile.id, usuario: profile.nombre, fecha, hora, instante: ahora.toISOString()};
    }
  }
  if (op === 'provider.void_payment') {
    const rev = up('movimientos_proveedor').find(m => m.tipo === 'reverso_pago');
    if (data.tables.movimientos_proveedor.some(m => m.tipo === 'reverso_pago' && m.metadata?.anulaPagoId === ctx.paymentId)) fail('23505', 'El pago ya está anulado.');
    if (rev) rev.usuario = profile.nombre;
  }
}

// SIMULACIÓN de business_internal.check_below_cost (la prueba real está en supabase/tests/p2-precios-ofertas-combos.sql): ingreso < costo (tolerancia $0,50)
// se rechaza salvo autorización del Dueño o Administrador general con motivo (contexto ventaBajoCosto).
function simulatedBelowCost(changes, ctx, profile) {
  for (const venta of changes.ventas?.upsert ?? []) {
    const items = (changes.venta_items?.upsert ?? []).filter(i => String(i.venta_numero) === String(venta.numero));
    if (!items.length) continue;
    const costo = items.reduce((a, i) => a + Number(i.cantidad) * Number(i.costo || 0), 0);
    const ingreso = Math.round(items.reduce((a, i) => a + Number(i.cantidad) * Number(i.precio), 0)) - Number(venta.descuento || 0);
    if (ingreso + 0.5 >= costo) continue;
    const motivo = String(ctx?.ventaBajoCosto?.motivo || '').trim();
    if (!ctx?.ventaBajoCosto || !['dueno', 'admin_general'].includes(profile?.rol_id) || motivo.length < 10)
      fail('42501', 'La venta queda por debajo del costo (ingreso ' + ingreso + ' contra costo ' + costo + '): solo el Dueño o el Administrador general pueden autorizarla, con un motivo.');
    log.push({at: new Date().toISOString(), rpc: 'venta.bajo_costo', venta: venta.numero, motivo, autorizadoPor: profile.nombre});
  }
}
function recordDelta(changes) {
  const d = {};
  for (const [table, change] of Object.entries(changes)) d[table] = {rows: (change.upsert ?? []).map(r => structuredClone(data.tables[table].find(x => String(x[keyOf(table)]) === String(r[keyOf(table)])))), gone: (change.delete ?? []).map(String)};
  deltas.set(data.revision, d);
}
function applyCommit(name, args, profile) {
  if (args.expected_revision !== data.revision) fail('PT409', 'revision_conflict', 409);
  const changes = structuredClone(args.changes || {});
  if (name === 'commit_business_operation') simulatedRules(args.operation, changes, args.operation_context || {}, profile);
  if (name === 'commit_business_operation') simulatedBelowCost(changes, args.operation_context || {}, profile);
  log.push({at: new Date().toISOString(), rpc: name, operation: args.operation || null, tables: Object.keys(changes), context: args.operation_context || null});
  const next = structuredClone(data); next.revision++;
  const row_versions = {};
  for (const [table, change] of Object.entries(changes)) {
    const key = table === 'ventas' || table === 'pedidos_venta' || table === 'presupuestos' ? 'numero' : table === 'productos' ? 'codigo' : 'id';
    row_versions[table] = {};
    next.tables[table] ??= [];
    for (const row of change.upsert ?? []) {
      const i = next.tables[table].findIndex(r => String(r[key]) === String(row[key]));
      const merged = {...row, row_revision: next.revision};
      /* Como el trigger cliente_asignar_numero: el número de cliente lo pone el servidor y no cambia. */
      if (table === 'clientes') merged.numero = i >= 0 ? next.tables[table][i].numero ?? null : row.id === 'consumidor-final' ? null : Math.max(0, ...next.tables[table].map(r => Number(r.numero) || 0)) + 1;
      if (i < 0) next.tables[table].push(merged); else next.tables[table][i] = merged;
      row_versions[table][String(row[key])] = next.revision;
    }
    const gone = new Set((change.delete ?? []).map(String));
    if (gone.size) next.tables[table] = next.tables[table].filter(r => !gone.has(String(r[key])));
  }
  /* Como el servidor: cargar una compra actualiza costos y congela precios en la misma operación. */
  const costos = purchaseCosts(next.tables, args.operation, changes, data.tables, profile?.nombre);
  for (const rows of Object.values(costos)) for (const r of rows) r.row_revision = next.revision;
  data = next;
  recordDelta({...changes, ...Object.fromEntries(Object.entries(costos).map(([t, rows]) => [t, {upsert: rows}]))});
  const reply = {revision: data.revision, row_versions};
  const wantsDelta = !LEGACY && args.operation_context?.__delta === true;
  if (wantsDelta) { const d = deltaReply(args.expected_revision); if (!d.full) { reply.delta = d; return reply; } }
  if (RETURN_SNAPSHOT) reply.snapshot = structuredClone(data);
  return reply;
}

function cors(req, res) {
  res.setHeader('access-control-allow-origin', req.headers.origin || '*');
  res.setHeader('access-control-allow-headers', req.headers['access-control-request-headers'] || '*');
  res.setHeader('access-control-allow-methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  res.setHeader('access-control-expose-headers', '*');
  res.setHeader('vary', 'origin');
}
const send = (res, status, body, headers = {}) => { const text = body === undefined ? '' : JSON.stringify(body); res.writeHead(status, {'content-type': 'application/json', ...headers}); res.end(text); res.__bytes = Buffer.byteLength(text); };
const readBody = req => new Promise(resolve => { const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')); } catch { resolve({}); } }); });

const server = http.createServer(async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  const url = new URL(req.url, 'http://127.0.0.1');
  res.on('finish', () => { if (!url.pathname.startsWith('/__mock')) traffic.push({at: Date.now(), path: url.pathname.replace('/rest/v1/rpc/', 'rpc:'), bytes: res.__bytes ?? 0}); });
  const body = req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' ? await readBody(req) : {};
  if (LATENCY_MS) await new Promise(r => setTimeout(r, LATENCY_MS));
  try {
    if (url.pathname === '/__mock/state') return send(res, 200, {revision: data.revision, log, tables: data.tables});
    if (url.pathname === '/__mock/reset') { data = buildScenario(); log.length = 0; traffic.length = 0; deltas.clear(); return send(res, 200, {ok: true}); }
    if (url.pathname === '/__mock/traffic') return send(res, 200, traffic);
    if (url.pathname === '/__mock/remote') {
      // Simula a OTRO usuario guardando (cambia el servidor y registra el delta, sin pasar por la aplicación abierta).
      const next = structuredClone(data); next.revision++;
      for (const [table, change] of Object.entries(body.changes || {})) { next.tables[table] ??= []; for (const row of change.upsert ?? []) { const i = next.tables[table].findIndex(r => String(r[keyOf(table)]) === String(row[keyOf(table)])); const m = {...row, row_revision: next.revision}; if (i < 0) next.tables[table].push(m); else next.tables[table][i] = m; } }
      data = next; recordDelta(body.changes || {});
      return send(res, 200, {revision: data.revision});
    }
    if (url.pathname === '/auth/v1/token') {
      const grant = url.searchParams.get('grant_type');
      let user;
      if (grant === 'password') {
        user = data.profiles.find(p => p.email === String(body.email).toLowerCase());
        if (!user || body.password !== LOGIN_PASSWORD) return send(res, 400, {code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials', message: 'Invalid login credentials'});
      } else if (grant === 'refresh_token') user = data.profiles.find(p => 'rt-' + p.id === body.refresh_token);
      if (!user) return send(res, 400, {code: 'refresh_token_not_found', message: 'Refresh Token Not Found'});
      const exp = Math.floor(Date.now() / 1000) + 3600;
      return send(res, 200, {access_token: jwtFor(user, exp), token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'rt-' + user.id,
        user: {id: user.id, aud: 'authenticated', role: 'authenticated', email: user.email, email_confirmed_at: new Date().toISOString(), app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString()}});
    }
    if (url.pathname === '/auth/v1/user') { const p = profileOf(req); return p ? send(res, 200, {id: p.id, aud: 'authenticated', role: 'authenticated', email: p.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString()}) : send(res, 401, {message: 'No autorizado'}); }
    if (url.pathname === '/auth/v1/logout') return send(res, 204);
    const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/(.+)$/)?.[1];
    currentIp = process.env.MOCK_CLIENT_IP || String(req.socket.remoteAddress || '127.0.0.1').replace(/^::ffff:/, '');
    if (rpc) {
      const profile = profileOf(req);
      if (!profile) return send(res, 401, {code: '42501', message: 'Sesión inválida'});
      if (rpc === 'get_business_identity') {
        const role = roleOf(profile);
        return send(res, 200, {userId: profile.id, email: profile.email, name: profile.nombre, role: profile.rol_id === 'dueno' ? 'owner' : profile.rol_id === 'admin_general' ? 'admin' : 'staff', roleId: profile.rol_id,
          partner: (data.reparto?.socios ?? []).some(s => s.perfilId === profile.id), allBranches: true, branchIds: [], branchCount: data.tables.sucursales.length, businessConfigured: true, modules: role?.modulos ?? [], actions: role?.acciones ?? []});
      }
      if (rpc === 'load_business_data') return send(res, 200, data);
      if (rpc.startsWith('profit_sharing_')) {
        try { return send(res, 200, profitSharing(data, profile, rpc, body)); }
        catch (e) { if (!e.code) throw e; return send(res, 400, {code: e.code, message: e.message, details: null, hint: null}); }
      }
      if (rpc === 'business_client_ip') return send(res, 200, currentIp);
      if (rpc === 'sync_changes') {
        if (LEGACY) return send(res, 404, {code: 'PGRST202', message: 'Could not find the function public.sync_changes(since) in the schema cache'});
        if (body.since === data.revision) return send(res, 200, {unchanged: true, revision: data.revision});
        return send(res, 200, deltaReply(body.since));
      }
      if (['commit_business_operation', 'commit_business_changes', 'commit_product_code_change'].includes(rpc)) {
        try { return send(res, 200, applyCommit(rpc, body, profile)); }
        catch (e) { if (!e.code) throw e; return send(res, e.status || 400, {code: e.code, message: e.message, details: null, hint: null}); }
      }
      if (rpc === 'business_archive_user') {
        // SIMULACIÓN de public.business_archive_user (la prueba real está en supabase/tests/p3-archivar-usuarios.sql).
        const target = data.profiles.find(p => p.id === body.target);
        if (!['dueno', 'admin_general'].includes(profile.rol_id)) return send(res, 403, {code: '42501', message: 'Solo el Dueño o el Administrador general pueden archivar usuarios.'});
        if (!target || target.id === profile.id || target.rol_id === 'dueno') return send(res, 400, {code: '22023', message: 'No se puede archivar a esa cuenta.'});
        if (String(body.reason || '').trim().length < 10) return send(res, 400, {code: '22023', message: 'Indicá el motivo (al menos 10 caracteres).'});
        target.activo = body.archive !== false; if (body.archive === false) target.activo = true; else target.activo = false;
        log.push({at: new Date().toISOString(), rpc, operation: body.archive === false ? 'usuario.reactivar' : 'usuario.archivar', target: target.id, reason: body.reason});
        data.revision++; deltas.delete(data.revision);
        return send(res, 200, {userId: target.id, archivado: body.archive !== false});
      }
      return send(res, 404, {code: 'PGRST202', message: 'RPC no simulada: ' + rpc});
    }
    if (url.pathname === '/auth/v1/recover') { log.push({at: new Date().toISOString(), rpc: 'auth.recover', email: body.email}); return send(res, 200, {}); }
    if (url.pathname === '/functions/v1/manage-business-user') {
      // SIMULACIÓN de la Edge Function (la prueba de sus reglas reales es tests/r4-edge-email.test.mjs).
      const caller = profileOf(req); if (!caller) return send(res, 401, {error: 'Tu sesión no es válida.'});
      const target = data.profiles.find(p => p.id === body.id);
      if (target) {
        const email = String(body.email || '').trim().toLowerCase();
        if (email !== target.email) {
          if (!['dueno', 'admin_general'].includes(caller.rol_id)) return send(res, 403, {error: 'Solo el Dueño o el Administrador general pueden cambiar el correo de una cuenta.'});
          if (String(body.motivoCorreo || '').trim().length < 10) return send(res, 400, {error: 'Indicá el motivo del cambio de correo (10 a 500 caracteres).'});
          if (data.profiles.some(p => p.id !== target.id && p.email === email)) return send(res, 400, {error: 'Ese correo ya pertenece a otra cuenta.'});
          log.push({at: new Date().toISOString(), rpc: 'usuario.email', target: target.id, antes: target.email, despues: email, motivo: body.motivoCorreo});
          target.email = email;
        }
        target.nombre = body.nombre; target.rol_id = body.rol; target.activo = body.activo === true;
        return send(res, 200, {id: target.id});
      }
      // Alta (simulada): misma forma que la Edge Function real; el correo puede ser el interno de las cuentas con nombre de usuario.
      const email = String(body.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !String(body.nombre || '').trim()) return send(res, 400, {error: 'Completá nombre y correo válidos.'});
      if (String(body.password || '').length < 6) return send(res, 400, {error: 'Usá una contraseña de 6 a 72 caracteres.'});
      if (data.profiles.some(p => p.email === email)) return send(res, 400, {error: 'A user with this email address has already been registered'});
      const id = crypto.randomUUID();
      data.profiles.push({id, nombre: String(body.nombre).trim(), email, rol_id: body.rol, activo: body.activo === true, todas_sucursales: body.sucursales === 'todas', comision_pos: 0, comision_pedidos: 0, sucursales: Array.isArray(body.sucursales) ? body.sucursales : []});
      log.push({at: new Date().toISOString(), rpc: 'usuario.alta', target: id, email});
      return send(res, 200, {id});
    }
    if (url.pathname.startsWith('/rest/v1/')) return send(res, 200, []);
    send(res, 404, {message: 'No simulado: ' + url.pathname});
  } catch (e) { send(res, 500, {message: String(e?.message || e)}); }
});

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  server.listen(PORT, '127.0.0.1', () => console.log('[mock-supabase] http://127.0.0.1:' + PORT + ' · usuarios: dueno@/admin@/cajera@aislado.invalid · contraseña: ' + LOGIN_PASSWORD));
}
