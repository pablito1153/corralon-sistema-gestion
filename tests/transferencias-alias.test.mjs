import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// 18/12/2026 · Transferencias: quién transfirió, alias elegido por el vendedor, alias en Configuración y reportes por alias.
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
function base(data){
  const t=data.tables;
  t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  t.clientes=[{id:'cliente',nombre:'Cliente QA',numero:1,limite_credito:0}];
  t.productos=[{codigo:'P',nombre:'Cemento QA',categoria:'Materiales',unidad:'Bolsa',costo:1000,estado:'activo',por_encargo:false,metadata:{ivaPct:21}}];
  t.stock_sucursal=[{id:'["P","qa"]',producto_codigo:'P',sucursal:'qa',cantidad:20}];
  t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0,usuario:'Cajera QA',turno:'mañana',fecha_apertura:iso(new Date()),hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];
  t.configuracion_empresa[0].metadata={...(t.configuracion_empresa[0].metadata||{}),aliasTransferencia:[{id:'al1',alias:'peuser.mp',titular:'Peuser SRL',activo:true},{id:'al2',alias:'peuser.nacion',titular:'',activo:true}]};
}

test('cobrar por transferencia pide quién transfirió y el alias, y el cobro los guarda', ()=>withSystem(async h=>{
  await h.nav('pos');await h.change('#pos-cliente','cliente');
  await h.click('.product-pick[data-codigo="P"]');
  await h.click('#pos-submit');
  await h.nav('caja');await h.click('.caja-ver');
  await h.change('.ep-medio','Transferencia');
  assert.equal(h.$('.ep-mismo').checked,true,'por defecto transfiere el mismo cliente');
  assert.equal(document.querySelector('.ep-ordenante'),null,'con el mismo cliente no se escribe el nombre');
  const antes=(h.data.tables.movimientos_caja||[]).length;
  await h.click('#cobro-confirmar');
  assert.equal((h.data.tables.movimientos_caja||[]).length,antes,'sin alias no debe registrar el cobro');
  h.$('.ep-mismo').checked=false;await h.$('.ep-mismo').onchange({target:h.$('.ep-mismo')});
  assert.ok(h.$('.ep-ordenante'),'si transfirió otra persona se pide el nombre');
  await h.change('.ep-alias','al2');
  await h.click('#cobro-confirmar');
  assert.equal((h.data.tables.movimientos_caja||[]).length,antes,'sin el nombre de quien transfirió no debe registrar el cobro');
  h.$('.ep-ordenante').value='Juan Pérez QA';await h.$('.ep-ordenante').oninput({target:h.$('.ep-ordenante')});
  await h.click('#cobro-confirmar');
  const mov=h.data.tables.movimientos_caja.find(m=>m.medio_pago==='Transferencia');
  assert.ok(mov,'no se registró el cobro');
  assert.equal(mov.metadata.ordenante,'Juan Pérez QA');
  assert.equal(mov.metadata.aliasId,'al2');
  assert.equal(mov.metadata.alias,'peuser.nacion');
  await h.nav('cajadiaria');
  const tab=[...document.querySelectorAll('.tab-btn')].find(b=>/transferencias/i.test(b.textContent));
  tab.click();await new Promise(r=>setTimeout(r,10));
  assert.match(h.$('#content').textContent,/Juan Pérez QA/);
  assert.match(h.$('#content').textContent,/peuser\.nacion/);
},base));

test('Configuración muestra los alias y permite agregar uno', ()=>withSystem(async h=>{
  await h.nav('configuracion');
  assert.match(h.$('#content').textContent,/peuser\.mp/);
  await h.click('#cfg-alias-nuevo');
  h.$('#al-alias').value='peuser.galicia';
  await h.click('#al-guardar');
  await new Promise(r=>setTimeout(r,20));
  assert.match(h.$('#content').textContent,/peuser\.galicia/);
},base));

test('si transfirió el mismo cliente se guarda su nombre sin escribirlo', ()=>withSystem(async h=>{
  await h.nav('pos');await h.change('#pos-cliente','cliente');
  await h.click('.product-pick[data-codigo="P"]');
  await h.click('#pos-submit');
  await h.nav('caja');await h.click('.caja-ver');
  await h.change('.ep-medio','Transferencia');
  await h.change('.ep-alias','al1');
  await h.click('#cobro-confirmar');
  const mov=h.data.tables.movimientos_caja.find(m=>m.medio_pago==='Transferencia');
  assert.equal(mov.metadata.ordenante,'Cliente QA');
  assert.equal(mov.metadata.ordenanteEsCliente,true);
  assert.equal(mov.metadata.alias,'peuser.mp');
},base));
