import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
const load=createTsLoader(),catalog=load(root+'/apps/catalogo/src/lib/catalog.ts'),calculator=load(root+'/apps/catalogo/src/lib/calculator.ts');
const categories=[{id:'rubro-qa',nombre:'Áridos QA'}];
const products=[{codigo:'QA-1',nombre:'Arena QA',categoria:'rubro-qa',unidad:'m³',descripcion:'Material QA',visible:true,destacado:true,disponibilidad:'stock'},{codigo:'QA-2',nombre:'Piedra QA',categoria:'rubro-qa',unidad:'m³',descripcion:'',visible:false,destacado:false,disponibilidad:'stock'},{codigo:'QA-3',nombre:'Árido especial QA',categoria:'rubro-qa',unidad:'m³',descripcion:'',visible:true,destacado:false,disponibilidad:'encargo'}];
const filters={query:'',category:'',availability:'all',sort:'featured'};
test('la búsqueda y los filtros trabajan con productos cargados, sin exigir códigos de la demo',()=>{
 assert.deepEqual(catalog.filterProducts([],[],filters),[]);assert.equal(catalog.filterProducts(products,categories,{...filters,query:'arido'}).length,2);assert.equal(catalog.filterProducts(products,categories,{...filters,availability:'encargo'})[0].codigo,'QA-3');assert.equal(catalog.filterProducts(products,categories,filters).some(p=>p.codigo==='QA-2'),false);
});
test('la lista descarta valores corruptos y conserva cantidades válidas',()=>{
 assert.deepEqual(catalog.parseQuote('not-json'),[]);assert.deepEqual(catalog.parseQuote(JSON.stringify([{codigo:'QA-1',cantidad:2},{codigo:'QA-2',cantidad:-1},{codigo:'QA-1',cantidad:3}])),[{codigo:'QA-1',cantidad:3}]);
});
test('el enlace usa el teléfono configurado y la consulta conserva saltos de línea',()=>{
 const text=catalog.quoteText([{codigo:'QA-1',cantidad:1},{codigo:'QA-3',cantidad:2}],products);assert.ok(text.includes('\n'));assert.ok(catalog.whatsappUrl(text,'543856000000').includes(encodeURIComponent(text)));assert.equal(catalog.whatsappUrl(text),'/#contacto');
});
test('las cuatro estimaciones usan rendimientos explícitos sin códigos ficticios',()=>{
 const slab=calculator.calculateMaterials({mode:'contrapiso',area:30,thickness:10});assert.equal(slab.items[0].cantidad,21);assert.equal(slab.items[1].cantidad,1.5);assert.equal(slab.items.some(item=>'codigo'in item),false);
 assert.equal(calculator.calculateMaterials({mode:'pared',area:10,rate:45}).items[0].cantidad,473);
 assert.equal(calculator.calculateMaterials({mode:'piso',area:20,rate:2,waste:10}).items[0].cantidad,11);
 const paint=calculator.calculateMaterials({mode:'pintura',area:75,rate:8,coats:3,packSize:20});assert.equal(paint.items[0].cantidad,2);assert.equal(paint.items[0].nota,'28,2 litros estimados');assert.equal(slab.summary,'30 m² · 10 cm de espesor · 3 m³');
});
test('la calculadora rechaza dimensiones y rendimientos inválidos',()=>{
 for(const input of [{mode:'contrapiso',area:0},{mode:'pared',area:10,rate:0},{mode:'piso',area:10,waste:-1},{mode:'pintura',area:10,coats:0},{mode:'pintura',area:10,packSize:0}])assert.throws(()=>calculator.calculateMaterials(input));
});
