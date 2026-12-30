import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// P0 · R32 (D15): el pago de una cuenta corriente se registra en la sucursal donde nació la deuda.
// Escenario multisucursal exclusivamente local (datos ficticios en memoria).
function seed(data,{deuda='qa',rol='dueno'}={}){
  data.profiles[0].rol_id=rol;
  data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true},{id:'other',nombre:'Otra sucursal QA',activa:true}];
  data.tables.clientes=[{id:'cli',nombre:'Cliente CC QA',limite_credito:10000}];
  data.tables.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0},{id:'["pos","other"]',canal:'pos',sucursal:'other',abierta:true,monto_inicial:0}];
  const ventas=Array.isArray(deuda)?deuda:[deuda];
  data.tables.ventas=ventas.map((s,i)=>({numero:i+1,cliente_id:'cli',vendedor:'QA',sucursal:s,subtotal:500,descuento:0,total:500,descuento_pct:0,estado:'pagado',condicion:'ctacte',modalidad:'retiro',fecha:'2026-11-20',hora:'09:00',entrega:{tipo:'retiro'},metadata:{}}));
  data.tables.cuenta_corriente_movimientos=ventas.map((s,i)=>({id:JSON.stringify(['cli',i]),cliente_id:'cli',fecha:'2026-11-20',tipo:'venta',monto:500,comprobante:'#'+(i+1),observacion:'deuda QA'}));
}
async function abrirPago({$,nav,click}){
  await nav('cuentascorrientes');
  const fila=[...document.querySelectorAll('#content tbody tr')].find(r=>r.textContent.includes('Cliente CC QA'));
  await click([...fila.querySelectorAll('button')].find(b=>/Ver cuenta/.test(b.textContent)));
  await click([...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Registrar pago a cuenta'));
}
const elegirSucursal=async(_change,id)=>{document.getElementById('cc-sucursal').value=id;};

test('R32 · pago en la sucursal de origen: sin trámites ni contexto adicional',()=>withSystem(async h=>{
  await abrirPago(h);await elegirSucursal(h.change,'qa');h.enter('#cc-monto','100');await h.click('#cc-confirmar');
  assert.equal(h.commits.length,1);assert.equal(h.commits[0].operation_context.ccSucursal,undefined);
},d=>seed(d)));

test('R32 · el Dueño que paga en otra sucursal debe dar un motivo, que viaja a la operación',()=>withSystem(async h=>{
  globalThis.__motivoConfirmacion='El cliente vive cerca de la otra sucursal';
  try{await abrirPago(h);await elegirSucursal(h.change,'other');h.enter('#cc-monto','100');await h.click('#cc-confirmar');}finally{delete globalThis.__motivoConfirmacion;}
  assert.equal(h.commits.length,1);
  assert.deepEqual(h.commits[0].operation_context.ccSucursal,{clienteId:'cli',sucursal:'other',motivo:'El cliente vive cerca de la otra sucursal'});
},d=>seed(d)));

test('R32 · si el Dueño cancela la excepción no se registra el pago',()=>withSystem(async h=>{
  const original=globalThis.confirm;globalThis.confirm=()=>false;
  try{await abrirPago(h);await elegirSucursal(h.change,'other');h.enter('#cc-monto','100');await h.click('#cc-confirmar');}finally{globalThis.confirm=original;}
  assert.equal(h.commits.length,0);
},d=>seed(d)));

test('R32 · Administración no puede registrar el pago en otra sucursal (se rechaza antes de enviar)',()=>withSystem(async h=>{
  await abrirPago(h);await elegirSucursal(h.change,'other');h.enter('#cc-monto','100');await h.click('#cc-confirmar');
  assert.equal(h.commits.length,0);
  assert.match(document.getElementById('toast-wrap').textContent,/sucursal de origen de la deuda \(Sucursal QA\)/);
},d=>seed(d,{rol:'administrativo'})));

test('R32 · con deuda en dos sucursales no se impone una imputación: el pago se acepta en cualquiera',()=>withSystem(async h=>{
  await abrirPago(h);await elegirSucursal(h.change,'other');h.enter('#cc-monto','100');await h.click('#cc-confirmar');
  assert.equal(h.commits.length,1);assert.equal(h.commits[0].operation_context.ccSucursal,undefined);
},d=>seed(d,{deuda:['qa','other'],rol:'administrativo'})));
