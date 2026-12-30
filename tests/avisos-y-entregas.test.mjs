// 23/12/2026 · Avisos (solo stock bajo, entregas de hoy, pagos cercanos y lo que escribe el Dueño) y fecha estimada de entrega de las compras.
import test from 'node:test';import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';
const dia=n=>{const d=new Date();d.setDate(d.getDate()+n);return d;},pad=n=>String(n).padStart(2,'0');
const iso=n=>{const d=dia(n);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());},dmy=n=>{const [a,m,d]=iso(n).split('-');return d+'/'+m+'/'+a;};
const seed=(rol='dueno',extra)=>data=>{const t=data.tables;t.sucursales=[{id:'qa',nombre:'Central',activa:true}];t.categorias=[{id:'Mat',nombre:'Mat'}];
 t.productos=[{codigo:'A',nombre:'Arena',categoria:'Mat',unidad:'Bolsa',costo:10,estado:'activo',stock_minimo:5,metadata:{}},{codigo:'B',nombre:'Cal',categoria:'Mat',unidad:'Bolsa',costo:10,estado:'activo',metadata:{}}];
 t.stock_sucursal=[{id:'["A","qa"]',producto_codigo:'A',sucursal:'qa',cantidad:2},{id:'["B","qa"]',producto_codigo:'B',sucursal:'qa',cantidad:50}];t.proveedores=[{id:'pv',nombre:'Arenera',rubros:[]}];
 t.ordenes_compra=[{id:'oc',numero:7,proveedor_id:'pv',sucursal:'qa',fecha:iso(-1),estado:'enviada',usuario:'x',metadata:{}}];t.orden_compra_items=[{id:'["oc",0]',orden_compra_id:'oc',codigo:'A',nombre:'Arena',cantidad:30,cantidad_recibida:10,costo_unitario:777}];
 data.profiles.push({id:'44444444-4444-4444-8444-444444444444',nombre:'Ana Vende',email:'ana@example.invalid',rol_id:'vendedor_pos',activo:true,todas_sucursales:true},{id:'55555555-5555-4555-8555-555555555555',nombre:'Beto Vende',email:'beto@example.invalid',rol_id:'vendedor_pos',activo:true,todas_sucursales:true});
 data.profiles[0].rol_id=rol;if(rol!=='dueno')data.identity={role:'staff',roleId:rol};extra?.(data);};
const avisos=async h=>{await h.click('#btn-bell');return h.$('#modal-body').textContent;};

test('la compra se carga con su día de entrega y se puede corregir hasta que llega',()=>withSystem(async h=>{
 await h.nav('compras');await h.click('#oc-nueva');await h.change('#oc-proveedor','pv');h.$('#oc-otro').value='cal';await h.$('#oc-otro').oninput({target:h.$('#oc-otro')});await h.click('[data-oc-otro="B"]');
 const poner=async v=>{const e=h.$('#oc-entrega');e.value=v;await e.oninput({target:e});};
 await poner(dmy(-2));await h.click('#oc-confirmar');assert.equal(h.data.tables.ordenes_compra.length,1,'no acepta un día que ya pasó');
 await poner(dmy(3).slice(0,5));await h.click('#oc-confirmar');
 const oc=h.data.tables.ordenes_compra.find(o=>o.id!=='oc');assert.equal(oc.metadata.fechaEntrega,dmy(3));assert.match(h.$('#content').textContent,new RegExp(dmy(3)));
 await h.click('.oc-ver[data-ocid="'+oc.id+'"]');await h.change('#oc-det-entrega',dmy(5));assert.equal(h.data.tables.ordenes_compra.find(o=>o.id===oc.id).metadata.fechaEntrega,dmy(5));
 await h.change('#oc-det-entrega','');assert.equal(h.data.tables.ordenes_compra.find(o=>o.id===oc.id).metadata.fechaEntrega,undefined);
},data=>{seed()(data);data.tables.productos[1].metadata={};}));

test('el vendedor ve en Punto de venta y en el artículo qué día entra stock, sin costos; lo encargado por un cliente no se cuenta',()=>withSystem(async h=>{
 await h.nav('pos');const a=h.$('.product-pick[data-codigo="A"]').textContent;assert.match(a,new RegExp('Entran 20 el '+dmy(4).slice(0,5)));assert.doesNotMatch(a,/777/);
 assert.doesNotMatch(h.$('.product-pick[data-codigo="B"]').textContent,/Entran/);
 await h.nav('inventario');await h.click('.inv-ver[data-codigo="A"]');assert.match(h.$('#inv-ingresos').textContent,/Central: entran 20/);
},seed('vendedor_pos',data=>{const t=data.tables;t.ordenes_compra[0].metadata={fechaEntrega:dmy(4)};t.ordenes_compra.push({id:'enc',numero:8,proveedor_id:'pv',sucursal:'qa',fecha:iso(0),estado:'enviada',usuario:'x',pedido_numero:3,metadata:{fechaEntrega:dmy(4)}});t.orden_compra_items.push({id:'["enc",0]',orden_compra_id:'enc',codigo:'B',nombre:'Cal',cantidad:4,cantidad_recibida:0,costo_unitario:5});})));

test('la compra pendiente sin fecha también se anuncia, en el artículo y en el cartel de stock insuficiente',()=>withSystem(async h=>{
 await h.nav('pos');assert.match(h.$('.product-pick[data-codigo="A"]').textContent,/Entran 20 \(sin fecha de entrega\)/);
 await h.click('.product-pick[data-codigo="A"] .pick-add');await h.change('.pos-qty','15');
 assert.match(h.$('#pos-aviso-stock').textContent,/hay 2, se piden 15[\s\S]*Ya está comprado al proveedor: entran 20 \(sin fecha de entrega\)/);
},seed('vendedor_pos')));

const conPagos=data=>{const t=data.tables;t.ordenes_compra[0].metadata={fechaEntrega:dmy(0)};t.movimientos_proveedor=[{id:'f1',proveedor_id:'pv',tipo:'factura',fecha:iso(-20),comprobante:'A-CERCA',neto:100,iva:0,total:100,vencimiento:iso(3)},{id:'f2',proveedor_id:'pv',tipo:'factura',fecha:iso(-20),comprobante:'A-LEJOS',neto:100,iva:0,total:100,vencimiento:iso(30)}];};
test('el Dueño ve entregas de hoy, stock bajo y los pagos de los próximos 7 días',()=>withSystem(async h=>{
 const t=await avisos(h);assert.match(t,/Arenera entrega: Arena × 20/);assert.match(t,/A-CERCA/);assert.match(t,/En 3 días/);assert.doesNotMatch(t,/A-LEJOS/);assert.match(t,/Stock bajo/);assert.equal(h.$('#bell-count').textContent,'3');
},seed('dueno',conPagos)));
test('vendedor, administración y administrador general no ven pagos ni pueden escribir avisos',async()=>{for(const rol of ['vendedor_pos','administrativo','admin_general'])await withSystem(async h=>{
 const t=await avisos(h);assert.match(t,/Arenera entrega: Arena × 20/,rol);assert.doesNotMatch(t,/A-CERCA|Pagos a proveedores/,rol);assert.equal(document.getElementById('aviso-nuevo'),null,rol);
},seed(rol,conPagos));});

test('el Dueño escribe un aviso para una persona, ve quién lo leyó y lo quita',()=>withSystem(async h=>{
 await avisos(h);h.$('#aviso-texto').value='Mañana abrimos a las 9';h.$('#aviso-todos').checked=false;await h.$('#aviso-todos').onchange();
 await h.click('#aviso-enviar');assert.equal(h.data.tables.notificaciones.length,0,'pide elegir a alguien');
 h.$('.aviso-para[value="44444444-4444-4444-8444-444444444444"]').checked=true;await h.click('#aviso-enviar');
 const n=h.data.tables.notificaciones[0];assert.equal(n.metadata.tipo,'aviso_dueno');assert.deepEqual(n.metadata.para,['44444444-4444-4444-8444-444444444444']);assert.match(h.$('#modal-body').textContent,/Para: Ana Vende · Todavía no lo leyó nadie/);
 h.remote({notificaciones:{upsert:[{...n,leido_por:['44444444-4444-4444-8444-444444444444']}]}});await h.click('#avisos-actualizar');assert.match(h.$('#modal-body').textContent,/Lo leyeron: Ana Vende/);
 await h.click('.aviso-quitar');assert.equal(h.data.tables.notificaciones.length,0);
},seed()));
test('el empleado recibe el aviso, lo cuenta la campanita y lo marca leído',()=>withSystem(async h=>{
 assert.equal(h.$('#bell-count').textContent,'2');const t=await avisos(h);assert.match(t,/Para todos/);assert.doesNotMatch(t,/Para otra persona/);
 await h.click('.aviso-leido');assert.deepEqual(h.data.tables.notificaciones[0].leido_por,[h.data.profiles[0].id]);assert.equal(h.$('#bell-count').textContent,'1');assert.equal(document.querySelector('.aviso-quitar'),null);
},seed('vendedor_pos',data=>{const n=(id,texto,para)=>({id,texto,fecha:iso(0),hora:'10:00',modulo:'inicio',sucursales:null,leido_por:[],metadata:{tipo:'aviso_dueno',para,autor:'Dueño',autorId:'x'}});data.tables.notificaciones=[n('n1','Para todos',null),n('n2','Para otra persona',['55555555-5555-4555-8555-555555555555'])];})));
