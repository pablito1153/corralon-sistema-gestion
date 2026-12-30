import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// P2 · E1 Venta ágil: buscador de clientes, barra fija de emisión, sucursal predeterminada y apertura de turno desde el aviso.
const tick=(ms=0)=>new Promise(r=>setTimeout(r,ms));
const hoy=(()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');})();
function base(data,{rol='dueno',cajaAbierta=false}={}){
 const t=data.tables;data.profiles[0].rol_id=rol;
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true},{id:'otra',nombre:'Otra sucursal',activa:true}];
 t.clientes=[
  {id:'c-zarate',nombre:'Zárate Ana',dni:'20-12345678-3',telefono:'3856-111222',limite_credito:0},
  {id:'c-alvarez',nombre:'Álvarez Luis',dni:'30111222',telefono:'3856-999000',limite_credito:5000},
  {id:'c-bravo',nombre:'Bravo Marta',dni:'',telefono:'',limite_credito:0}];
 t.productos=[{codigo:'QA',nombre:'Material QA',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:false}];
 t.stock_sucursal=[{id:'["QA","qa"]',producto_codigo:'QA',sucursal:'qa',cantidad:50},{id:'["QA","otra"]',producto_codigo:'QA',sucursal:'otra',cantidad:5}];
 t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:cajaAbierta,monto_inicial:0,usuario:'x',turno:'mañana',fecha_apertura:hoy,hora_apertura:'08:00',metadata:{sesionId:'s'}}];
}
const nombres=()=>[...document.querySelectorAll('#pos-cliente-lista .cli-op .cli-nom')].map(e=>e.textContent);
const tecla=(el,key)=>el.dispatchEvent(new window.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));

test('buscador: lista ordenada, busca por nombre, DNI/CUIT sin puntos y teléfono, y marca la cuenta corriente',()=>withSystem(async h=>{
 await h.nav('pos');const q=h.$('#pos-cliente-q');q.focus();
 assert.deepEqual(nombres(),['Álvarez Luis','Bravo Marta','Zárate Ana'],'alfabético (Consumidor final solo aparece donde está habilitado)');
 assert.match(h.$('#pos-cliente-lista').textContent,/Cuenta corriente/);
 for(const [texto,esperado] of [['zarate',['Zárate Ana']],['20.123.456',['Zárate Ana']],['3856-1112',['Zárate Ana']],['3856',['Álvarez Luis','Zárate Ana']],['alv lui',['Álvarez Luis']]]){
  h.enter('#pos-cliente-q',texto);assert.deepEqual(nombres(),esperado,texto);}
 h.enter('#pos-cliente-q','nadie');assert.match(h.$('#pos-cliente-lista').textContent,/Sin resultados/);assert.ok(h.$('[data-cli-nuevo]'));
},base));

test('buscador: teclado (flechas, Enter, Escape) y selección conservada al cambiar otros campos',()=>withSystem(async h=>{
 await h.nav('pos');const q=h.$('#pos-cliente-q');q.focus();
 tecla(q,'ArrowDown');tecla(q,'Enter');await tick();         // 0 = Álvarez → 1 = Bravo
 assert.equal(h.$('#pos-cliente').value,'c-bravo');assert.equal(h.$('#pos-cliente-q').value,'Bravo Marta');
 await h.change('#pos-descuento','5');                        // otro campo re-renderiza el formulario
 assert.equal(h.$('#pos-cliente').value,'c-bravo');assert.equal(h.$('#pos-cliente-q').value,'Bravo Marta');
 const q2=h.$('#pos-cliente-q');q2.focus();h.enter('#pos-cliente-q','xyz');tecla(q2,'Escape');
 assert.equal(h.$('#pos-cliente-q').value,'Bravo Marta','Escape restaura la selección');assert.equal(h.$('#pos-cliente').value,'c-bravo');
},base));

test('buscador: elegir con el puntero/toque asigna el cliente y el flujo de venta usa ese valor',()=>withSystem(async h=>{
 await h.nav('pos');h.$('#pos-cliente-q').focus();
 await h.click([...document.querySelectorAll('#pos-cliente-lista .cli-op')].find(e=>/Bravo/.test(e.textContent)));await tick();
 assert.equal(h.$('#pos-cliente').value,'c-bravo');
 await h.click('.product-pick');await h.click('#pos-submit');await tick(20);
 assert.equal(h.data.tables.ventas.length,1);assert.equal(h.data.tables.ventas[0].estado,'esperando_cobro','se emite hacia Caja con el cliente elegido');assert.equal(h.data.tables.ventas[0].cliente_id,'c-bravo');
},base));

test('buscador: al elegir un cliente (clic o Enter) la lista se cierra y no se vuelve a abrir sola',()=>withSystem(async h=>{
 await h.nav('pos');h.$('#pos-cliente-q').focus();
 await h.click([...document.querySelectorAll('#pos-cliente-lista .cli-op')].find(e=>/Bravo/.test(e.textContent)));await tick(200);
 assert.equal(h.$('#pos-cliente').value,'c-bravo');
 assert.equal(h.$('#pos-cliente-lista').hidden,true,'la lista queda cerrada tras el clic');
 assert.equal(h.$('#pos-cliente-q').getAttribute('aria-expanded'),'false');
 const q=h.$('#pos-cliente-q');h.enter('#pos-cliente-q','zara');tecla(q,'Enter');await tick(200);
 assert.equal(h.$('#pos-cliente').value,'c-zarate');assert.equal(h.$('#pos-cliente-lista').hidden,true,'la lista queda cerrada tras Enter');
 h.$('#pos-cliente-q').blur();h.$('#pos-cliente-q').focus();
 assert.equal(h.$('#pos-cliente-lista').hidden,false,'volver a entrar al campo sí la abre');
},base));

test('Pedidos usa el mismo buscador y conserva el valor de pv-cliente',()=>withSystem(async h=>{
 await h.nav('pedidos');await h.click('[data-pvtab="nuevo"]');
 const q=h.$('#pv-cliente-q');q.focus();h.enter('#pv-cliente-q','bravo');
 await h.click(document.querySelector('#pv-cliente-lista .cli-op'));await tick();
 assert.equal(h.$('#pv-cliente').value,'c-bravo');
},base));

test('barra fija: un solo Emitir, con el total para quien ve importes y sin montos para quien no',async()=>{
 await withSystem(async h=>{
  await h.nav('pos');await h.click('.product-pick');
  assert.equal(document.querySelectorAll('#pos-submit').length,1);
  assert.ok(h.$('#pos-barra').contains(h.$('#pos-submit')));assert.match(h.$('#pos-barra-total').textContent,/\$/);
 },base);
 await withSystem(async h=>{
  await h.nav('pos');await h.click('.product-pick');
  const barra=h.$('#pos-barra');assert.equal(document.querySelectorAll('#pos-submit').length,1);
  assert.match(barra.textContent,/1 renglón · 1 unidades/);assert.doesNotMatch(barra.textContent,/\$/);assert.equal(document.getElementById('pos-barra-total'),null);
 },data=>base(data,{rol:'vendedor_pos'}));
});

test('tras emitir la venta se vuelve al inicio del comprobante',()=>withSystem(async h=>{
 let scrolls=0;window.scrollTo=()=>{scrolls++;};
 await h.nav('pos');await h.change('#pos-cliente','c-bravo');await h.click('.product-pick');await h.click('#pos-submit');await tick(20);
 assert.ok(scrolls>0);assert.match(h.$('#content').textContent,/TICKET/);assert.doesNotMatch(h.$('#content').textContent,/fiscal/i);
},base));

test('sucursal predeterminada: Empleado nuevo y Transferir siguen al encabezado y no eligen nada si es "Todas"',()=>withSystem(async h=>{
 const abrirEmpleado=async()=>{await h.nav('personal');await h.click('[data-ptab="empleados"]');await h.click([...document.querySelectorAll('#content button')].find(b=>b.textContent.trim()==='+ Nuevo'));};
 await abrirEmpleado();assert.equal(h.$('#em-suc').value,'','con "Todas" no se elige una arbitrariamente');await h.close();
 await h.change('#sel-sucursal','otra');await abrirEmpleado();
 assert.equal(h.$('#em-suc').value,'otra','toma la sucursal del encabezado');
 await h.close();
 await h.nav('sucursales');assert.equal(h.$('#tr-origen').value,'otra');assert.equal(h.$('#tr-destino').value,'','el destino no se elige solo');
 await h.change('#sel-sucursal','todas');await h.nav('sucursales');assert.equal(h.$('#tr-origen').value,'');
},base));

function ventaPendiente(data){const t=data.tables;
 t.ventas=[{numero:1,cliente_id:'c-bravo',vendedor:'Propietario QA',sucursal:'qa',subtotal:100,descuento:0,total:100,descuento_pct:0,estado:'esperando_cobro',condicion:'contado',modalidad:'retiro',fecha:hoy,hora:'10:00',entrega:{tipo:'retiro'},metadata:{}}];
 t.venta_items=[{id:'[1,0]',venta_numero:1,codigo:'QA',nombre:'Material QA',cantidad:1,precio:100,costo:50,orden:0,metadata:{ventaStock:true}}];}
test('caja cerrada: Abrir turno desde el aviso, cobro deshabilitado, y se vuelve a la misma venta con el cobro habilitado',()=>withSystem(async h=>{
 await h.nav('caja');await h.click('.caja-ver');
 assert.ok(h.$('#modal-body [data-abrir-turno]'),'el aviso ofrece abrir el turno');assert.equal(h.$('#cobro-confirmar').disabled,true);
 assert.equal(h.commits.length,0,'no se abre nada solo');
 await h.click('#modal-body [data-abrir-turno]');
 assert.ok(h.$('#cd-open-confirmar'),'se muestra el formulario de apertura existente');
 await h.click('#cd-open-confirmar');await tick(20);
 assert.equal(h.commits.at(-1).operation,'cash.open');
 assert.match(document.getElementById('modal-title').textContent,/Venta de mostrador #1/,'vuelve a la misma venta');
 assert.equal(h.$('#cobro-confirmar').disabled,false);assert.equal(document.querySelector('#modal-body [data-abrir-turno]'),null);
},data=>{base(data);ventaPendiente(data);}));
test('caja cerrada: cancelar la apertura vuelve a la venta y quien no tiene permiso sobre esa caja no ve el botón',async()=>{
 await withSystem(async h=>{
  await h.nav('caja');await h.click('.caja-ver');await h.click('#modal-body [data-abrir-turno]');
  await h.click('#cd-open-cancelar');
  assert.match(document.getElementById('modal-title').textContent,/Venta de mostrador #1/);assert.equal(h.commits.length,0);
 },data=>{base(data);ventaPendiente(data);});
 await withSystem(async h=>{
  await h.nav('caja');await h.click('.caja-ver');
  assert.match(h.$('#modal-body').textContent,/cerrada/);assert.equal(document.querySelector('#modal-body [data-abrir-turno]'),null,'sin permiso de caja no se ofrece abrir');
 },data=>{base(data);ventaPendiente(data);const r=structuredClone(data.tables.roles.find(x=>x.id==='administrativo'));r.id='sin_caja';r.acciones=r.acciones.filter(a=>!['cajaPos','cajaPedidos'].includes(a));data.tables.roles.push(r);data.profiles[0].rol_id='sin_caja';});
});

test('D7: un DNI/CUIT repetido advierte con enlace a la ficha pero no bloquea la creación',()=>withSystem(async h=>{
 await h.nav('pos');await h.click('#pos-new-client');
 h.enter('#nc-nombre','Otra Persona');h.enter('#nc-dni','20123456783');
 assert.match(h.$('#nc-dni-aviso').textContent,/Zárate Ana/);assert.ok(h.$('#nc-dni-ver'));
 h.enter('#nc-dni','99999999');assert.equal(h.$('#nc-dni-aviso').textContent.trim(),'');
 h.enter('#nc-dni','20123456783');await h.click('#nc-save');await tick(20);
 assert.equal(h.data.tables.clientes.filter(c=>c.dni==='20123456783').length,1,'se creó igual (sin bloqueo)');
},base));

test('cierre E1: los medios e importes del cobro se conservan al abrir el turno desde el aviso',()=>withSystem(async h=>{
 await h.nav('caja');await h.click('.caja-ver');
 h.enter('.ep-monto','60');
 await h.click('#modal-body [data-abrir-turno]');await h.click('#cd-open-confirmar');await tick(20);
 assert.equal(h.$('.ep-monto').value,'60','el importe cargado vuelve al reabrir el cobro');
 assert.equal(h.$('#cobro-confirmar').disabled,false);
},data=>{base(data);ventaPendiente(data);}));

test('cierre E1: "Ver ficha" del aviso de DNI pide confirmar si hay datos cargados y no pierde nada si se rechaza',()=>withSystem(async h=>{
 const mensajes=[];let respuesta=false;const previo=globalThis.confirm;globalThis.confirm=m=>{mensajes.push(m);return respuesta;};
 try{
  await h.nav('pos');await h.click('#pos-new-client');
  h.enter('#nc-nombre','Otra Persona');h.enter('#nc-dni','20123456783');
  assert.match(h.$('#nc-dni-ver').textContent,/salís de este formulario/);
  await h.click('#nc-dni-ver');await tick(20);
  assert.match(mensajes.at(-1),/no se guarda/);assert.ok(h.$('#nc-nombre'),'el formulario sigue abierto');assert.equal(h.$('#nc-nombre').value,'Otra Persona');
  respuesta=true;await h.click('#nc-dni-ver');await tick(20);
  assert.equal(document.getElementById('nc-nombre'),null,'al confirmar se abre la ficha existente');
 }finally{globalThis.confirm=previo;}
},base));
