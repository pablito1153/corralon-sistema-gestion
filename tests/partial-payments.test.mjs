import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import React from 'react';
import {JSDOM,VirtualConsole} from 'jsdom';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {answerConfirmations} from './helpers/confirm-dialog.mjs';

async function withSale(run,{modalidad='retiro',creditLimit=0,creditNote=0}={}) {
  const data=JSON.parse(await fs.readFile(root+'/tests/fixtures/empty-business.json','utf8'));
  data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  data.tables.clientes=[{id:'cliente',nombre:'Cliente QA',limite_credito:creditLimit}];
  data.tables.productos=[{codigo:'QA',nombre:'Material QA',categoria:'Materiales',unidad:'Unidad',costo:100,estado:'activo',por_encargo:false}];
  data.tables.stock_sucursal=[{id:'["QA","qa"]',producto_codigo:'QA',sucursal:'qa',cantidad:20}];
  data.tables.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0}];
  data.tables.ventas=[{numero:1,cliente_id:'cliente',vendedor:'Propietario QA',sucursal:'qa',subtotal:100,descuento:0,total:100,descuento_pct:0,
    estado:'esperando_cobro',condicion:creditLimit?'ctacte':'contado',modalidad,fecha:'2026-10-15',hora:'10:00',
    entrega:{tipo:modalidad==='reparto'?'envio':'retiro',direccion:'Dirección QA',zonaId:'zona',costoEnvio:0},
    metadata:creditNote?{creditoNC:{numero:'NC-QA',monto:creditNote}}:{}}];
  data.tables.venta_items=[{id:'[1,0]',venta_numero:1,codigo:'QA',nombre:'Material QA',cantidad:1,precio:100,costo:100,orden:0}];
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
    dispose=await mountSystem({userId:data.profiles[0].id,name:'Propietario QA',email:'owner@example.invalid',role:'owner',roleId:'dueno',businessConfigured:true,branchCount:1,branchIds:[],allBranches:true,modules:[],actions:[]});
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

test('cliente sin cuenta: pago parcial, recarga y dos cobros sucesivos sin duplicar stock ni entrega',()=>withSale(async ({$,click,amount,pending,open,data,commits,reload,nav,close})=>{
  await open();assert.ok(![...$('.ep-medio').options].some(o=>o.value==='Cuenta corriente'));
  await amount(40);assert.equal($('#cobro-recibido').value,'40');const before=commits.length;await click('#cobro-confirmar');
  assert.equal(commits.length,before,'el pago incompleto requiere elegir dejar pendiente');
  await pending();await click('#cobro-confirmar');
  assert.equal(data.tables.ventas[0].estado,'pendiente_pago');
  assert.equal(data.tables.venta_pagos.length,1);assert.equal(data.tables.venta_pagos[0].monto,40);
  assert.equal(data.tables.movimientos_caja.reduce((s,m)=>s+m.monto,0),40);
  assert.equal(data.tables.cuenta_corriente_movimientos.length,0);
  // El stock se descuenta cuando Caja confirma la venta, aunque quede un saldo pendiente.
  assert.equal(data.tables.stock_sucursal[0].cantidad,19);assert.equal(data.tables.entregas[0].metadata.reservado,undefined);assert.equal(data.tables.entregas.length,1);
  await close();await nav('cajadiaria');assert.match($('#content').textContent,/Pagos pendientes/);assert.match($('#content').textContent,/60/);
  await reload();await open();assert.equal($('.ep-monto').value,'60');
  await amount(20);await pending();await click('#cobro-confirmar');
  assert.equal(data.tables.ventas[0].estado,'pendiente_pago');
  assert.deepEqual(data.tables.venta_pagos.map(p=>p.monto),[40,20]);
  assert.equal(commits.at(-1).changes.stock_sucursal,undefined);
  await open();assert.equal($('.ep-monto').value,'40');await click('#cobro-confirmar');
  assert.equal(data.tables.ventas[0].estado,'pagado');
  assert.deepEqual(data.tables.venta_pagos.map(p=>p.monto),[40,20,40]);
  assert.equal(data.tables.ventas[0].medio_pago,'Efectivo');
  assert.equal(data.tables.movimientos_caja.reduce((s,m)=>s+m.monto,0),100);
  assert.equal(data.tables.cuenta_corriente_movimientos.length,0);
  assert.equal(data.tables.stock_sucursal[0].cantidad,19);assert.equal(data.tables.movimientos_stock.length,1);assert.equal(data.tables.entregas.length,1);
}));

test('cliente sin cuenta: venta sin pago queda pendiente y luego se cobra completa',()=>withSale(async ({$,click,amount,pending,open,data,commits,reload})=>{
  await open();await amount(0);await pending();await click('#cobro-confirmar');
  assert.equal(data.tables.ventas[0].estado,'pendiente_pago');assert.equal(data.tables.venta_pagos.length,0);
  assert.equal(data.tables.movimientos_caja.length,0);assert.equal(data.tables.caja_movimientos.length,0);
  assert.equal(data.tables.cuenta_corriente_movimientos.length,0);assert.equal(data.tables.stock_sucursal[0].cantidad,19);
  await reload();await open();assert.equal($('.ep-monto').value,'100');
  const before=commits.length;await amount(0);await pending();await click('#cobro-confirmar');
  assert.equal(commits.length,before,'no registrar un segundo cobro vacío');
  await amount(100);await click('#cobro-confirmar');
  assert.equal(data.tables.ventas[0].estado,'pagado');assert.equal(data.tables.venta_pagos.length,1);
  assert.equal(data.tables.stock_sucursal[0].cantidad,19);assert.equal(data.tables.entregas.length,1);
}));

test('contrarrembolso permite rendiciones parciales y actualiza solo lo que falta cobrar',()=>withSale(async ({$,click,amount,pending,open,data})=>{
  await open();await click('#cobro-contra');
  assert.equal(data.tables.ventas[0].estado,'pendiente_pago');
  await open();await amount(40);await pending();await click('#cobro-confirmar');
  assert.equal(data.tables.entregas[0].metadata.aCobrar,60);assert.equal(data.tables.entregas[0].metadata.cobrado,false);
  await open();assert.equal($('.ep-monto').value,'60');await click('#cobro-confirmar');
  assert.equal(data.tables.entregas[0].metadata.aCobrar,0);assert.equal(data.tables.entregas[0].metadata.cobrado,true);
  assert.equal(data.tables.entregas.length,1);assert.equal(data.tables.movimientos_stock.length,1);
},{modalidad:'reparto'}));

test('la cuenta corriente habilitada conserva el cobro por cuenta y su movimiento',()=>withSale(async ({$,click,open,data})=>{
  await open();assert.equal($('.ep-medio').value,'Cuenta corriente');await click('#cobro-confirmar');
  assert.equal(data.tables.ventas[0].estado,'pagado');assert.equal(data.tables.cuenta_corriente_movimientos.length,1);
  assert.equal(data.tables.cuenta_corriente_movimientos[0].monto,100);
},{creditLimit:1000}));

test('el pago inicial parcial de un acopio conserva su saldo en el acopio',()=>withSale(async ({click,amount,pending,open,data})=>{
  await open();await amount(40);await pending();await click('#cobro-confirmar');
  assert.equal(data.tables.ventas[0].estado,'pagado');assert.equal(data.tables.acopios[0].total_venta,100);
  assert.equal(data.tables.acopio_pagos[0].monto,40);assert.equal(data.tables.stock_sucursal[0].cantidad,20);
  assert.equal(data.tables.cuenta_corriente_movimientos.length,0);
},{modalidad:'acopio'}));

test('el crédito de una devolución se aplica una sola vez al completar un pago pendiente',()=>withSale(async ({$,click,amount,pending,open,data})=>{
  await open();assert.equal($('.ep-monto').value,'70');await amount(20);await pending();await click('#cobro-confirmar');
  await open();assert.equal($('.ep-monto').value,'50');await click('#cobro-confirmar');
  assert.deepEqual(data.tables.venta_pagos.map(p=>[p.medio,p.monto]),[['Nota de crédito',30],['Efectivo',20],['Efectivo',50]]);
  assert.equal(data.tables.movimientos_caja.filter(m=>m.medio_pago==='Nota de crédito').length,1);
  assert.equal(data.tables.cuenta_corriente_movimientos.length,0);
},{creditNote:30}));
