import test from 'node:test';import assert from 'node:assert/strict';import {withSystem} from './helpers/system-harness.mjs';
const codes=['A','B'];
function seed(data){const t=data.tables;t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];t.categorias=[{nombre:'Materiales'}];
 t.productos=codes.map(c=>({codigo:c,nombre:'Producto '+c,categoria:'Materiales',unidad:'Unidad',costo:100,estado:'activo',publicado:false,por_encargo:false,metadata:{ivaPct:21}}));
 t.stock_sucursal=codes.map(c=>({id:JSON.stringify([c,'qa']),producto_codigo:c,sucursal:'qa',cantidad:0}));
 t.proveedores=[{id:'prov',nombre:'Proveedor QA',activo:true}];
 t.producto_proveedores=codes.map(c=>({id:'rel-'+c,producto_codigo:c,proveedor_id:'prov',costo:100,principal:true}));}
test('el flete de la compra se reparte en partes iguales entre las unidades y se guarda en la orden',()=>withSystem(async h=>{
 await h.nav('compras');await h.click('#oc-nueva');await h.change('#oc-proveedor','prov');await h.change('#oc-producto','A');await h.change('#oc-producto','B');
 // 2 productos x 10 unidades = 20 unidades; 40 de flete = 2 por unidad.
 await h.change('#oc-flete','40');
 const text=h.$('.modal').textContent;assert.match(text,/flete/i);assert.ok(text.includes('2 por unidad')||text.includes('$ 2 por unidad'),text.slice(-600));
 await h.click('#oc-confirmar');
 const orden=h.data.tables.ordenes_compra[0];assert.equal(orden.pago.flete,40);
}, seed));
// 23/12/2026: el flete también puede ser un porcentaje de la compra.
test('flete en porcentaje: se calcula sobre el neto, cambia con las cantidades y cada artículo suma ese porcentaje a su costo',()=>withSystem(async h=>{
 await h.nav('compras');await h.click('#oc-nueva');await h.change('#oc-proveedor','prov');await h.change('#oc-producto','A');await h.change('#oc-producto','B');
 await h.change('#oc-flete','40');await h.change('#oc-flete-modo','pct');assert.equal(document.querySelector('#oc-flete'),null);
 await h.change('#oc-flete-pct','7.5');
 // A: 10 × 100 + B: 10 × 1000 = 11.000 de neto → 825 de flete.
 assert.match(h.$('.modal').textContent,/825/);assert.match(h.$('.modal').textContent,/107,5/);assert.match(h.$('.modal').textContent,/1\.075/);
 await h.change('.oc-item-qty[data-idx="0"]','20');assert.match(h.$('.modal').textContent,/\$\s*900/);
 await h.change('#oc-flete-pct','130');assert.equal(h.$('#oc-flete-pct').value,'7.5');
 const llego=h.$('#oc-llego');llego.checked=true;await llego.onchange.call(llego,{target:llego});await h.click('#oc-confirmar');
 const o=h.data.tables.ordenes_compra[0];assert.equal(o.pago.fleteModo,'pct');assert.equal(o.pago.fletePct,7.5);assert.equal(o.pago.flete,undefined);
 assert.deepEqual(h.data.tables.movimientos_stock.map(m=>[m.codigo,m.metadata?.costoUnit??m.costo_unit]),[['A',107.5],['B',1075]]);
 // La deuda con el proveedor no incluye el flete, igual que con monto fijo.
 assert.equal(h.data.tables.movimientos_proveedor[0].neto,12000);
 await h.nav('compras');await h.change('#oc-filtro','recibida');await h.click('.oc-ver');assert.match(h.$('#oc-flete-detalle').textContent,/7,5% de la compra = \$\s*900/);
}, data=>{seed(data);data.tables.productos[1].costo=1000;data.tables.producto_proveedores[1].costo=1000;}));
test('si se prueba con porcentaje y se vuelve a monto fijo, se guarda solo el monto',()=>withSystem(async h=>{
 await h.nav('compras');await h.click('#oc-nueva');await h.change('#oc-proveedor','prov');await h.change('#oc-producto','A');
 await h.change('#oc-flete-modo','pct');await h.change('#oc-flete-pct','5');await h.change('#oc-flete-modo','monto');await h.change('#oc-flete','30');await h.click('#oc-confirmar');
 const p=h.data.tables.ordenes_compra[0].pago;assert.equal(p.flete,30);assert.equal(p.fleteModo,undefined);assert.equal(p.fletePct,undefined);
}, seed));
