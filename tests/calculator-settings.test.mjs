import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createTsLoader,root} from './helpers/load-ts.mjs';

const shared=createTsLoader()(root+'/packages/shared/src/material-calculator.ts');
const categories=[{id:'c1',nombre:'Cementos'},{id:'c2',nombre:'Pinturas'},{id:'c3',nombre:'Hierros'}];
const make=(codigo,nombre,categoria,presentacion='')=>({codigo,nombre,categoria,presentacion,unidad:'Unidad',visible:true,imagen:'',descripcion:'',usos:'',observaciones:''});
const products=[make('P1','Cemento Portland 50 kg','c1'),make('P2','Látex interior','c2'),make('P3','Hierro del 8','c3')];
const render=(calculadoras,product)=>{
 const load=createTsLoader({'next/link':({children,...props})=>React.createElement('a',props,children),'./catalog-context':{useCatalog:()=>({categories,products,business:{calculadoras},quote:[],addItem(){},openQuote(){},whatsappUrl:()=>'#'})}});
 const {ProductCalculator}=load(root+'/apps/catalogo/src/components/calculator.tsx');
 return renderToStaticMarkup(React.createElement(ProductCalculator,{product}));
};

test('la configuración guardada se completa con los valores de fábrica y descarta valores fuera de rango',()=>{
 const settings=shared.readCalculatorSettings({contrapiso:{cementoPorM3:8,arenaPorM3:-1},pintura:{manos:'abc'},rubros:{Cementos:['cemento','oro'],Malo:'x'}});
 assert.equal(settings.contrapiso.cementoPorM3,8);
 assert.equal(settings.contrapiso.arenaPorM3,.5);
 assert.equal(settings.pintura.manos,2);
 assert.deepEqual(settings.rubros,{Cementos:['cemento']});
 assert.equal(shared.readCalculatorSettings(undefined).rubros,undefined);
});

test('las cantidades configuradas cambian el resultado de cada calculadora',()=>{
 const settings=shared.readCalculatorSettings({contrapiso:{cementoPorM3:8},pared:{ladrillosPorM2:50,desperdicio:0,calPorM2:.1},piso:{adhesivoKgPorM2:5,kgPorBolsaAdhesivo:25},pintura:{manos:3,m2PorLitro:8}});
 assert.equal(shared.calculateMaterials({mode:'contrapiso',area:30},settings).items[0].cantidad,24);
 const pared=shared.calculateMaterials({mode:'pared',area:10},settings);
 assert.equal(pared.items[0].cantidad,500);assert.equal(pared.items[2].cantidad,1);
 const piso=shared.calculateMaterials({mode:'piso',area:20},settings);
 assert.equal(piso.items[1].cantidad,4);assert.equal(piso.items[1].unidad,'bolsas de 25 kg');
 assert.equal(shared.calculateMaterials({mode:'pintura',area:80},settings).items[0].nota,'30 litros estimados');
});

test('los rubros asignados a mano reemplazan a los deducidos y un rubro sin asignar no tiene calculadora',()=>{
 const settings=shared.readCalculatorSettings({rubros:{Hierros:['pintura'],Cementos:['cemento','cal']}});
 assert.deepEqual(shared.productCalculator('Hierros','Hierro del 8',settings),{modes:['pintura'],material:'pintura'});
 assert.equal(shared.productCalculator('Pinturas','Látex',settings),null);
 assert.deepEqual(shared.productCalculator('Cementos','Cal hidratada',settings),{modes:['pared'],material:'cal'});
 assert.deepEqual(shared.productCalculator('Cementos','Plasticor',settings),{modes:['contrapiso','pared'],material:'cemento'});
 assert.deepEqual(shared.productCalculator('Pinturas','Látex'),{modes:['pintura'],material:'pintura'});
});

test('la ficha del catálogo usa los rubros y los valores sugeridos de la configuración publicada',()=>{
 const calculadoras={pintura:{manos:3},rubros:{Hierros:['pintura'],Cementos:['cemento']}};
 assert.equal(render(calculadoras,products[1]),'');
 const hierro=render(calculadoras,products[2]);
 assert.match(hierro,/Manos/);assert.match(hierro,/value="3"/);
 assert.match(render(undefined,products[1]),/Manos/);
});

test('el sistema configura las calculadoras y el catálogo recibe la configuración publicada',()=>{
 const runtime=fs.readFileSync(root+'/apps/sistema/src/engine/runtime.ts','utf8');
 assert.match(runtime,/\$\{calculadorasCard\(editar\)\}/);
 assert.match(runtime,/state\.configuracion\.calculadoras = \{\.\.\.actual, \[modo\]: valores\}/);
 assert.match(runtime,/state\.configuracion\.calculadoras = \{\.\.\.actual, rubros\}/);
 assert.match(runtime,/calculateMaterials\(input, cfg\)/);
 const migration=fs.readFileSync(root+'/supabase/migrations/20261023120000_catalog_calculators.sql','utf8');
 assert.match(migration,/new\.metadata->'calculadoras'/);
});
