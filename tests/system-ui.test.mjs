import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {JSDOM,VirtualConsole} from 'jsdom';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {answerConfirmations} from './helpers/confirm-dialog.mjs';
const empty=JSON.parse(await fs.readFile(root+'/tests/fixtures/empty-business.json','utf8'));
test('la entrada de la aplicación muestra directamente el login real',()=>{
 const load=createTsLoader({'@peuser/shared/supabase':{getSupabase:()=>null}});const {BusinessSession}=load(root+'/apps/sistema/src/components/business-session.tsx');
 const html=renderToStaticMarkup(React.createElement(BusinessSession,null,React.createElement('p',null,'Contenido privado')));
 assert.match(html,/id="auth-email"/);assert.match(html,/id="auth-password"/);assert.doesNotMatch(html,/Contenido privado|\/conexion|1234|Cuentas de demostración/);
});
test('base vacía: 27 módulos, altas, ticket confirmado, cobro y configuración',async()=>{
 const errors=[];const virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',error=>errors.push(error.cause?.stack??error.stack??error.message));
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost:3000',pretendToBeVisual:true,virtualConsole});const {window}=dom;
 for(const key of ['window','document','localStorage','HTMLElement','HTMLInputElement','HTMLSelectElement','Node','MutationObserver','CustomEvent','Event','MouseEvent','AbortController','AbortSignal'])Object.defineProperty(globalThis,key,{value:key==='window'?window:window[key],configurable:true,writable:true});
 globalThis.addEventListener=window.addEventListener.bind(window);globalThis.removeEventListener=window.removeEventListener.bind(window);globalThis.requestAnimationFrame=callback=>setTimeout(()=>callback(Date.now()),1);globalThis.cancelAnimationFrame=clearTimeout;
 globalThis.matchMedia=window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});globalThis.confirm=()=>true;globalThis.alert=()=>{};globalThis.scrollX=0;globalThis.scrollY=0;globalThis.scrollTo=window.scrollTo=()=>{};answerConfirmations(window);
 const {createRoot}=await import('react-dom/client');const {flushSync}=await import('react-dom');
 const data=structuredClone(empty);data.tables.sucursales=[{id:'suc-qa',nombre:'Sucursal QA',direccion:'Dirección QA',localidad:'',telefono:'',activa:true,metadata:{},orden:0}];
 const calls=[];let revision=0;let holdCommit=false,releaseCommit;
 const client={auth:{getSession:async()=>({data:{session:{user:{id:empty.profiles[0].id}}},error:null}),signOut:async()=>({error:null})},rpc:async(name,args)=>{calls.push({name,args});if(['commit_business_changes','commit_business_operation'].includes(name)&&holdCommit){holdCommit=false;await new Promise(resolve=>{releaseCommit=resolve;});}if(name==='sync_changes')return {data:{unchanged:true,revision},error:null};/* Como el servidor real: nadie más tocó la base, así que la sincronización periódica (cada 3 s) no trae nada. Antes respondía como un guardado, el sistema lo tomaba como «pedí la carga completa» y volvía a la base vacía inicial: si la máquina estaba cargada y la prueba tardaba más de 3 s, se perdía el artículo recién creado. */if(name==='profit_sharing_load')return {data:{dueno:true,socios:[],gastos:[],retiros:[],meses:[]},error:null};return name==='load_business_data'?{data,error:null}:{data:{revision:++revision},error:null};}};
 const load=createTsLoader({'@peuser/shared/supabase':{getSupabase:()=>client}});const {Shell}=load(root+'/apps/sistema/src/components/shell.tsx');const {mountSystem}=load(root+'/apps/sistema/src/engine/runtime.ts');
 const identity={userId:empty.profiles[0].id,name:'Propietario QA',email:'owner@example.invalid',role:'owner',roleId:'dueno',branchCount:1,branchIds:[],allBranches:true,modules:[],actions:[]};
 const originalError=console.error;console.error=(...args)=>errors.push(args.map(String).join(' '));let reactRoot,dispose;
 try{
  reactRoot=createRoot(document.getElementById('root'));flushSync(()=>reactRoot.render(React.createElement(Shell)));dispose=await mountSystem(identity);
  assert.equal(document.getElementById('login-screen'),null);assert.equal(document.getElementById('btn-reset'),null);
  const nav=[...document.querySelectorAll('.nav-item[data-nav]')];assert.equal(nav.length,27);
  for(const item of nav){await item.onclick(new window.MouseEvent('click'));assert.ok(document.getElementById('content').textContent.trim(),item.dataset.nav);}
  await document.querySelector('[data-nav="inventario"]').onclick(new window.MouseEvent('click'));document.getElementById('inv-nuevo').click();
  document.getElementById('ar-nom').value='Material QA';document.getElementById('ar-cat').value='Rubro QA';document.getElementById('ar-costo').value='100';document.getElementById('ar-ok').click();
  await new Promise(resolve=>setTimeout(resolve,230));let change=calls.filter(c=>['commit_business_changes','commit_business_operation'].includes(c.name)).at(-1);assert.ok(change);assert.equal(change.args.changes.productos.upsert[0].nombre,'Material QA');assert.equal(change.args.changes.productos.upsert[0].publicado,false);assert.equal(change.args.changes.stock_sucursal.upsert[0].cantidad,0);
  document.getElementById('carga-volver').click();document.querySelector('.inv-ver').click();document.getElementById('inv-mov-ingreso').click();document.getElementById('mov-cant').value='10';document.getElementById('mov-obs').value='Ingreso QA';document.getElementById('mov-confirmar').click();
  await new Promise(resolve=>setTimeout(resolve,230));change=calls.filter(c=>['commit_business_changes','commit_business_operation'].includes(c.name)).at(-1);assert.equal(change.args.changes.stock_sucursal.upsert[0].cantidad,10);assert.equal(change.args.changes.movimientos_stock.upsert[0].tipo,'ingreso');
  await document.querySelector('[data-nav="pos"]').onclick(new window.MouseEvent('click'));
  document.getElementById('pos-new-client').click();document.getElementById('nc-nombre').value='Cliente QA';await document.getElementById('nc-save').onclick(new window.MouseEvent('click'));
  document.querySelector('.product-pick').click();holdCommit=true;const submit=document.getElementById('pos-submit');const saleSaved=submit.onclick(new window.MouseEvent('click'));
  await new Promise(resolve=>setTimeout(resolve,30));assert.equal(typeof releaseCommit,'function');assert.equal(submit.disabled,true);assert.equal(document.querySelector('.print-doc'),null);releaseCommit();await saleSaved;assert.match(document.querySelector('.print-doc').textContent,/TICKET/);
  change=calls.filter(c=>['commit_business_changes','commit_business_operation'].includes(c.name)).at(-1);assert.equal(change.args.changes.ventas.upsert[0].total,100);assert.equal(change.args.changes.ventas.upsert[0].estado,'esperando_cobro');assert.equal(change.args.changes.venta_items.upsert[0].cantidad,1);
  document.getElementById('modal-close').click();await document.querySelector('[data-nav="cajadiaria"]').onclick(new window.MouseEvent('click'));
  [...document.querySelectorAll('#content button')].find(button=>button.textContent.trim()==='Abrir turno').click();assert.equal(document.getElementById('cd-open-monto').value,'0');await document.getElementById('cd-open-confirmar').onclick(new window.MouseEvent('click'));
  await document.querySelector('[data-nav="caja"]').onclick(new window.MouseEvent('click'));document.querySelector('.caja-ver').click();await document.getElementById('cobro-confirmar').onclick(new window.MouseEvent('click'));
  change=calls.filter(c=>['commit_business_changes','commit_business_operation'].includes(c.name)).at(-1);assert.equal(change.args.changes.ventas.upsert[0].estado,'pagado');assert.equal(change.args.changes.stock_sucursal.upsert[0].cantidad,9);assert.equal(change.args.changes.movimientos_stock.upsert[0].tipo,'egreso');assert.equal(change.args.changes.entregas.upsert[0].metadata.reservado,undefined);assert.equal(change.args.changes.movimientos_caja.upsert[0].monto,100);
  document.getElementById('modal-close').click();await document.querySelector('[data-nav="configuracion"]').onclick(new window.MouseEvent('click'));document.getElementById('cfg-tj-nuevo').click();document.getElementById('tarjeta-nombre').value='Tarjeta QA';await document.getElementById('tarjeta-crear').onclick(new window.MouseEvent('click'));
  change=calls.filter(c=>['commit_business_changes','commit_business_operation'].includes(c.name)).at(-1);assert.ok(JSON.stringify(change.args.changes).includes('Tarjeta QA'));
  await document.querySelector('[data-nav="personal"]').onclick(new window.MouseEvent('click'));document.querySelector('[data-ptab="empleados"]').click();document.getElementById('puestos-nuevo').click();document.getElementById('puesto-nombre').value='Puesto QA';await document.getElementById('puesto-crear').onclick(new window.MouseEvent('click'));
  change=calls.filter(c=>['commit_business_changes','commit_business_operation'].includes(c.name)).at(-1);assert.ok(JSON.stringify(change.args.changes).includes('Puesto QA'));
  assert.equal(errors.length,0,errors.join('\n'));
 }finally{dispose?.();if(reactRoot)flushSync(()=>reactRoot.unmount());console.error=originalError;dom.window.close();}
});
