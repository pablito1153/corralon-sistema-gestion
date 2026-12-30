import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {withSystem} from './helpers/system-harness.mjs';
import {createTsLoader,root} from './helpers/load-ts.mjs';

// 17/12/2026 · Consumidor final: nombre opcional solo para la venta puntual. Se guarda en la venta (entrega.nombreCF),
// no crea ni modifica clientes, y se muestra como «Nombre (consumidor final)» en caja, despacho, comprobantes y reportes.
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
function base(data){
  const t=data.tables;
  t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  t.zonas_entrega=[{id:'z1',nombre:'Centro',rural:false,flete_fijo:0,km_default:0}];
  t.clientes=[{id:'cliente',nombre:'Cliente QA',limite_credito:0},{id:'consumidor-final',nombre:'Consumidor final',limite_credito:0,metadata:{sistema:true}}];
  t.productos=[{codigo:'P',nombre:'Cemento QA',categoria:'Materiales',unidad:'Bolsa',costo:100,estado:'activo',por_encargo:false,metadata:{ivaPct:21}}];
  t.stock_sucursal=[{id:'["P","qa"]',producto_codigo:'P',sucursal:'qa',cantidad:20}];
  t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0,usuario:'Cajera QA',turno:'mañana',fecha_apertura:iso(new Date()),hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];
}
const venderCF=async(h,nombre)=>{
  await h.nav('pos');await h.change('#pos-cliente','consumidor-final');
  if(nombre!=null)h.enter('#pos-cf-nombre',nombre);
  await h.click('.product-pick[data-codigo="P"]');
  await h.click('#pos-submit');
};

test('el campo de nombre aparece solo con consumidor final', ()=>withSystem(async h=>{
  await h.nav('pos');await h.change('#pos-cliente','cliente');
  assert.equal(document.getElementById('pos-cf-nombre'),null);
  await h.change('#pos-cliente','consumidor-final');
  assert.ok(document.getElementById('pos-cf-nombre'));
  assert.match(document.querySelector('label[for="pos-cf-nombre"]').textContent,/Nombre y apellido.*obligatorio/);
},base));

test('con nombre: queda en la venta, no crea clientes y se ve en Caja', ()=>withSystem(async h=>{
  await venderCF(h,'  QA testing Juan Pérez ');
  const v=h.data.tables.ventas[0];
  assert.equal(v.cliente_id,'consumidor-final');
  assert.equal(v.entrega.nombreCF,'QA testing Juan Pérez');
  assert.equal(h.data.tables.clientes.length,2,'no se crea ningún cliente');
  assert.ok(!h.commits.some(c=>c.changes.clientes),'no se modifica ningún cliente');
  await h.nav('caja');
  assert.match(h.$('#content').textContent,/QA testing Juan Pérez \(consumidor final\)/);
  await h.click('.caja-ver');await h.click('#cobro-confirmar');
  const e=h.data.tables.entregas[0];
  assert.equal(e.metadata.recibe,'QA testing Juan Pérez','el despacho sabe quién retira');
},base));

// 18/12/2026 · Pedido del cliente: el nombre y apellido pasa a ser obligatorio.
test('sin nombre y apellido no se emite el ticket ni se guarda el presupuesto', ()=>withSystem(async h=>{
  await venderCF(h,'');
  assert.equal(h.data.tables.ventas.length,0);
  assert.equal(document.getElementById('pos-cf-nombre').getAttribute('aria-invalid'),'true');
  h.enter('#pos-cf-nombre','Juan');
  await h.click('#pos-submit');
  assert.equal(h.data.tables.ventas.length,0,'solo el nombre no alcanza: hace falta el apellido');
  await h.click('#pos-presupuesto');
  assert.equal(h.data.tables.presupuestos.length,0);
  h.enter('#pos-cf-nombre','QA testing Juan Pérez');
  await h.click('#pos-submit');
  assert.equal(h.data.tables.ventas.length,1);
},base));

test('el nombre es de una sola venta: al cambiar de cliente se borra y la venta siguiente empieza vacía', ()=>withSystem(async h=>{
  await h.nav('pos');await h.change('#pos-cliente','consumidor-final');h.enter('#pos-cf-nombre','QA testing Ana');
  await h.change('#pos-cliente','cliente');await h.change('#pos-cliente','consumidor-final');
  assert.equal(h.raw('#pos-cf-nombre'),'');
  h.enter('#pos-cf-nombre','QA testing Ana');await h.click('.product-pick[data-codigo="P"]');await h.click('#pos-submit');
  assert.equal(h.data.tables.ventas.length,1);
  await h.nav('pos');await h.change('#pos-cliente','consumidor-final');
  assert.equal(h.raw('#pos-cf-nombre'),'','la venta siguiente no hereda el nombre');
},base));

test('reparto: si no se escribe quién recibe, se usa el nombre del consumidor final', ()=>withSystem(async h=>{
  await h.nav('pos');await h.change('#pos-cliente','consumidor-final');h.enter('#pos-cf-nombre','QA testing Rosa');
  await h.click('.product-pick[data-codigo="P"]');
  const reparto=h.$('input[name="pos-modalidad"][value="reparto"]');reparto.checked=true;await reparto.onchange.call(reparto,{target:reparto});
  h.enter('#pos-env-dir','Calle Única 1');await h.change('#pos-env-zona','z1');h.enter('#pos-env-tel','3851111111');
  await h.click('#pos-submit');
  const v=h.data.tables.ventas[0];
  assert.ok(v,'no exige «Recibe» si hay nombre');
  assert.equal(v.entrega.recibe,'QA testing Rosa');assert.equal(v.entrega.nombreCF,'QA testing Rosa');
},base));

test('reporte de caja: el cobro muestra «Nombre (consumidor final)»', ()=>{
  const load=createTsLoader();
  const {buildCashDay}=load(path.join(root,'packages/shared/src/cash-report.ts'));
  const state={clientes:[{id:'consumidor-final',nombre:'Consumidor final'}],
    pedidos:[{numero:7,clienteId:'consumidor-final',entrega:{tipo:'retiro',nombreCF:'QA testing Leo'}}],pedidosVenta:[],
    movimientosCaja:[{id:'m1',tipo:'venta',caja:'pos',sucursal:'qa',fecha:'17/12/2026',hora:'10:00',medioPago:'Efectivo',monto:100,pedidoNumero:7,clienteId:'consumidor-final'}],
    movimientosManuales:[],notasCredito:[],configuracion:{}};
  const fila=buildCashDay(state,'17/12/2026','qa').rows.find(r=>r.sourceId==='m1');
  assert.ok(fila,'hay fila del cobro');
  assert.equal(fila.cliente,'QA testing Leo (consumidor final)');
});

test('cierre de caja: muestra quién transfirió y el cliente de la venta aunque el corte guardado no los traiga', ()=>{
  const load=createTsLoader();
  const {buildCashSession}=load(path.join(root,'packages/shared/src/cash-report.ts'));
  const state={clientes:[{id:'consumidor-final',nombre:'Consumidor final'},{id:'c2',nombre:'Ana Paz'}],
    pedidos:[{numero:1,clienteId:'consumidor-final',entrega:{}},{numero:2,clienteId:'c2'}],pedidosVenta:[],
    movimientosCaja:[{id:'m1',tipo:'venta',caja:'pos',sucursal:'qa',medioPago:'Transferencia',acreditacion:'pendiente',monto:12000,pedidoNumero:1,ordenante:'Beto Ruiz',alias:'peuser.banco'},
      {id:'m2',tipo:'venta',caja:'pos',sucursal:'qa',medioPago:'Efectivo',monto:50,pedidoNumero:2}],configuracion:{}};
  const fila=(id,medio,estado,base)=>({id:'r'+id,source:'cobro',sourceId:id,direccion:'ingreso',medio,estado,base,interes:0,monto:base,cliente:''});
  const corte={version:1,rows:[fila('m1','Transferencia','A acreditar',12000),fila('m2','Efectivo','Confirmado',50)],totals:{medios:[],cobrado:50}};
  const r=buildCashSession(state,'qa','pos',{id:'ci',detalleCierre:corte},true);
  assert.deepEqual(r.rows.map(x=>[x.cliente,x.ordenante,x.alias,x.monto,x.estado]),[['Consumidor final','Beto Ruiz','peuser.banco',12000,'A acreditar'],['Ana Paz','','',50,'Confirmado']]);
  assert.deepEqual(r.totals,corte.totals);
  assert.equal(corte.rows[0].cliente,'','el corte guardado no se modifica');
});
