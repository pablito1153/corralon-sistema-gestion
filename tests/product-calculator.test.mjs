import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createTsLoader,root} from './helpers/load-ts.mjs';

const categories=[{id:'c1',nombre:'Cementos'},{id:'c2',nombre:'Áridos'},{id:'c3',nombre:'Pinturas'},{id:'c4',nombre:'Ladrillos'},{id:'c5',nombre:'Hierros'},{id:'c6',nombre:'Revestimientos'}];
const make=(codigo,nombre,categoria,presentacion='')=>({codigo,nombre,categoria,presentacion,unidad:'Unidad',visible:true,imagen:'',descripcion:'',usos:'',observaciones:''});
const products=[make('P1','Cemento Portland 50 kg','c1','Bolsa'),make('P2','Cal hidratada 25 kg','c1'),make('P3','Látex interior 20 L','c3','Balde 20 L'),make('P4','Látex exterior','c3','4 litros'),make('P5','Hierro del 8','c5')];
const load=createTsLoader({'next/link':({children,...props})=>React.createElement('a',props,children),'./catalog-context':{useCatalog:()=>({categories,products,quote:[],addItem(){},openQuote(){},whatsappUrl:()=>'#'})}});
const {productCalculator,presentationDefaults}=load(root+'/apps/catalogo/src/lib/calculator.ts');
const {ProductCalculator}=load(root+'/apps/catalogo/src/components/calculator.tsx');

test('cada rubro ofrece las calculadoras de su material y el rubro donde entra el producto',()=>{
 assert.deepEqual(productCalculator('Pinturas','Látex interior'),{modes:['pintura'],material:'pintura'});
 assert.deepEqual(productCalculator('Ladrillos','Ladrillo hueco'),{modes:['pared'],material:'ladrillos'});
 assert.deepEqual(productCalculator('Revestimientos','Porcelanato'),{modes:['piso'],material:'revestimiento'});
 assert.deepEqual(productCalculator('Adhesivos','Pegamento cerámico'),{modes:['piso'],material:'adhesivo'});
 assert.deepEqual(productCalculator('Cementos','Cemento Portland'),{modes:['contrapiso','pared'],material:'cemento'});
 assert.deepEqual(productCalculator('Áridos','Arena gruesa'),{modes:['contrapiso'],material:'arena'});
 assert.deepEqual(productCalculator('Áridos','Piedra partida'),{modes:['contrapiso'],material:'piedra'});
});
test('la cal que está cargada en Cementos usa la calculadora de pared, no la de contrapiso',()=>{
 assert.deepEqual(productCalculator('Cementos','Cal hidratada 25 kg'),{modes:['pared'],material:'cal'});
});
test('los materiales sin calculadora no muestran ninguna',()=>{
 assert.equal(productCalculator('Hierros','Hierro del 8'),null);
 assert.equal(productCalculator('Sanitarios','Inodoro'),null);
});
test('la presentación del producto completa los litros por envase y los m² por caja',()=>{
 assert.deepEqual(presentationDefaults('pintura','Balde 20 L'),{packSize:'20'});
 assert.deepEqual(presentationDefaults('pintura','Lata 3,6 litros'),{packSize:'3.6'});
 assert.deepEqual(presentationDefaults('pintura','Bolsa'),{});
 assert.deepEqual(presentationDefaults('piso','Caja 2,5 m²'),{rate:'2.5'});
 assert.deepEqual(presentationDefaults('pared','20 L'),{});
});
test('la ficha de una pintura muestra solo la calculadora de pintura, con ese producto elegido y los litros de su envase',()=>{
 const html=renderToStaticMarkup(React.createElement(ProductCalculator,{product:products[2]}));
 assert.match(html,/CUÁNTO NECESITÁS/);assert.match(html,/Manos/);assert.match(html,/value="20"/);
 assert.doesNotMatch(html,/role="tablist"/);assert.doesNotMatch(html,/Espesor/);
});
test('la ficha de un cemento ofrece contrapiso y pared; la de un hierro no muestra calculadora',()=>{
 const cement=renderToStaticMarkup(React.createElement(ProductCalculator,{product:products[0]}));
 assert.match(cement,/Contrapiso/);assert.match(cement,/Pared/);assert.doesNotMatch(cement,/Pintura/);
 assert.equal(renderToStaticMarkup(React.createElement(ProductCalculator,{product:products[4]})),'');
});
