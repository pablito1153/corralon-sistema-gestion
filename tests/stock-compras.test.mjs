import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';
function seed(data){const t=data.tables;t.sucursales=[{id:'a',nombre:'Central',activa:true},{id:'b',nombre:'Depósito',activa:true}];t.categorias=[{nombre:'Materiales'}];
 t.proveedores=[{id:'prov',nombre:'Proveedor QA',activo:true,modalidades:['Cuenta corriente'],plazo_dias:15}];
 t.productos=[{codigo:'0001',nombre:'Arena suelta',categoria:'Materiales',unidad:'Unidad',costo:100,estado:'activo',metadata:{ivaPct:21}}];
 t.stock_sucursal=['a','b'].map(s=>({id:JSON.stringify(['0001',s]),producto_codigo:'0001',sucursal:s,cantidad:5}));}
const stock=(h,c,s)=>Number(h.data.tables.stock_sucursal.find(r=>r.producto_codigo===c&&r.sucursal===s)?.cantidad||0);
async function datos(h,codigo,nombre){h.$('#ar-cod').value=codigo;h.$('#ar-nom').value=nombre;h.$('#ar-costo').value='200';await h.change('#ar-cat-sel','Materiales');}

test('el alta de un artículo carga su stock actual en la sucursal elegida, en un guardado aparte',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click([...document.querySelectorAll('#content button')].find(b=>/nuevo artículo|\+ artículo/i.test(b.textContent)));
 await datos(h,'0002','Cemento');h.$('#ar-stock').value='2.5';await h.click('#ar-ok');assert.equal(h.commits.length,0);
 h.$('#ar-stock').value='30';h.$('#ar-stock-suc').value='b';await h.click('#ar-ok');
 assert.equal(stock(h,'0002','b'),30);assert.equal(stock(h,'0002','a'),0);
 const m=h.data.tables.movimientos_stock;assert.equal(m.length,1);assert.equal(m[0].observacion,'Stock inicial (alta del artículo)');
 // El servidor no acepta artículo y movimiento de stock en la misma operación.
 assert.ok(!h.commits.some(c=>c.changes.productos&&c.changes.movimientos_stock));
 assert.equal(h.commits.at(-1).operation,'stock.adjust');
},seed));
test('compra de un artículo sin asociar cuya mercadería ya llegó: deja deuda y stock',()=>withSystem(async h=>{
 await h.nav('compras');await h.click('#oc-nueva');await h.change('#oc-proveedor','prov');
 h.$('#oc-otro').value='arena';h.$('#oc-otro').oninput();await h.click('[data-oc-otro="0001"]');
 h.$('#oc-llego').checked=true;h.$('#oc-llego').onchange({target:h.$('#oc-llego')});
 h.$('#oc-factura').value='A 0001-00000009';h.$('#oc-factura').oninput({target:h.$('#oc-factura')});
 await h.change('#oc-iva','21');await h.click('#oc-confirmar');
 const t=h.data.tables;assert.equal(t.ordenes_compra[0].estado,'recibida');assert.equal(stock(h,'0001','a')+stock(h,'0001','b'),20);
 const f=t.movimientos_proveedor;assert.equal(f.length,1);assert.equal(f[0].provisoria,false);assert.equal(f[0].comprobante,'A 0001-00000009');assert.equal(Number(f[0].total),1210);
 assert.deepEqual(h.commits.map(c=>c.operation),['purchase.edit','purchase.receive']);
},seed));
test('sin marcar «ya llegó», la compra queda pendiente y el stock no cambia',()=>withSystem(async h=>{
 await h.nav('compras');await h.click('#oc-nueva');await h.change('#oc-proveedor','prov');
 h.$('#oc-otro').value='0001';h.$('#oc-otro').oninput();await h.click('[data-oc-otro="0001"]');await h.click('#oc-confirmar');
 assert.equal(h.data.tables.ordenes_compra[0].estado,'enviada');assert.equal(stock(h,'0001','a'),5);assert.equal(h.data.tables.movimientos_stock.length,0);
},seed));
test('desde la compra se crea un artículo nuevo y vuelve a la compra con ese renglón',()=>withSystem(async h=>{
 await h.nav('compras');await h.click('#oc-nueva');await h.change('#oc-proveedor','prov');
 h.$('#oc-otro').value='arena';h.$('#oc-otro').oninput();await h.click('[data-oc-otro="0001"]');
 await h.click('#oc-articulo-nuevo');assert.ok(!document.querySelector('#ar-stock'),'el stock lo carga la compra');assert.equal(h.$('#ar-prov').value,'prov');
 await datos(h,'0003','Cal');await h.click('#ar-ok');
 assert.match(h.$('#oc-items-list').textContent,/Arena suelta/);assert.match(h.$('#oc-items-list').textContent,/Cal/);
 await h.click('#oc-confirmar');assert.deepEqual(h.data.tables.orden_compra_items.map(i=>i.codigo),['0001','0003']);
},seed));
