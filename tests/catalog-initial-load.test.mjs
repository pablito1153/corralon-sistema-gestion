import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {JSDOM} from 'jsdom';
import {createTsLoader,root} from './helpers/load-ts.mjs';

test('el catálogo carga productos al abrir una pestaña oculta sin datos del servidor',async()=>{
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost:3001'});
 const {window}=dom;
 for(const key of ['window','document','localStorage','HTMLElement','Node','Event'])Object.defineProperty(globalThis,key,{value:key==='window'?window:window[key],configurable:true,writable:true});
 Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});
 let calls=0;
 const data={products:[{codigo:'QA-1',nombre:'Cemento de prueba',visible:true}],categories:[],branches:[]};
 const load=createTsLoader({'@peuser/shared/catalog':{fetchCatalog:async()=>{calls++;return data;}}});
 const {CatalogProvider,useCatalog}=load(root+'/apps/catalogo/src/components/catalog-context.tsx');
 function Consumer(){return React.createElement('p',null,useCatalog().products.map(p=>p.nombre).join(', '));}
 const {createRoot}=await import('react-dom/client');const {flushSync}=await import('react-dom');
 const reactRoot=createRoot(document.getElementById('root'));
 try{
  flushSync(()=>reactRoot.render(React.createElement(CatalogProvider,{configured:true,initialCatalog:null},React.createElement(Consumer))));
  await new Promise(resolve=>setTimeout(resolve,40));
  assert.equal(calls,1);assert.match(document.body.textContent,/Cemento de prueba/);assert.doesNotMatch(document.body.textContent,/No pudimos actualizar/);
 }finally{flushSync(()=>reactRoot.unmount());window.close();}
});
