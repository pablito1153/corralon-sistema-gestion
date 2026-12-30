import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';
function seed(data){
 const t=data.tables;t.sucursales=[{id:'qa',nombre:'Central',activa:true}];t.categorias=[{nombre:'Materiales'}];
 t.productos=[
  {codigo:'A',nombre:'Cemento',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:false},
  {codigo:'B',nombre:'Cal',categoria:'Materiales',unidad:'Unidad',costo:500,estado:'activo',por_encargo:false}
 ];
 t.stock_sucursal=t.productos.map(p=>({id:JSON.stringify([p.codigo,'qa']),producto_codigo:p.codigo,sucursal:'qa',cantidad:p.codigo==='A'?10:4}));
 t.proveedores=[{id:'pr',nombre:'Proveedor QA',modalidades:['Cuenta corriente'],rubros:[],plazo_dias:0,contacto:'',telefono:'',email:'',cuit:'',notas:'',condicion_iva:'IVA por artículo',activo:true}];
 t.producto_proveedores=t.productos.map(p=>({id:JSON.stringify([p.codigo,0]),producto_codigo:p.codigo,orden:0,proveedor_id:'pr',principal:true,costo:p.costo}));
 t.listas_precios=[{id:'pos',nombre:'Mostrador',margen_pct:20,overrides:{B:900}},{id:'pedidos',nombre:'Pedidos',margen_pct:70,overrides:{}}];
}
const lastChange=h=>h.commits.at(-1).changes;
const pick=async(selector,csv,name='datos.csv')=>{const input=document.querySelector(selector);Object.defineProperty(input,'files',{value:[{name,text:async()=>csv}],configurable:true});await input.onchange.call(input,{target:input});};
test('importar artículos muestra la vista previa, crea los nuevos y actualiza los existentes',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('#inv-importar');
 assert.equal(document.getElementById('imp-ok').disabled,true);
 await pick('#imp-archivo','codigo;nombre;categoria;unidad;costo;precio;stock\nNUE;Arena;Áridos;Unidad;300;450;25\nA;;;;1100;;\nMAL;;;Unidad;x;;\n');
 assert.match(document.getElementById('imp-preview').textContent,/1 nuevos.*1 a actualizar.*1 con errores/);
 await h.click('#imp-ok');
 // Dos guardados: el servidor no acepta crear artículos y mover stock en la misma operación.
 const c=h.commits.at(-2).changes,movimiento=lastChange(h);assert.equal(c.movimientos_stock,undefined);assert.equal(movimiento.productos,undefined);assert.equal(h.commits.at(-1).operation,'stock.adjust');
 const nuevo=c.productos.upsert.find(p=>p.codigo==='NUE');assert.ok(nuevo);assert.equal(nuevo.nombre,'Arena');assert.equal(nuevo.publicado,false);
 assert.equal(c.productos.upsert.find(p=>p.codigo==='A').costo,1100);
 assert.equal(movimiento.stock_sucursal.upsert.find(r=>r.producto_codigo==='NUE').cantidad,25);
 assert.equal(movimiento.movimientos_stock.upsert[0].tipo,'ingreso');
 assert.equal(h.data.tables.listas_precios.find(l=>l.id==='pos').overrides.NUE,450);
 assert.equal(h.data.tables.productos.find(p=>p.codigo==='MAL'),undefined);
},seed));
test('importar clientes y proveedores desde sus pantallas',()=>withSystem(async h=>{
 await h.nav('clientes');await h.click('#cli-importar');
 await pick('#imp-archivo','nombre;dni;telefono\nAna Gómez;27-1-3;111\n');await h.click('#imp-ok');
 assert.equal(h.data.tables.clientes.filter(c=>c.nombre==='Ana Gómez').length,1);
 await h.nav('proveedores');await h.click('#prov-importar');
 await pick('#imp-archivo','nombre;plazo\nCementera;45\n');await h.click('#imp-ok');
 assert.ok(h.data.tables.proveedores.find(p=>p.nombre==='Cementera'));
},seed));
test('toma de inventario ajusta solo lo contado y deja el movimiento con motivo',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('#inv-toma');
 const a=document.querySelector('.ti-cont[data-codigo="A"]');a.value='7';await a.oninput.call(a,{});
 assert.match(document.getElementById('ti-resumen').textContent,/1 diferencia/);
 await h.click('#ti-ok');
 const c=lastChange(h);
 assert.equal(c.stock_sucursal.upsert.length,1);assert.equal(c.stock_sucursal.upsert[0].cantidad,7);
 assert.equal(c.movimientos_stock.upsert[0].tipo,'ajuste');assert.equal(c.movimientos_stock.upsert[0].cantidad,-3);
 assert.match(c.movimientos_stock.upsert[0].observacion,/Toma de inventario/);
},seed));
test('el aumento masivo también mueve los precios fijados a mano',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('#inv-precios');
 assert.match(document.getElementById('pc-prev').textContent,/2 artículo/);
 h.$('#pc-pct').value='10';await h.click('#pc-ok');
 assert.equal(h.data.tables.listas_precios.find(l=>l.id==='pos').overrides.B,990);
 assert.equal(h.data.tables.productos.find(p=>p.codigo==='A').costo,1100);
},seed));
test('el aumento masivo deja el precio fijado intacto si se destilda la opción',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('#inv-precios');
 h.$('#pc-manual').checked=false;h.$('#pc-pct').value='10';await h.click('#pc-ok');
 assert.equal(h.data.tables.listas_precios.find(l=>l.id==='pos').overrides.B,900);
},seed));
test('cambiar la contraseña propia exige la actual y una nueva válida',()=>withSystem(async h=>{
 await h.click('#btn-password');
 h.$('#pw-actual').value='vieja';h.$('#pw-nueva').value='corta';h.$('#pw-repetir').value='corta';await h.click('#pw-ok');
 assert.ok(document.getElementById('pw-ok'),'el modal sigue abierto con una contraseña demasiado corta');
},seed));
