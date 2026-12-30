import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createTsLoader,root} from './helpers/load-ts.mjs';

const load=createTsLoader();
const shared=load(root+'/packages/shared/src/material-calculator.ts');
const catalog=load(root+'/apps/catalogo/src/lib/calculator.ts');

test('el catálogo y el punto de venta usan la misma cuenta de materiales',()=>{
 assert.equal(catalog.calculateMaterials,shared.calculateMaterials);
 const runtime=fs.readFileSync(root+'/apps/sistema/src/engine/runtime.ts','utf8');
 assert.match(runtime,/from '@peuser\/shared\/material-calculator'/);
});

test('el punto de venta ofrece la calculadora como consulta, sin tocar la venta',()=>{
 const runtime=fs.readFileSync(root+'/apps/sistema/src/engine/runtime.ts','utf8');
 const start=runtime.indexOf('function posCalculadoraMateriales');
 const body=runtime.slice(start,runtime.indexOf('\nfunction ',start+10));
 assert.ok(runtime.includes('posCalculadoraMateriales());'),'falta el botón en el punto de venta');
 assert.ok(!/posCart|saveState|state\./.test(body),'la calculadora no debe leer ni modificar la venta');
});

test('cada trabajo calcula cantidades enteras de material y rechaza datos inválidos',()=>{
 const pared=shared.calculateMaterials({mode:'pared',area:10});
 assert.equal(pared.items[0].cantidad,Math.ceil(10*60*1.05));
 const contrapiso=shared.calculateMaterials({mode:'contrapiso',area:20,thickness:10});
 assert.ok(contrapiso.items.every(item=>Number.isInteger(item.cantidad)&&item.cantidad>0));
 const pintura=shared.calculateMaterials({mode:'pintura',area:100,coats:2,rate:10,packSize:20});
 assert.equal(pintura.items[0].cantidad,1);
 assert.throws(()=>shared.calculateMaterials({mode:'piso',area:0}),/superficie/);
});
