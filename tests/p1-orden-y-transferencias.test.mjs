import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// P1 · R7/R20 (orden alfabético en español) y R29 (cliente en transferencias). Pruebas DOM contra el cliente real.
const seed=d=>{
  d.profiles[0].rol_id='dueno';
  d.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  d.tables.zonas_entrega=[{id:'z1',nombre:'Zárate',flete:0},{id:'z2',nombre:'alberdi',flete:0},{id:'z3',nombre:'Ñandú',flete:0},{id:'z4',nombre:'Barrio 10',flete:0},{id:'z5',nombre:'Barrio 2',flete:0}];
  d.tables.clientes=[{id:'c1',nombre:'Zúñiga Ana',limite_credito:1000},{id:'c2',nombre:'álvarez Luis',limite_credito:1000},{id:'c3',nombre:'Bravo Marta',limite_credito:1000},{id:'c4',nombre:'Cliente Transf',limite_credito:0}];
  d.tables.ventas=[{numero:1,cliente_id:'c4',vendedor:'QA',sucursal:'qa',subtotal:100,descuento:0,total:100,descuento_pct:0,estado:'pagado',condicion:'contado',modalidad:'retiro',fecha:'2026-11-23',hora:'08:00',entrega:{tipo:'retiro'},metadata:{}}];
  d.tables.movimientos_caja=[{id:'tm1',tipo:'venta',canal:'pos',sucursal:'qa',medio_pago:'Transferencia',monto:100,fecha:'2026-11-23',hora:'08:04',usuario:'Cajera',acreditacion:'pendiente',pedido_numero:1,pedido_venta_numero:null,metadata:{}}];
};
test('R20 · cuentas corrientes abren en orden alfabético natural (tildes y mayúsculas no alteran el orden)',()=>withSystem(async h=>{
  await h.nav('cuentascorrientes');
  const nombres=[...document.querySelectorAll('#content tbody tr b')].map(e=>e.textContent.trim());
  assert.deepEqual(nombres.filter(n=>['álvarez Luis','Bravo Marta','Zúñiga Ana'].includes(n)),['álvarez Luis','Bravo Marta','Zúñiga Ana']);
},seed));
test('R29 · el listado de transferencias muestra el cliente del cobro',()=>withSystem(async h=>{
  await h.nav('cajadiaria');await h.click('[data-ctab="transferencias"]');
  const head=[...document.querySelectorAll('#content thead th')].map(e=>e.textContent.trim());
  assert.ok(head.includes('Cliente'),'columna Cliente: '+head.join('|'));
  assert.match(document.getElementById('content').textContent,/Cliente Transf/);
},seed));

test('R34 · la ficha de cuenta corriente identifica al cliente, ordena cronológicamente y ofrece imprimir/PDF',()=>withSystem(async h=>{
  await h.nav('cuentascorrientes');
  await h.click('.cc-ver[data-ccid="c3"]');
  const m=document.getElementById('modal-overlay').textContent.replace(/\s+/g,' ');
  assert.match(m,/Resumen de cuenta corriente/);assert.match(m,/Bravo Marta/);assert.match(m,/orden cronológico/);
  assert.ok(document.getElementById('cc-imprimir'),'botón Imprimir / PDF');
  const fechas=[...document.querySelectorAll('#modal-overlay tbody tr td:first-child')].map(e=>e.textContent.trim());
  assert.deepEqual(fechas,[...fechas].sort());
  assert.match(m,/\$\s?600/,'saldo acumulado final');
},d=>{seed(d);d.tables.cuenta_corriente_movimientos=[
  {id:'["c3",0]',cliente_id:'c3',fecha:'2026-11-01',tipo:'venta',monto:1000,comprobante:'#10',observacion:'',usuario:'QA'},
  {id:'["c3",1]',cliente_id:'c3',fecha:'2026-11-05',tipo:'pago',monto:400,comprobante:'R1',observacion:'',usuario:'QA'}];}));

test('R36 · los reportes se agrupan en desplegables; el grupo del reporte activo queda abierto y no se pierde ningún reporte',()=>withSystem(async h=>{
  await h.nav('reportes');await h.click('[data-rtab2="catalogo"]');
  const grupos=[...document.querySelectorAll('details.rep-grupo')];
  assert.ok(grupos.length>=3,'varios grupos: '+grupos.length);
  const activo=document.querySelector('.nav-rep.active');assert.ok(activo,'hay un reporte activo');
  assert.ok(activo.closest('details').open,'el grupo del reporte activo está abierto: '+activo.closest('details').outerHTML.slice(0,160));
  const total=document.querySelectorAll('.nav-rep').length;assert.ok(total>=20,'los reportes siguen disponibles: '+total);
},seed));

test('R1 · el buscador de clientes del POS avisa cuántos resultados más hay cuando supera el límite de 40',()=>withSystem(async h=>{
  await h.nav('pos');
  const q=document.getElementById('pos-cliente-q');q.focus();q.dispatchEvent(new window.Event('focus'));q.value='Cli';q.dispatchEvent(new window.Event('input',{bubbles:true}));
  const lista=document.getElementById('pos-cliente-lista');
  assert.equal(lista.querySelectorAll('.cli-op').length,40);
  assert.match(lista.querySelector('.cli-mas').textContent,/\+10 más: seguí escribiendo/);
},d=>{seed(d);d.tables.clientes=Array.from({length:50},(_,i)=>({id:'k'+i,nombre:'Cli '+String(i).padStart(2,'0'),limite_credito:0}));}));
