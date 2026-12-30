import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createTsLoader,root} from './helpers/load-ts.mjs';

const categories=[{id:'rubro-cc3b2084787272f66b9ba6cd0638be65',nombre:'Cementos'},{id:'rubro-1bd79f1267bbec09ef1a575c9e321c6a',nombre:'Áridos'}];
const products=categories.map((category,index)=>({codigo:'QA-'+index,nombre:index?'Arena de prueba':'Cemento de prueba',categoria:category.id,presentacion:'Muestra',unidad:index?'Metro cúbico':'Bolsa',descripcion:'',usos:'',observaciones:'',destacado:false,visible:true}));
const load=createTsLoader({'next/link':({children,...props})=>React.createElement('a',props,children),'./catalog-context':{useCatalog:()=>({categories,products,quote:[],addItem(){}})}});
const {ProductCard}=load(root+'/apps/catalogo/src/components/product-card.tsx');
const {CategoryDirectory}=load(root+'/apps/catalogo/src/components/category-directory.tsx');
const {materialCategory}=load(root+'/apps/catalogo/src/lib/material-category.ts');

test('las categorías reales con IDs opacos muestran su material y conservan sus enlaces',()=>{
 const cement=renderToStaticMarkup(React.createElement(ProductCard,{product:products[0]}));
 const sand=renderToStaticMarkup(React.createElement(ProductCard,{product:products[1]}));
 assert.match(cement,/category-cementos/);assert.ok(cement.includes('>CEMENTO</text>'));assert.ok(cement.includes('href="/productos/QA-0"'));
 assert.match(sand,/category-aridos/);assert.ok(!sand.includes('CEMENTO')&&!sand.includes('translate(67 38)'));
 const directory=renderToStaticMarkup(React.createElement(CategoryDirectory));
 for(const category of categories)assert.ok(directory.includes('/productos?categoria='+category.id));
 assert.ok(directory.includes('>CEMENTO</text>'));assert.ok(!directory.includes('translate(67 38)'));
});

test('la ilustración reconoce tildes, nombres de rubro y categorías sin arte específico',()=>{
 assert.equal(materialCategory('cementos',[]),'cementos');
 assert.equal(materialCategory('x',[{id:'x',nombre:'Áridos y arena'}]),'aridos');
 assert.equal(materialCategory('x',[{id:'x',nombre:'Herramientas'}]),'herramientas');
 assert.equal(materialCategory('x',[{id:'x',nombre:'Material especial'}]),'general');
});
