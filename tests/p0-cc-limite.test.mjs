import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import React from 'react';
import {JSDOM,VirtualConsole} from 'jsdom';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {answerConfirmations} from './helpers/confirm-dialog.mjs';

async function withSale(run,{modalidad='retiro',creditLimit=0,creditNote=0,total=100,roleId='dueno',role='owner',balance=0}={}) {
  const data=JSON.parse(await fs.readFile(root+'/tests/fixtures/empty-business.json','utf8'));
  data.profiles[0].rol_id=roleId;data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  data.tables.clientes=[{id:'cliente',nombre:'Cliente QA',limite_credito:creditLimit}];
  data.tables.productos=[{codigo:'QA',nombre:'Material QA',categoria:'Materiales',unidad:'Unidad',costo:100,estado:'activo',por_encargo:false}];
  data.tables.stock_sucursal=[{id:'["QA","qa"]',producto_codigo:'QA',sucursal:'qa',cantidad:20}];
  data.tables.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0}];
  data.tables.ventas=[{numero:1,cliente_id:'cliente',vendedor:'Propietario QA',sucursal:'qa',subtotal:total,descuento:0,total,descuento_pct:0,
    estado:'esperando_cobro',condicion:creditLimit?'ctacte':'contado',modalidad,fecha:'2026-10-15',hora:'10:00',
    entrega:{tipo:modalidad==='reparto'?'envio':'retiro',direccion:'Dirección QA',zonaId:'zona',costoEnvio:0},
    metadata:creditNote?{creditoNC:{numero:'NC-QA',monto:creditNote}}:{}}];
  data.tables.venta_items=[{id:'[1,0]',venta_numero:1,codigo:'QA',nombre:'Material QA',cantidad:1,precio:total,costo:100,orden:0}];
  data.tables.cuenta_corriente_movimientos=balance?[{id:JSON.stringify(['cliente',0]),cliente_id:'cliente',fecha:'2026-10-01',tipo:'venta',monto:balance,comprobante:'#0',observacion:'saldo previo'}]:[];
  const initial=structuredClone(data),commits=[],errors=[];
  const virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',e=>errors.push(e.message));
  const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost:3000',pretendToBeVisual:true,virtualConsole});
  const {window}=dom;
  for(const key of ['window','document','localStorage','HTMLElement','HTMLInputElement','HTMLSelectElement','Node','MutationObserver','CustomEvent','Event','MouseEvent','AbortController','AbortSignal'])
    Object.defineProperty(globalThis,key,{value:key==='window'?window:window[key],configurable:true,writable:true});
  globalThis.addEventListener=window.addEventListener.bind(window);globalThis.removeEventListener=window.removeEventListener.bind(window);
  globalThis.requestAnimationFrame=cb=>setTimeout(()=>cb(Date.now()),1);globalThis.cancelAnimationFrame=clearTimeout;
  globalThis.matchMedia=window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
  globalThis.confirm=()=>true;globalThis.alert=()=>{};globalThis.scrollX=0;globalThis.scrollY=0;globalThis.scrollTo=window.scrollTo=()=>{};answerConfirmations(window);
  const {DOMAIN_MODELS}=createTsLoader()(root+'/packages/shared/src/domain-schema.ts');
  const client={auth:{getSession:async()=>({data:{session:{user:{id:data.profiles[0].id}}},error:null}),signOut:async()=>({error:null})},
    rpc:async(name,args)=>{
      if(name==='load_business_data')return {data:structuredClone(data),error:null};
      assert.ok(['commit_business_changes','commit_business_operation'].includes(name),name);commits.push(structuredClone(args));data.revision++;const row_versions={};
      for(const [table,change] of Object.entries(args.changes)){
        const model=DOMAIN_MODELS.find(m=>m.table===table),key=model.columns[model.key].column;row_versions[table]={};
        for(const row of change.upsert){const index=data.tables[table].findIndex(r=>String(r[key])===String(row[key]));
          const next={...row,row_revision:data.revision};if(index<0)data.tables[table].push(next);else data.tables[table][index]=next;
          row_versions[table][String(row[key])]=data.revision;}
        data.tables[table]=data.tables[table].filter(r=>!change.delete.includes(r[key]));
      }
      return {data:{revision:data.revision,row_versions},error:null};
    }};
  const {createRoot}=await import('react-dom/client'),{flushSync}=await import('react-dom');
  const originalError=console.error;console.error=(...args)=>errors.push(args.map(String).join(' '));
  let app,dispose;
  async function mount(){
    const load=createTsLoader({'@peuser/shared/supabase':{getSupabase:()=>client}});
    const {Shell}=load(root+'/apps/sistema/src/components/shell.tsx'),{mountSystem}=load(root+'/apps/sistema/src/engine/runtime.ts');
    app=createRoot(document.getElementById('root'));flushSync(()=>app.render(React.createElement(Shell)));
    dispose=await mountSystem({userId:data.profiles[0].id,name:'Propietario QA',email:'owner@example.invalid',role,roleId,businessConfigured:true,branchCount:1,branchIds:[],allBranches:true,modules:[],actions:[]});
  }
  const $=selector=>{const e=document.querySelector(selector);assert.ok(e,selector);return e;};
  const click=async selector=>{const e=typeof selector==='string'?$(selector):selector;if(typeof e.onclick==='function')await e.onclick.call(e,new window.MouseEvent('click',{bubbles:true}));else e.click();};
  const change=async(selector,value)=>{const e=$(selector);e.value=String(value);await e.onchange.call(e,{target:e,currentTarget:e});};
  const amount=async value=>{const e=$('.ep-monto');e.value=String(value);await e.oninput.call(e,{target:e,currentTarget:e});};
  const pending=async()=>{const e=$('#cobro-parcial');e.checked=true;await e.onchange.call(e,{target:e});};
  const close=async()=>{if(document.getElementById('modal-close'))await click('#modal-close');};
  const nav=id=>click('[data-nav="'+id+'"]');
  const open=async()=>{await close();await nav('caja');await change('#caja-filtro','todos');await click('.caja-ver[data-numero="1"]');};
  try{
    await mount();await run({$,click,change,amount,pending,close,nav,open,data,commits,reload:async()=>{dispose();flushSync(()=>app.unmount());await mount();}});
    assert.deepEqual(errors,[]);
    if(process.env.PEUSER_QA_CAPTURE)await fs.writeFile(process.env.PEUSER_QA_CAPTURE,JSON.stringify({initial,commits,final:data},null,2));
  }finally{dispose?.();if(app)flushSync(()=>app.unmount());console.error=originalError;dom.window.close();}
}


const SOBRE_EL_LIMITE={creditLimit:100,total:150};

/* 17/12/2026 · Decisión del dueño: nadie pasa el límite, tampoco el Dueño ni el Adm. general (ya no hay autorización con motivo). */
for(const [quien,roleId,role] of [['el Dueño','dueno','owner'],['el Administrador general','admin_general','admin'],['Administración','administrativo','admin']])
test('Límite CC · '+quien+' no puede cobrar a cuenta corriente sobre el límite: no se envía nada',()=>withSale(async ({click,open,data,commits})=>{
  await open();await click('#cobro-confirmar');
  assert.equal(commits.length,0);assert.equal(data.tables.cuenta_corriente_movimientos.length,0);
  assert.match(document.getElementById('toast-wrap').textContent,/supera el límite de cuenta corriente.*Subí el límite/);
},{...SOBRE_EL_LIMITE,roleId,role}));

test('R24 · dentro del límite no se pide autorización ni se agrega contexto',()=>withSale(async ({$,click,open,commits})=>{
  await open();await click('#cobro-confirmar');
  assert.equal(commits.length,1);assert.equal(commits[0].operation_context.ccExceso,undefined);
},{creditLimit:1000,total:150,roleId:'administrativo',role:'admin'}));

test('R24 · con un saldo histórico ya excedido, un cobro nuevo a cuenta exige autorización por todo el importe',()=>withSale(async ({$,click,open,commits})=>{
  await open();await click('#cobro-confirmar');
  assert.equal(commits.length,0,'Administración no puede incrementar una deuda ya excedida');
},{creditLimit:100,total:30,balance:150,roleId:'administrativo',role:'admin'}));
