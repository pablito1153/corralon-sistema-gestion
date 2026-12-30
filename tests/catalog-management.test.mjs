import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
const load=createTsLoader({'./supabase':{getSupabase:()=>null}});
const {applyCatalogEdits,catalogImageError}=load(root+'/packages/shared/src/catalog-management.ts');
test('la publicación masiva modifica solo las fichas elegidas y conserva el inventario',()=>{
 const snapshot={revision:5,data:{productos:[{codigo:'1',nombre:'Cemento',publicado:true,costo:500,stock:{central:10}},{codigo:'2',nombre:'Arena',publicado:false}],usuarios:[],clientes:[{id:'cliente'}]}};
 const edited=applyCatalogEdits(snapshot,[{codigo:'1',publicado:false,descripcion:'  Descripción pública  ',destacado:true,costo:0}]);
 assert.equal(edited.productos[0].publicado,false);assert.equal(edited.productos[0].descripcion,'Descripción pública');assert.equal(edited.productos[0].destacado,true);
 assert.equal(edited.productos[0].costo,500);assert.deepEqual(edited.productos[0].stock,{central:10});assert.equal(edited.productos[1],snapshot.data.productos[1]);assert.equal(edited.clientes,snapshot.data.clientes);
 assert.equal(snapshot.data.productos[0].publicado,true);
});
test('la foto de la ficha web solo acepta direcciones https sin espacios ni comillas',()=>{
 const snapshot={revision:1,data:{productos:[{codigo:'1',nombre:'Cemento',publicado:true}]}};
 assert.equal(applyCatalogEdits(snapshot,[{codigo:'1',imagen:'  https://images.example.com/a.jpg?w=900&q=80 '}]).productos[0].imagen,'https://images.example.com/a.jpg?w=900&q=80');
 assert.equal(applyCatalogEdits(snapshot,[{codigo:'1',imagen:''}]).productos[0].imagen,'');
 for(const bad of ['http://a.com/x.jpg','javascript:alert(1)','https://a.com/x y.jpg','https://a.com/"onerror=x','data:image/png;base64,AA']){assert.ok(catalogImageError(bad),bad);assert.throws(()=>applyCatalogEdits(snapshot,[{codigo:'1',imagen:bad}]));}
});
