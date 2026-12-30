import test from 'node:test';import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
const {countableProducts,stockCountChanges,stockCountValue,stockCountSheet,readStockCountFile}=createTsLoader()(root+'/packages/shared/src/stock-count.ts');
const products=[
 {codigo:'A',nombre:'Cemento',unidad:'Bolsa',costo:100,stock:{s1:10,s2:3}},
 {codigo:'B',nombre:'Cal',costo:50,stock:{s1:5}},
 {codigo:'C',nombre:'Hierro',costo:10,stock:{s1:0}},
 {codigo:'D',nombre:'Por encargo',porEncargo:true,stock:{s1:0}},
 {codigo:'E',nombre:'Inactivo',estado:'inactivo',stock:{s1:4}}
];
test('solo se cuentan artículos activos y de stock',()=>{assert.deepEqual(countableProducts(products).map(p=>p.codigo),['A','B','C']);});
test('las diferencias ignoran lo no contado y lo que coincide',()=>{
 const changes=stockCountChanges(products,{A:8,B:5,C:null},'s1');
 assert.deepEqual(changes.map(c=>[c.codigo,c.antes,c.contado,c.diferencia]),[['A',10,8,-2]]);
 assert.deepEqual(stockCountChanges(products,{A:12.5,C:2},'s1').map(c=>c.diferencia),[2.5,2]);
 assert.deepEqual(stockCountChanges(products,{A:-1},'s1'),[]);
 assert.equal(stockCountChanges(products,{B:7},'s2')[0].antes,0,'una sucursal sin registro cuenta como cero');
});
test('el valor de las diferencias separa sobrante y faltante',()=>{
 const value=stockCountValue(stockCountChanges(products,{A:8,C:3},'s1'));
 assert.deepEqual(value,{sobrante:30,faltante:-200,neto:-170});
});
test('la planilla avisa lo cobrado sin entregar y se sigue leyendo',()=>{
 const sheet=stockCountSheet(countableProducts(products),'s1',{A:3});
 assert.match(sheet,/"cobrado sin entregar \(no contar\)";"contado"/);assert.match(sheet,/"Cemento";"Bolsa";"10";"3";""/);
 assert.deepEqual(readStockCountFile(sheet.replace('"10";"3";""','"10";"3";"9"')).counts,{A:9});
});
test('la planilla se lee de vuelta con su propio lector',()=>{
 const sheet=stockCountSheet(countableProducts(products),'s1').replace('"Cemento";"Bolsa";"10";""','"Cemento";"Bolsa";"10";"8,5"');
 const {counts,errors}=readStockCountFile(sheet);assert.deepEqual(counts,{A:8.5});assert.deepEqual(errors,[]);
 assert.equal(readStockCountFile('codigo;contado\nA;abc').errors.length,1);
 assert.equal(readStockCountFile('x;y\n1;2').errors.length,1);
});
