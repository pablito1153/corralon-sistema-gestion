import test from 'node:test';import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';import {withSystem} from './helpers/system-harness.mjs';
const {productIdentifierError,matchesProduct,exactProduct,renameProductReferences}=createTsLoader()(root+'/packages/shared/src/product-identifiers.ts');
function seed(data){const t=data.tables;t.categorias=[{nombre:'Materiales'}];t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];t.clientes=[{id:'cliente',nombre:'Cliente QA',limite_credito:0}];t.productos=[{codigo:'QA',nombre:'Material QA',categoria:'Materiales',unidad:'Unidad',costo:10000,estado:'activo',publicado:true,por_encargo:false,metadata:{codigoBarras:'0001234567890',ivaPct:10.5}},{codigo:'PED',nombre:'Material por pedido',categoria:'Materiales',unidad:'Unidad',costo:5000,estado:'activo',por_encargo:true,metadata:{codigoBarras:'0009876543210'}},{codigo:'BAJA',nombre:'Inactivo',categoria:'Materiales',unidad:'Unidad',costo:100,estado:'inactivo',metadata:{codigoBarras:'1111111111111'}}];t.stock_sucursal=t.productos.map(p=>({id:JSON.stringify([p.codigo,'qa']),producto_codigo:p.codigo,sucursal:'qa',cantidad:p.codigo==='PED'?0:20}));t.listas_precios=[{id:'pos',nombre:'Mostrador',margen_pct:20,overrides:{QA:12345}},{id:'pedidos',nombre:'Pedidos',margen_pct:50,overrides:{}},{id:'toba',nombre:'TOBA',overrides:{QA:15000}}];t.proveedores=[{id:'prov',nombre:'TOBA',activo:true}];t.producto_proveedores=[{id:'["QA",0]',producto_codigo:'QA',proveedor_id:'prov',costo:10000,principal:true,orden:0}];}
async function edit(h,code='QA'){await h.nav('inventario');await h.click('.inv-ver[data-codigo="'+code+'"]');await h.click([...document.querySelectorAll('.modal button')].find(e=>e.textContent.includes('Editar artículo')));}
async function search(h,id,value){h.enter(id,value);await new Promise(r=>setTimeout(r,5));}
async function scan(h,id,value){await search(h,id,value);const el=h.$(id);await el.onkeydown.call(el,{target:el,key:'Enter',preventDefault(){}});}
test('identificadores conservan ceros y evitan ambigüedad entre códigos internos y de barras',()=>{
 const products=[{codigo:'0001',codigoBarras:'0012345678905'},{codigo:'PED',codigoBarras:'ABC-123'}];
 assert.equal(productIdentifierError(products,'0001','0012345678905','0001'),null);
 for(const [code,bar] of [['PED',''],['abc-123',''],['NUEVO','ped'],['NUEVO','ABC-123'],['con espacio',''],['x','<script>'],['x','1'.repeat(81)]])assert.ok(productIdentifierError(products,code,bar,'0001'));
 assert.equal(productIdentifierError(products,'NUEVO','',undefined),null);
 assert.ok(matchesProduct({nombre:'Cemento',codigo:'AbC',codigoBarras:'000123'},' 000123 '));assert.ok(matchesProduct({codigo:'AbC'},'abc'));assert.equal(exactProduct(products,'0012345678905').codigo,'0001');
});
test('renombrar referencias no cambia nombres, importes ni observaciones',()=>{
 const value={codigo:'QA',nombre:'QA',observacion:'QA',precio:12345,componentes:[{codigo:'QA',cantidad:2}],overrides:{QA:15000,OTRO:100},toba:{productos:[{codigo:'QA',costoUnitario:9000}]}};
 const result=renameProductReferences(value,{from:'QA',to:'NUEVO'});assert.equal(result.codigo,'NUEVO');assert.equal(result.nombre,'QA');assert.equal(result.observacion,'QA');assert.equal(result.precio,12345);assert.equal(result.componentes[0].codigo,'NUEVO');assert.deepEqual(result.overrides,{NUEVO:15000,OTRO:100});assert.equal(result.toba.productos[0].codigo,'NUEVO');assert.equal(value.codigo,'QA');
});
test('artículo existente permite guardar y quitar código de barras sin modificar su precio ni IVA',()=>withSystem(async h=>{
 await edit(h);assert.equal(h.$('#ar-cod').disabled,false);assert.equal(h.raw('#ar-barcode'),'0001234567890');h.$('#ar-barcode').value='0000000000007';await h.click('#ar-ok');assert.equal(h.data.tables.productos[0].metadata.codigoBarras,'0000000000007');assert.equal(h.data.tables.productos[0].metadata.ivaPct,10.5);assert.equal(h.data.tables.historial_precios.length,0);
 await h.reload();await edit(h);assert.equal(h.raw('#ar-barcode'),'0000000000007');h.$('#ar-barcode').value='';await h.click('#ar-ok');assert.equal(h.data.tables.productos[0].metadata.codigoBarras,'');
},seed));
test('código interno nuevo conserva stock, proveedor, listas, historial y carrito abierto',()=>withSystem(async h=>{
 await h.nav('pos');await scan(h,'#pos-search','0001234567890');await edit(h);h.$('#ar-cod').value='MAT-001';h.$('#ar-barcode').value='0000000000008';await h.click('#ar-ok');assert.ok(h.commits.at(-1).old_code==='QA');assert.equal(h.commits.at(-1).new_code,'MAT-001');
 assert.equal(h.data.tables.productos[0].codigo,'MAT-001');assert.equal(h.data.tables.stock_sucursal[0].producto_codigo,'MAT-001');assert.equal(h.data.tables.stock_sucursal[0].cantidad,20);assert.equal(h.data.tables.stock_sucursal[0].id,'["MAT-001","qa"]');assert.equal(h.data.tables.producto_proveedores[0].producto_codigo,'MAT-001');assert.equal(h.data.tables.listas_precios[0].overrides['MAT-001'],12345);assert.equal(h.data.tables.listas_precios[2].overrides['MAT-001'],15000);assert.equal(h.data.tables.historial_precios[0].metadata.detalles[0].codigo,'MAT-001');
 await h.nav('pos');await scan(h,'#pos-search','MAT-001');await h.change('#pos-cliente','cliente');await h.click('#pos-presupuesto');const item=h.data.tables.presupuesto_items[0];assert.equal(item.codigo,'MAT-001');assert.equal(item.cantidad,2);assert.equal(item.precio,12345);assert.equal(item.metadata.ivaPct,10.5);
 await h.reload();await edit(h,'MAT-001');assert.equal(h.raw('#ar-barcode'),'0000000000008');await h.click('#ar-ok');assert.equal(h.commits.at(-1).changes.stock_sucursal,undefined);
},data=>{seed(data);data.tables.historial_precios=[{id:'hp',fecha:'2026-10-15',productos:1,usuario:'QA',metadata:{origen:'QA',detalles:[{codigo:'QA',nombre:'Material QA',cambios:[{tipo:'precio',listaId:'pos',nombre:'Mostrador',precioAnterior:12000,precioNuevo:12345}]}]}}];}));
test('duplicados, códigos vacíos o inseguros se rechazan antes de escribir',()=>withSystem(async h=>{
 await edit(h);for(const [code,bar] of [['PED',''],['QA','0009876543210'],['QA','baja'],['',''],["QA'bad",'']]){h.$('#ar-cod').value=code;h.$('#ar-barcode').value=bar;await h.click('#ar-ok');assert.equal(h.commits.length,0);assert.ok(document.getElementById('ar-ok'));}
},seed));
test('buscar y escanear en mostrador agrega una unidad por Enter y excluye inactivos y encargos',()=>withSystem(async h=>{
 await h.nav('pos');await search(h,'#pos-search','0001234567890');assert.equal(document.querySelectorAll('.product-pick').length,1);await scan(h,'#pos-search','0001234567890');await scan(h,'#pos-search','qa');assert.equal(h.raw('#pos-search'),'');assert.equal(document.activeElement.id,'pos-search');
 await scan(h,'#pos-search','1111111111111');await scan(h,'#pos-search','0009876543210');h.$('#pos-search').value='';await h.change('#pos-cliente','cliente');await h.click('#pos-presupuesto');assert.equal(h.data.tables.presupuesto_items.length,1);assert.equal(h.data.tables.presupuesto_items[0].codigo,'QA');assert.equal(h.data.tables.presupuesto_items[0].cantidad,2);
},seed));
test('ventas por pedido busca y escanea su código de barras',()=>withSystem(async h=>{
 await h.nav('pedidos');await h.click('[data-pvtab="nuevo"]');await search(h,'#pv-search','0009876543210');assert.equal(document.querySelectorAll('.pv-pick').length,1);await scan(h,'#pv-search','0009876543210');await scan(h,'#pv-search','PED');assert.equal(h.raw('#pv-search'),'');assert.equal(document.querySelectorAll('.pv-qty').length,1);assert.equal(h.$('.pv-qty').value,'2');
},seed));
test('nuevo artículo guarda ambos identificadores como texto',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('#inv-nuevo');h.$('#ar-cod').value='0009';h.$('#ar-nom').value='Nuevo material';h.$('#ar-cat').value='Materiales';h.$('#ar-barcode').value='0000000000009';await h.click('#ar-ok');const p=h.data.tables.productos.find(p=>p.codigo==='0009');assert.equal(p.metadata.codigoBarras,'0000000000009');await h.reload();await edit(h,'0009');assert.equal(h.raw('#ar-cod'),'0009');assert.equal(h.raw('#ar-barcode'),'0000000000009');
},seed));
test('buscador del mostrador: varias palabras sin tildes, cantidad rápida, flechas y chips de categoría',()=>withSystem(async h=>{
 const {parseQuickQuantity}=createTsLoader()(root+'/packages/shared/src/product-identifiers.ts');
 assert.deepEqual(parseQuickQuantity('10*cemento'),{quantity:10,text:'cemento'});assert.deepEqual(parseQuickQuantity('2x4 madera'),{quantity:1,text:'2x4 madera'});
 assert.ok(matchesProduct({nombre:'Cemento Portland 50 kg'},'50 cemento'));assert.ok(matchesProduct({nombre:'Ladrillón'},'ladrillon'));assert.ok(!matchesProduct({nombre:'Cemento'},'cemento arena'));
 await h.nav('pos');assert.ok(document.querySelector('.pos-chip.active[data-cat="todas"]'));
 await search(h,'#pos-search','material');assert.equal(document.querySelectorAll('.product-pick').length,1);assert.ok(document.querySelector('.product-pick.pick-active'));
 await search(h,'#pos-search','3*material');assert.equal(h.$('.pick-qty').value,'3');
 const el=h.$('#pos-search');await el.onkeydown.call(el,{target:el,key:'Enter',preventDefault(){}});
 await h.click('.pos-chip[data-cat="Materiales"]');await h.click('.product-pick .pick-add');
 await h.change('#pos-cliente','cliente');await h.click('#pos-presupuesto');assert.equal(h.data.tables.presupuesto_items[0].cantidad,4);
},seed));

test('código interno automático de cinco dígitos y nº de catálogo del proveedor: se guarda, se busca y se ve en sus compras',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('#inv-nuevo');assert.equal(h.raw('#ar-cod'),'00043');assert.ok(h.$('#ar-cod').readOnly);
 h.$('#ar-nom').value='Cal hidratada';h.$('#ar-cat').value='Materiales';h.$('#ar-catalogo').value='CAT-778';h.$('#ar-prov').value='pv';await h.click('#ar-ok');
 const p=h.data.tables.productos.find(p=>p.codigo==='00043');assert.equal(p.metadata.codigoCatalogo,'CAT-778');
 await h.reload();await h.nav('inventario');await h.click('#inv-vista-detallada');h.enter('#inv-search','cat-778');await new Promise(r=>setTimeout(r,400));
 const filas=[...document.querySelectorAll('td.inv-article-cell')];assert.equal(filas.length,1);assert.match(filas[0].textContent,/00043 · Catálogo: CAT-778/);
 await h.nav('compras');await h.click('#oc-nueva');await h.change('#oc-proveedor','pv');await h.change('#oc-producto','00043');assert.match(document.querySelector('.oc-item').textContent,/Cat\. CAT-778/);
 await h.change('#oc-proveedor','otro');h.$('#oc-otro').value='cal';await h.$('#oc-otro').oninput({target:h.$('#oc-otro')});await h.click('[data-oc-otro="00043"]');assert.doesNotMatch(document.querySelector('.oc-item').textContent,/Cat\./);
},data=>{const t=data.tables;t.sucursales=[{id:'qa',nombre:'QA',activa:true}];t.categorias=[{id:'Materiales',nombre:'Materiales'}];t.productos=[{codigo:'0042',nombre:'Arena',categoria:'Materiales',unidad:'Bolsa',costo:1,estado:'activo',metadata:{}}];t.proveedores=[{id:'pv',nombre:'Calera',rubros:[]},{id:'otro',nombre:'Otro',rubros:[]}];}));
