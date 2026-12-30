import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';
import {createTsLoader,root} from './helpers/load-ts.mjs';
const {sameProductName,similarProducts}=createTsLoader()(root+'/packages/shared/src/product-names.ts');

// 29/12/2026 · Carga rápida: pantalla continua en Inventario y renglón de artículo nuevo dentro de la compra.
const tick=(ms=10)=>new Promise(r=>setTimeout(r,ms));
function seed(data){const t=data.tables;
 t.sucursales=[{id:'a',nombre:'Central',activa:true},{id:'b',nombre:'Depósito',activa:true}];t.categorias=[{nombre:'Materiales'},{nombre:'Cementos'}];
 t.proveedores=[['prov','Proveedor QA'],['p2','Segundo'],['p3','Tercero']].map(([id,nombre])=>({id,nombre,activo:true,modalidades:['Cuenta corriente'],plazo_dias:15}));
 t.productos=[{codigo:'0001',nombre:'Cemento 50 kg',categoria:'Cementos',unidad:'Unidad',costo:100,estado:'activo',metadata:{ivaPct:0}}];
 t.stock_sucursal=['a','b'].map(s=>({id:JSON.stringify(['0001',s]),producto_codigo:'0001',sucursal:s,cantidad:5}));}
const conRol=quitar=>data=>{seed(data);const r=structuredClone(data.tables.roles.find(x=>x.id==='dueno'));r.id='limitado';r.acciones=r.acciones.filter(a=>!quitar.includes(a));data.tables.roles.push(r);data.profiles[0].rol_id='limitado';};
const prod=(h,nombre)=>h.data.tables.productos.find(p=>p.nombre===nombre);
const stock=(h,c,s)=>Number(h.data.tables.stock_sucursal.find(r=>r.producto_codigo===c&&r.sucursal===s)?.cantidad||0);
const abrir=async h=>{await h.nav('inventario');await h.click('#inv-nuevo');};
const tecla=async(h,id,extra={})=>{const el=h.$(id);el.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true,...extra}));await tick(40);};
const confirmando=async(respuesta,fn)=>{const previo=globalThis.confirm,vistos=[];globalThis.confirm=m=>{vistos.push(m);return respuesta;};try{await fn(vistos);}finally{globalThis.confirm=previo;}};

test('nombres: reconoce el mismo artículo escrito distinto y busca parecidos',()=>{
 const lista=[{nombre:'Cemento 50 kg'},{nombre:'Cemento blanco Portland 25 kg'},{nombre:'Caño 1/2'}];
 assert.equal(sameProductName(lista,'CEMENTO  50kg').nombre,'Cemento 50 kg');assert.equal(sameProductName(lista,'Caño 12'),undefined);
 assert.equal(sameProductName(lista,''),undefined);assert.equal(sameProductName(lista,'Cano 1/2').nombre,'Caño 1/2');
 assert.deepEqual(similarProducts(lista,'cem').map(p=>p.nombre),['Cemento 50 kg','Cemento blanco Portland 25 kg']);
 assert.deepEqual(similarProducts(lista,'portland cem').map(p=>p.nombre),['Cemento blanco Portland 25 kg']);assert.deepEqual(similarProducts(lista,'ce'),[]);
});

test('carga continua: con nombre y categoría alcanza, y queda lista para el siguiente',()=>withSystem(async h=>{
 await abrir(h);assert.ok(!document.getElementById('modal-overlay').classList.contains('open'),'es una pantalla, no una ventana');
 assert.equal(h.$('#ar-mas').open,false);assert.equal(document.activeElement.id,'ar-nom');
 h.enter('#ar-nom','Cal');await h.change('#ar-cat-sel','Materiales');h.$('#ar-uni').value='Bolsa';h.$('#ar-stock-suc').value='b';h.enter('#ar-stock','30');h.enter('#ar-costo','100');
 await h.click('#ar-ok');
 assert.equal(prod(h,'Cal').codigo,'00002');assert.equal(stock(h,'00002','b'),30);assert.equal(prod(h,'Cal').metadata.ivaPct,0);
 assert.ok(!h.commits.some(c=>c.changes.productos&&c.changes.movimientos_stock),'artículo y stock van en guardados distintos');
 assert.deepEqual(['#ar-nom','#ar-stock','#ar-costo','#ar-precio-pos'].map(i=>h.$(i).value),['','','','']);
 assert.deepEqual(['#ar-cat-sel','#ar-uni','#ar-stock-suc'].map(i=>h.$(i).value),['Materiales','Bolsa','b']);assert.equal(document.activeElement.id,'ar-nom');
 assert.equal(h.raw('#ar-cod'),'00003','propone el código siguiente');
 h.enter('#ar-nom','Yeso');await tecla(h,'#ar-nom');
 assert.equal(prod(h,'Yeso').categoria,'Materiales');assert.equal(prod(h,'Yeso').unidad,'Bolsa');assert.equal(prod(h,'Yeso').codigo,'00003');
 assert.match(h.$('#carga-recientes').textContent,/Yeso[\s\S]*Cal/);
 await h.click('#carga-volver');assert.ok(h.$('#inv-search'));
},seed));

test('precio: escrito queda fijo; vacío se calcula con costo y margen',()=>withSystem(async h=>{
 await abrir(h);await h.change('#ar-cat-sel','Materiales');
 h.enter('#ar-nom','Fijo');h.enter('#ar-costo','100');h.enter('#ar-precio-pos','250,50');await h.click('#ar-ok');
 h.enter('#ar-nom','Automático');h.enter('#ar-costo','1000');assert.match(h.$('#ar-precio-aviso-pos').textContent,/Automático/);await h.click('#ar-ok');
 const ov=h.data.tables.listas_precios.find(l=>l.id==='pos')?.overrides??{};
 assert.equal(ov['00002'],250.5);assert.equal(ov['00003'],undefined);
 h.enter('#ar-nom','Cero');h.enter('#ar-precio-pos','0');await h.click('#ar-ok');assert.equal(prod(h,'Cero'),undefined);assert.equal(h.$('#ar-nom').value,'Cero');
},seed));

test('proveedor e IVA quedan puestos para el siguiente; lo de «Más datos» se limpia',()=>withSystem(async h=>{
 await abrir(h);await h.change('#ar-cat-sel','Materiales');h.$('#ar-mas').open=true;
 h.enter('#ar-nom','Uno');h.$('#ar-iva').value='21';h.$('#ar-prov').value='prov';h.enter('#ar-barcode','0077');h.enter('#ar-min','4');await h.click('#ar-ok');
 assert.equal(prod(h,'Uno').metadata.ivaPct,21);assert.equal(prod(h,'Uno').metadata.codigoBarras,'0077');
 assert.equal(h.$('#ar-mas').open,true);assert.equal(h.$('#ar-iva').value,'21');assert.equal(h.$('#ar-prov').value,'prov');assert.equal(h.$('#ar-barcode').value,'');assert.equal(h.$('#ar-min').value,'0');
 h.$('#ar-mas').open=false;h.enter('#ar-nom','Dos');await h.click('#ar-ok');
 assert.equal(h.$('#ar-iva').value,'21');assert.equal(h.$('#ar-prov').value,'prov');assert.equal(h.$('#ar-mas').open,false);
},seed));

test('Enter en el código de barras no guarda; un error en «Más datos» lo abre',()=>withSystem(async h=>{
 await abrir(h);await h.change('#ar-cat-sel','Materiales');h.enter('#ar-nom','Lector');h.enter('#ar-barcode','779');await tecla(h,'#ar-barcode');
 assert.equal(h.commits.length,0);assert.notEqual(document.activeElement.id,'ar-barcode');
 h.enter('#ar-peso','-3');await h.click('#ar-ok');assert.equal(h.commits.length,0);assert.equal(h.$('#ar-mas').open,true);assert.match(h.$('#ar-carga #form-error').textContent,/peso/i);
},seed));

test('nombre repetido: avisa mientras se escribe y pide confirmar',()=>withSystem(async h=>{
 await abrir(h);await h.change('#ar-cat-sel','Cementos');h.enter('#ar-nom','CEMENTO 50kg');assert.match(h.$('#ar-parecidos').textContent,/Cemento 50 kg/);
 await confirmando(false,async vistos=>{await h.click('#ar-ok');assert.match(vistos[0],/Cemento 50 kg/);});
 assert.equal(h.commits.length,0);assert.equal(h.$('#ar-nom').value,'CEMENTO 50kg');
 await confirmando(true,()=>h.click('#ar-ok'));assert.ok(prod(h,'CEMENTO 50kg'));
},seed));

test('sin permiso de costos ni precios no se muestran, y se carga igual',()=>withSystem(async h=>{
 await abrir(h);for(const id of ['ar-costo','ar-precio-pos','ar-margen','ar-stock'])assert.equal(document.getElementById(id),null,id);
 await h.change('#ar-cat-sel','Materiales');h.enter('#ar-nom','Sin precio');await h.click('#ar-ok');assert.ok(prod(h,'Sin precio'));
},conRol(['verCostos','editarListas','inventarioMov'])));

test('otra persona guardó antes: reintenta solo con el código siguiente',()=>withSystem(async h=>{
 await abrir(h);await h.change('#ar-cat-sel','Materiales');h.enter('#ar-nom','Mío');h.enter('#ar-precio-pos','500');h.enter('#ar-stock','7');
 h.remote({productos:{upsert:[{codigo:'00002',nombre:'De otro',categoria:'Materiales',unidad:'Unidad',costo:0,estado:'activo',metadata:{}}]}});
 h.rejectNextCommit('revision_conflict','PT409');await h.click('#ar-ok');
 assert.equal(prod(h,'De otro').codigo,'00002');assert.equal(prod(h,'Mío').codigo,'00003');
 assert.equal(h.data.tables.listas_precios.find(l=>l.id==='pos').overrides['00003'],500);assert.equal(stock(h,'00003','a'),7);
 assert.equal(h.data.tables.productos.filter(p=>p.nombre==='Mío').length,1);
},seed));

test('otra persona cargó el mismo artículo en ese momento: pregunta antes de duplicar',()=>withSystem(async h=>{
 await abrir(h);await h.change('#ar-cat-sel','Materiales');h.enter('#ar-nom','Arena');
 h.remote({productos:{upsert:[{codigo:'00002',nombre:'ARENA',categoria:'Materiales',unidad:'Unidad',costo:0,estado:'activo',metadata:{}}]}});
 h.rejectNextCommit('revision_conflict','PT409');await confirmando(false,()=>h.click('#ar-ok'));
 assert.equal(prod(h,'Arena'),undefined);assert.equal(h.$('#ar-nom').value,'Arena','lo escrito no se pierde');
},seed));

test('si el servidor lo rechaza, lo escrito vuelve al formulario con el motivo',()=>withSystem(async h=>{
 await abrir(h);await h.change('#ar-cat-sel','Materiales');h.enter('#ar-nom','Rechazado');h.enter('#ar-stock','9');h.enter('#ar-peso','2');
 h.rejectNextCommit('No se puede guardar este artículo.');await h.click('#ar-ok');
 assert.equal(prod(h,'Rechazado'),undefined);assert.deepEqual(['#ar-nom','#ar-stock','#ar-peso'].map(i=>h.$(i).value),['Rechazado','9','2']);
 assert.match(h.$('#form-error').textContent,/No se puede guardar/);
 await h.click('#ar-ok');assert.equal(stock(h,'00002','a'),9);
},seed));

test('sin conexión: el artículo queda pendiente y al volver internet entra con su stock',()=>withSystem(async h=>{
 await abrir(h);await h.change('#ar-cat-sel','Materiales');h.enter('#ar-nom','Pendiente');h.enter('#ar-stock','12');
 h.sinRed(true);await h.click('#ar-ok');assert.equal(prod(h,'Pendiente'),undefined);assert.equal(h.$('#ar-nom').value,'','no se vuelve a ofrecer: ya está pendiente');
 h.sinRed(false);window.dispatchEvent(new window.Event('online'));await tick(1500);
 assert.equal(h.data.tables.productos.filter(p=>p.nombre==='Pendiente').length,1);assert.equal(stock(h,'00002','a'),12);
},seed));

test('lo que está a medio escribir no se pierde al cambiar de sección ni al editar otro',()=>withSystem(async h=>{
 await abrir(h);await h.change('#ar-cat-sel','Materiales');h.enter('#ar-nom','Primero');await h.click('#ar-ok');
 h.enter('#ar-nom','A medias');h.enter('#ar-stock','3');
 await h.click('[data-carga-editar="00002"]');assert.equal(document.querySelectorAll('#ar-nom').length,1);assert.equal(h.$('#ar-nom').value,'Primero');
 h.$('#ar-nom').value='Primero corregido';await h.click('#ar-ok');assert.ok(prod(h,'Primero corregido'));
 assert.equal(h.$('#ar-nom').value,'A medias');assert.equal(h.$('#ar-stock').value,'3');
 await h.nav('clientes');await h.nav('inventario');assert.ok(h.$('#inv-search'),'el menú vuelve al listado');await h.click('#inv-nuevo');
 assert.equal(h.$('#ar-nom').value,'A medias');assert.equal(h.$('#ar-cat-sel').value,'Materiales');
},seed));

test('Enter repetido mientras guarda no crea dos veces',()=>withSystem(async h=>{
 await abrir(h);await h.change('#ar-cat-sel','Materiales');h.enter('#ar-nom','Único');
 const guardado=h.click('#ar-ok');h.enter('#ar-nom','Siguiente');h.$('#ar-nom').dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));await guardado;await tick(40);
 assert.equal(h.data.tables.productos.filter(p=>p.nombre==='Único').length,1);assert.equal(prod(h,'Siguiente'),undefined);assert.equal(h.$('#ar-nom').value,'Siguiente','lo que se escribía sigue ahí');
 await h.click('#ar-ok');assert.ok(prod(h,'Siguiente'));
},seed));

const compra=async h=>{await h.nav('compras');await h.click('#oc-nueva');await h.change('#oc-proveedor','prov');};
test('compra: «Agregar» crea el artículo y lo suma con su cantidad y precio',()=>withSystem(async h=>{
 await compra(h);h.enter('#ocn-nom','Cal');h.$('#ocn-cat').value='Materiales';h.$('#ocn-uni').value='Bolsa';
 await h.click('#ocn-agregar');assert.equal(h.commits.length,0);assert.match(h.$('#form-error').textContent,/cantidad/i);
 h.enter('#ocn-cant','25');h.enter('#ocn-precio','80');await h.click('#ocn-agregar');
 const p=prod(h,'Cal');assert.equal(p.codigo,'00002');assert.equal(p.unidad,'Bolsa');assert.deepEqual(h.data.tables.producto_proveedores.filter(r=>r.producto_codigo==='00002').map(r=>[r.proveedor_id,r.principal]),[['prov',true]]);
 assert.equal(h.$('.oc-item-qty').value,'25');assert.equal(h.$('.oc-item-precio').value,'80');
 assert.deepEqual(['#ocn-nom','#ocn-cant','#ocn-precio','#ocn-cat','#ocn-uni'].map(i=>h.$(i).value),['','','','Materiales','Bolsa']);assert.equal(document.activeElement.id,'ocn-nom');
 h.enter('#ocn-nom','Yeso');h.enter('#ocn-cant','2');h.enter('#ocn-precio','10');await tecla(h,'#ocn-precio');assert.equal(document.querySelectorAll('.oc-item').length,2);
 await h.click('#oc-confirmar');assert.deepEqual(h.data.tables.orden_compra_items.map(i=>[i.codigo,Number(i.cantidad)]),[['00002',25],['00003',2]]);
 assert.equal(Number(prod(h,'Cal').costo),80);
},seed));

test('compra: lo escrito sobrevive al redibujado y pasa a «Más datos»',()=>withSystem(async h=>{
 await compra(h);h.enter('#ocn-nom','Pintura');h.$('#ocn-cat').value='Materiales';h.$('#ocn-cat').dispatchEvent(new window.Event('change',{bubbles:true}));h.enter('#ocn-cant','3');h.enter('#ocn-precio','15');await h.change('#oc-iva','21');
 assert.equal(h.$('#ocn-nom').value,'Pintura');assert.equal(h.$('#ocn-cant').value,'3');
 await h.click('#oc-articulo-nuevo');assert.equal(h.$('#ar-nom').value,'Pintura');assert.equal(h.$('#ar-cat').value,'Materiales');assert.equal(h.$('#ar-prov').value,'prov');
 h.enter('#ar-barcode','123');await h.click('#ar-ok');assert.equal(prod(h,'Pintura').metadata.codigoBarras,'123');
 assert.equal(h.$('.oc-item-qty').value,'3');assert.equal(h.$('.oc-item-precio').value,'15');assert.equal(h.$('#ocn-nom').value,'');
},seed));

test('compra: un nombre parecido ofrece sumar el que ya existe',()=>withSystem(async h=>{
 await compra(h);h.enter('#ocn-nom','cemento 50');await h.click('#ocn-parecidos [data-ocn-usar="0001"]');
 assert.match(h.$('.oc-item').textContent,/Cemento 50 kg/);assert.equal(h.commits.length,0);
},seed));

test('compra sin conexión: la compra a medio cargar no se cierra y conserva el artículo',()=>withSystem(async h=>{
 await compra(h);h.enter('#ocn-nom','Cal');h.$('#ocn-cat').value='Materiales';h.enter('#ocn-cant','4');h.enter('#ocn-precio','9');
 h.sinRed(true);await h.click('#ocn-agregar');assert.equal(document.querySelectorAll('.oc-item').length,1);
 h.sinRed(false);window.dispatchEvent(new window.Event('online'));await tick(600);
 assert.equal(h.data.tables.productos.filter(p=>p.nombre==='Cal').length,1);assert.equal(h.$('.oc-item-qty').value,'4');
 await h.click('#oc-confirmar');assert.deepEqual(h.data.tables.orden_compra_items.map(i=>i.codigo),['00002']);
},seed));

test('compra: si queda un artículo escrito sin agregar, avisa antes de registrar',()=>withSystem(async h=>{
 await compra(h);h.enter('#ocn-nom','cemento 50');await h.click('[data-ocn-usar="0001"]');h.enter('#ocn-nom','Olvidado');
 await confirmando(false,async vistos=>{await h.click('#oc-confirmar');assert.match(vistos[0],/Olvidado/);});assert.equal(h.data.tables.ordenes_compra.length,0);
},seed));

const rels=(h,codigo)=>h.data.tables.producto_proveedores.filter(r=>r.producto_codigo===codigo).sort((a,b)=>a.orden-b.orden).map(r=>[r.proveedor_id,Number(r.costo),r.principal]);
test('varios proveedores para el mismo artículo: el principal con su costo y los demás sin costo todavía',()=>withSystem(async h=>{
 await abrir(h);await h.change('#ar-cat-sel','Materiales');assert.equal(h.$('#ar-costo-iva').value,'0');assert.ok(!h.$('#ar-costo-iva').closest('details'),'el IVA de compra está a la vista');
 await h.change('#ar-prov','prov');await h.change('#ar-otros-mas','p2');await h.change('#ar-otros-mas','p3');
 assert.deepEqual([...document.querySelectorAll('#ar-otros-mas option')].map(o=>o.value),['']);
 h.enter('#ar-nom','Cal');h.enter('#ar-costo','100');h.$('#ar-costo-iva').value='21';await h.click('#ar-ok');
 assert.deepEqual(rels(h,'00002'),[['prov',100,true],['p2',0,false],['p3',0,false]]);assert.equal(prod(h,'Cal').metadata.costoIvaPct,21);
 assert.equal(document.querySelectorAll('[data-otro-prov]').length,2,'quedan para el siguiente');assert.equal(h.$('#ar-costo-iva').value,'21');
 await h.click('[data-otro-prov="p2"]');await h.change('#ar-prov','p3');assert.equal(document.querySelectorAll('[data-otro-prov]').length,0,'el principal no se repite');
 h.enter('#ar-nom','Yeso');await h.click('#ar-ok');assert.deepEqual(rels(h,'00003'),[['p3',0,true]]);
},seed));

test('editar: se agregan y quitan proveedores sin perder el costo de los que siguen',()=>withSystem(async h=>{
 const editar=async()=>{await h.nav('inventario');await h.click('.inv-ver[data-codigo="0001"]');await h.click([...document.querySelectorAll('.modal button')].find(e=>e.textContent.includes('Editar artí')));};
 await editar();assert.equal(h.$('#ar-prov').value,'prov');await h.change('#ar-prov','p3');
 assert.deepEqual([...document.querySelectorAll('[data-otro-prov]')].map(b=>b.dataset.otroProv),['prov','p2'],'el principal anterior sigue en la lista');
 await h.click('[data-otro-prov="prov"]');await h.click('#ar-ok');assert.deepEqual(rels(h,'0001'),[['p3',100,true],['p2',85,false]]);
 await editar();h.enter('#ar-min','3');await h.click('#ar-ok');assert.deepEqual(rels(h,'0001'),[['p3',100,true],['p2',85,false]]);
},data=>{seed(data);data.tables.producto_proveedores=[['prov',100,true],['p2',85,false]].map(([proveedor_id,costo,principal],orden)=>({id:JSON.stringify(['0001',orden]),producto_codigo:'0001',proveedor_id,costo,principal,orden,tiempo_entrega:''}));}));

test('compra: el artículo nuevo lleva sus otros proveedores, el IVA de venta y el IVA de la boleta',()=>withSystem(async h=>{
 await compra(h);await h.change('#ocn-otros-mas','p2');h.enter('#ocn-nom','Cal');h.$('#ocn-cat').value='Materiales';h.enter('#ocn-cant','2');h.enter('#ocn-precio','100');h.$('#ocn-iva-venta').value='10.5';
 await h.change('#ocn-iva-compra','21');assert.equal(h.$('#oc-iva').value,'21','es el mismo IVA de la boleta');
 assert.equal(h.$('#ocn-nom').value,'Cal');assert.equal(h.$('#ocn-iva-venta').value,'10.5');assert.ok(h.$('[data-otro-prov="p2"]'));
 await h.click('#ocn-agregar');assert.equal(prod(h,'Cal').metadata.ivaPct,10.5);assert.ok(h.$('[data-otro-prov="p2"]'),'queda para el siguiente');
 await h.click('#oc-confirmar');assert.equal(Number(prod(h,'Cal').costo),121);assert.equal(prod(h,'Cal').metadata.costoIvaPct,21);
 assert.deepEqual(rels(h,'00002'),[['prov',121,true],['p2',0,false]]);
},seed));

test('compra: «Más datos» recibe los otros proveedores y los dos IVA',()=>withSystem(async h=>{
 await compra(h);await h.change('#ocn-otros-mas','p3');h.enter('#ocn-nom','Cal');h.$('#ocn-cat').value='Materiales';h.enter('#ocn-cant','2');h.$('#ocn-iva-venta').value='21';await h.change('#ocn-iva-compra','10.5');
 await h.click('#oc-articulo-nuevo');assert.equal(h.$('#ar-costo-iva').value,'10.5');assert.equal(h.$('#ar-iva').value,'21');assert.ok(h.$('[data-otro-prov="p3"]'));
 await h.click('#ar-ok');assert.deepEqual(rels(h,'00002').map(r=>r[0]),['prov','p3']);
},seed));
