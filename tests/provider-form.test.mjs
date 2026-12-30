import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

function seed(data,{proveedores=[]}={}){
 data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 data.tables.proveedores=proveedores;
}
const campo=(id,valor)=>{const e=document.getElementById(id);e.value=valor;e.dispatchEvent(new window.Event('input',{bubbles:true}));};

test('se puede dar de alta un proveedor desde Proveedores y no pide plazo ni forma de pago (son de cada factura)',()=>withSystem(async h=>{
 await h.nav('proveedores');assert.match(document.getElementById('content').textContent,/Todavía no hay proveedores cargados/);
 await h.click('#prov-nuevo');
 campo('pvf-nombre','Corralón Proveedor QA');campo('pvf-cuit','30-11111111-1');campo('pvf-contacto','Ana');campo('pvf-tel','3511112222');
 campo('pvf-rubros','Obra gruesa, Ferretería');
 assert.equal(document.getElementById('pvf-plazo'),null);assert.equal(document.querySelector('.pvf-mod'),null);
 await h.click('#pvf-ok');
 const fila=h.data.tables.proveedores[0];
 assert.equal(fila.nombre,'Corralón Proveedor QA');assert.equal(fila.cuit,'30-11111111-1');
 assert.deepEqual(fila.rubros,['Obra gruesa','Ferretería']);assert.match(fila.id,/^prov_/);
 assert.deepEqual(Object.keys(h.commits.at(-1).changes),['proveedores']);
 assert.match(document.getElementById('content').textContent,/Corralón Proveedor QA/);
},seed));

test('el alta exige nombre, y rechaza duplicados',()=>withSystem(async h=>{
 await h.nav('proveedores');await h.click('#prov-nuevo');const escrituras=h.commits.length;
 await h.click('#pvf-ok');assert.equal(h.data.tables.proveedores.length,1);
 campo('pvf-nombre','  existente QA ');await h.click('#pvf-ok');assert.equal(h.commits.length,escrituras);
 assert.equal(h.data.tables.proveedores.length,1);
},data=>seed(data,{proveedores:[{id:'prov_1',nombre:'Existente QA',cuit:'',contacto:'',telefono:'',email:'',rubros:[],notas:'',condicion_iva:'IVA por artículo',plazo_dias:0,modalidades:['Efectivo']}]})));

test('desde la ficha se editan los datos del proveedor',()=>withSystem(async h=>{
 await h.nav('proveedores');await h.click([...document.querySelectorAll('#content button')].find(b=>b.textContent.includes('Estado de cuenta')));
 await h.click('#prov-editar');assert.equal(document.getElementById('pvf-nombre').value,'Existente QA');
 campo('pvf-tel','3512223333');await h.click('#pvf-ok');
 const fila=h.data.tables.proveedores[0];assert.equal(fila.telefono,'3512223333');assert.equal(h.data.tables.proveedores.length,1);
},data=>seed(data,{proveedores:[{id:'prov_1',nombre:'Existente QA',cuit:'',contacto:'',telefono:'',email:'',rubros:[],notas:'',condicion_iva:'IVA por artículo',plazo_dias:0,modalidades:['Efectivo']}]})));

test('un artículo sin rubro toma el de otro artículo de su misma categoría y no queda en Varios',()=>withSystem(async h=>{
 await h.nav('inventario');
 const filas=[...document.querySelectorAll('#content tbody tr')].map(r=>r.textContent.replace(/\s+/g,' '));
 assert.equal(filas.length,2);assert.ok(filas.every(f=>f.includes('Obra gruesa › Cementos')),filas.join(' || '));
 assert.ok(!filas.some(f=>f.includes('Varios')));
},data=>{
 seed(data);
 data.tables.productos=[
  {codigo:'0001',nombre:'Cemento con rubro',categoria:'Cementos',metadata:{rubro:'Obra gruesa'},unidad:'Bolsa',costo:1,estado:'activo'},
  {codigo:'0002',nombre:'Cemento sin rubro',categoria:'Cementos',metadata:{},unidad:'Bolsa',costo:1,estado:'activo'}];
}));
