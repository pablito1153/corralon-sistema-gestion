import test from 'node:test';import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
const {parseCsv,parseAmount,planProductImport,planClientImport,planSupplierImport,importTemplate}=createTsLoader()(root+'/packages/shared/src/csv-import.ts');
test('parseCsv detecta separador, comillas y BOM',()=>{
 assert.deepEqual(parseCsv('﻿a;b;c\r\n1;"x;y";3\n'),[['a','b','c'],['1','x;y','3']]);
 assert.deepEqual(parseCsv('a,b\n"1 ""q""",2'),[['a','b'],['1 "q"','2']]);
 assert.deepEqual(parseCsv('a\tb\n1\t2\n\n'),[['a','b'],['1','2']]);
});
test('parseAmount entiende formatos argentinos y rechaza basura',()=>{
 assert.equal(parseAmount('1.234,56'),1234.56);assert.equal(parseAmount('$ 12.800'),12800);assert.equal(parseAmount('1234.5'),1234.5);
 assert.equal(parseAmount('10,5'),10.5);assert.equal(parseAmount('1,234.50'),1234.5);assert.equal(parseAmount('21%'),21);
 assert.equal(parseAmount('abc'),null);assert.equal(parseAmount(''),null);
});
const context={productos:[{codigo:'EXI',codigoBarras:'0001'}],unidades:['Unidad','Bolsa'],proveedores:[{id:'p1',nombre:'Mi Proveedor'}]};
test('importación de artículos: altas, actualizaciones y errores por fila',()=>{
 const plan=planProductImport([
  'Código;Descripción;Categoría;U.M.;Costo;Precio venta;IVA;Stock mínimo;Stock;Código de barras;Proveedor',
  'NUE-1;Cemento;Cementos;bolsa;"9.500,50";12800;21;20;100;0007790;mi proveedor',
  'EXI;;;;10.000;;;;50;;',
  'NUE-1;Duplicado;Cementos;Bolsa;1;;21;;;;',
  ';Sin código;Cementos;Bolsa;1;;21;;;;',
  'NUE-2;Mal IVA;Cementos;Bolsa;1;;19;;;;',
  'NUE-3;Unidad rara;Cementos;Kilo;1;;21;;;;',
  'NUE-4;Prov raro;Cementos;Bolsa;1;;21;;;;Otro',
  'NUE-5;Barras repetidas;Cementos;Bolsa;1;;21;;;0001;',
 ].join('\n'),context);
 assert.equal(plan.create,2);assert.equal(plan.update,1);assert.equal(plan.errors,5);
 const [alta,edit]=plan.rows;
 assert.deepEqual({c:alta.data.codigo,u:alta.data.unidad,costo:alta.data.costo,precio:alta.data.precio,iva:alta.data.ivaPct,min:alta.data.stockMinimo,stock:alta.data.stock,bar:alta.data.codigoBarras,prov:alta.data.proveedorId},
  {c:'NUE-1',u:'Bolsa',costo:9500.5,precio:12800,iva:21,min:20,stock:100,bar:'0007790',prov:'p1'});
 assert.equal(edit.action,'update');assert.equal(edit.data.costo,10000);assert.equal(edit.data.stock,undefined,'el stock de un artículo existente no se toca desde la importación');
 assert.equal(edit.data.nombre,undefined);
 assert.match(plan.rows[2].errors[0],/repetido/);assert.equal(plan.rows[3].data.codigo,'00001','sin código, lo asigna el sistema');
 assert.match(plan.rows[4].errors[0],/IVA/);assert.match(plan.rows[5].errors[0],/unidad/);assert.match(plan.rows[6].errors[0],/proveedor/);assert.match(plan.rows[7].errors[0],/barras/);
});
test('importación sin columna de código: numera sola, no pisa los códigos del archivo ni repite artículos, y lee el nº de catálogo',()=>{
 const ctx={...context,productos:[{codigo:'00007',nombre:'Arena fina'}]};
 const p=planProductImport('nombre;categoria;Nº de catálogo\nCal;Cales;A-45\nYeso;Cales;\nARENA FINA;Áridos;\ncal;Cales;',ctx);
 assert.deepEqual(p.rows.map(r=>r.action),['create','create','error','error']);assert.deepEqual(p.rows.slice(0,2).map(r=>[r.data.codigo,r.data.codigoCatalogo]),[['00008','A-45'],['00009',undefined]]);
 assert.deepEqual(planProductImport('codigo;nombre;categoria\n;Cal;Cales\n00008;Yeso;Cales',ctx).rows.map(r=>r.data.codigo),['00009','00008']);
});
test('importación: un artículo nuevo sin columna de IVA entra con 0%, igual que el alta manual',()=>{
 assert.equal(planProductImport('nombre;categoria\nCal;Cales',context).rows[0].data.ivaPct,0);
});
test('importación de artículos exige la columna código o nombre',()=>{
 const plan=planProductImport('categoria;costo\nA;1',context);assert.deepEqual(plan.missingColumns,['codigo']);assert.equal(plan.rows.length,0);
});
test('importación de clientes: reconoce existentes por CUIT o nombre y respeta el permiso de límite',()=>{
 const existing=[{id:'c1',nombre:'Juan Pérez',dni:'20-12345678-9'},{id:'c2',nombre:'Ana Gómez',dni:''}];
 const text='Cliente;CUIT;Teléfono;Límite\nJuan P.;20123456789;111;5000\nANA GOMEZ;;222;100\nNuevo;;333;x\nNuevo 2;;444;1.000';
 const plan=planClientImport(text,existing,false);
 assert.equal(plan.rows[0].data.id,'c1');assert.equal(plan.rows[0].action,'update');
 assert.equal(plan.rows[1].data.id,'c2');assert.equal(plan.rows[2].action,'error');assert.equal(plan.rows[3].action,'create');
 assert.equal(plan.rows[0].data.limiteCredito,undefined);
 assert.equal(planClientImport(text,existing,true).rows[0].data.limiteCredito,5000);
});
test('importación de proveedores: rubros y plazo',()=>{
 const plan=planSupplierImport('Proveedor;Rubros;Plazo (días)\nMi Proveedor;Cal, Cemento;30\nNuevo;;-3\nNuevo;;',[{id:'p1',nombre:'Mi proveedor'}]);
 assert.equal(plan.rows[0].action,'update');assert.deepEqual(plan.rows[0].data.rubros,['Cal','Cemento']);assert.equal(plan.rows[0].data.plazoDias,undefined,'el plazo no es del proveedor');
 assert.equal(plan.rows[1].action,'error');assert.equal(plan.errors,2);
});
test('las planillas de ejemplo se leen sin errores con su propio lector',()=>{
 assert.equal(planProductImport(importTemplate('productos'),{...context,proveedores:[{id:'p',nombre:'Mi proveedor'}],unidades:['Bolsa']}).errors,0);
 assert.equal(planClientImport(importTemplate('clientes'),[],true).errors,0);
 assert.equal(planSupplierImport(importTemplate('proveedores'),[]).errors,0);
});
