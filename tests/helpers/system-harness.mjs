import {purchaseCosts} from './purchase-costs.mjs';
import {profitSharing} from './profit-sharing.mjs';
import {correctSale} from './correct-sale.mjs';
import {correctTransfer} from './correct-transfer.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import React from 'react';
import {JSDOM,VirtualConsole} from 'jsdom';
import {createTsLoader,root} from './load-ts.mjs';
import {answerConfirmations} from './confirm-dialog.mjs';

export async function withSystem(run,configure) {
  const data=JSON.parse(await fs.readFile(root+'/tests/fixtures/empty-business.json','utf8'));
  configure(data);
  const commits=[],archives=[],resets=[],userSaves=[],errors=[],rejected=[],rpcLog=[],deltas=new Map();let rejectNext=null,offline=false;
  const virtualConsole=new VirtualConsole();virtualConsole.on('jsdomError',e=>errors.push(e.message));
  const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost:3000',pretendToBeVisual:true,virtualConsole});
  const {window}=dom;
  const nativeValue=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value');
  for(const key of ['window','document','localStorage','HTMLElement','HTMLInputElement','HTMLSelectElement','Node','MutationObserver','CustomEvent','Event','MouseEvent','AbortController','AbortSignal'])
    Object.defineProperty(globalThis,key,{value:key==='window'?window:window[key],configurable:true,writable:true});
  globalThis.addEventListener=window.addEventListener.bind(window);globalThis.removeEventListener=window.removeEventListener.bind(window);
  globalThis.requestAnimationFrame=cb=>setTimeout(()=>cb(Date.now()),1);globalThis.cancelAnimationFrame=clearTimeout;
  globalThis.matchMedia=window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
  globalThis.scrollX=0;globalThis.scrollY=0;globalThis.scrollTo=window.scrollTo=()=>{};
  globalThis.__PEUSER_ENABLE_SENSITIVE_USER_OPS__=globalThis.__PEUSER_ENABLE_SENSITIVE_USER_OPS__??true;globalThis.confirm=()=>true;globalThis.alert=()=>{};answerConfirmations(window);
  const {DOMAIN_MODELS}=createTsLoader()(root+'/packages/shared/src/domain-schema.ts');
  const {renameProductReferences}=createTsLoader()(root+'/packages/shared/src/product-identifiers.ts');
  const client={auth:{getSession:async()=>({data:{session:{user:{id:data.profiles[0].id}}},error:null}),signOut:async()=>({error:null}),resetPasswordForEmail:async(email,opts)=>{resets.push({email,opts});return {error:null};}},functions:{invoke:async(name,{body})=>{userSaves.push(structuredClone(body));return {data:{id:body.id||'33333333-3333-4333-8333-333333333333'},error:null};}},
    rpc:async(name,args)=>{
      if(name==='load_business_data')return {data:structuredClone(data),error:null};
      rpcLog.push(name);
      if(name==='sync_changes'){
        if(args.since===data.revision)return {data:{unchanged:true,revision:data.revision},error:null};
        const merged={};
        for(let r=args.since+1;r<=data.revision;r++){const d=deltas.get(r);if(!d)return {data:{full:true,revision:data.revision},error:null};
          for(const [t,c] of Object.entries(d)){const m=(merged[t]??={rows:new Map(),gone:new Set()});const model=DOMAIN_MODELS.find(x=>x.table===t),key=model.columns[model.key].column;
            for(const row of c.rows){m.rows.set(String(row[key]),row);m.gone.delete(String(row[key]));}for(const g of c.gone){m.rows.delete(g);m.gone.add(g);}}}
        return {data:{revision:data.revision,since:args.since,tables:Object.fromEntries(Object.entries(merged).map(([t,m])=>[t,{rows:[...m.rows.values()].map(x=>structuredClone(x)),gone:[...m.gone]}])),profiles:structuredClone(data.profiles)},error:null};
      }
      if(name==='business_archive_user'){archives.push(structuredClone(args));return {data:{userId:args.target,archivado:args.archive},error:null};}
      if(name.startsWith('profit_sharing_')){try{return {data:profitSharing(data,data.profiles[0],name,args),error:null};}catch(e){return {data:null,error:{message:e.message,code:e.code}};}}
      if(name==='correct_sale'){try{return {data:correctSale(data,data.profiles[0],args),error:null};}catch(e){return {data:null,error:{message:e.message,code:e.code}};}}
      if(name==='correct_transfer'){try{return {data:correctTransfer(data,data.profiles[0],args),error:null};}catch(e){return {data:null,error:{message:e.message,code:e.code}};}}
      if(name==='business_client_ip')return {data:'181.1.2.3',error:null};
      if(name==='business_view_user_password')return {data:(data.passwords??{})[args.target]??null,error:null};
      assert.ok(['commit_business_changes','commit_business_operation','commit_product_code_change','sync_changes'].includes(name),name);
      if(offline)return {data:null,error:{message:'Failed to fetch'}};
      if(rejectNext){const error=rejectNext;rejectNext=null;rejected.push(structuredClone(args));return {data:null,error};}
      // Como el servidor: el indicador __delta pide respuesta incremental y no forma parte del contexto de la operación.
      const wantsDelta=!!args.operation_context?.__delta;
      if(wantsDelta){const {__delta,...context}=args.operation_context;args={...args,operation_context:context};}
      commits.push(structuredClone(args));const previas=structuredClone({ordenes_compra:data.tables.ordenes_compra,movimientos_proveedor:data.tables.movimientos_proveedor});data.revision++;const row_versions={};const delta={revision:data.revision,since:data.revision-1,tables:{},profiles:structuredClone(data.profiles),sequences:undefined};
      for(const [table,change] of Object.entries(args.changes)){
        const model=DOMAIN_MODELS.find(m=>m.table===table),key=model.columns[model.key].column;row_versions[table]={};
        for(const row of change.upsert){const index=data.tables[table].findIndex(r=>String(r[key])===String(row[key]));
          const next={...row,row_revision:data.revision};if(index<0)data.tables[table].push(next);else data.tables[table][index]=next;
          row_versions[table][String(row[key])]=data.revision;}
        data.tables[table]=data.tables[table].filter(r=>!change.delete.includes(r[key]));
        delta.tables[table]={rows:change.upsert.map(row=>structuredClone(data.tables[table].find(r=>String(r[key])===String(row[key])))),gone:change.delete.map(String)};
      }
      if(name==='commit_product_code_change'){
        const change={from:args.old_code,to:args.new_code};data.tables=renameProductReferences(data.tables,change);
        for(const row of data.tables.stock_sucursal)if(row.producto_codigo===args.new_code)row.id=JSON.stringify([args.new_code,row.sucursal]);
        for(const row of data.tables.producto_proveedores)if(row.producto_codigo===args.new_code)row.id=JSON.stringify([args.new_code,row.orden]);
        for(const rows of Object.values(data.tables))for(const row of rows)row.row_revision=data.revision;
        return {data:{revision:data.revision,row_versions,snapshot:structuredClone(data)},error:null};
      }
      // Como el servidor: cargar una compra actualiza costos y congela precios en la misma operación.
      for(const [table,rows] of Object.entries(purchaseCosts(data.tables,args.operation,args.changes,previas))){const key=table==='productos'?'codigo':'id',d=delta.tables[table]??={rows:[],gone:[]};
        for(const row of rows){row.row_revision=data.revision;d.rows=d.rows.filter(r=>r[key]!==row[key]).concat(structuredClone(row));}}
      deltas.set(data.revision,delta.tables);
      return {data:wantsDelta?{revision:data.revision,row_versions,delta}:{revision:data.revision,row_versions},error:null};
    }};
  const {createRoot}=await import('react-dom/client'),{flushSync}=await import('react-dom');
  const originalError=console.error;console.error=(...args)=>errors.push(args.map(String).join(' '));
  let app,dispose;
  async function mount(){
    const load=createTsLoader({'@peuser/shared/supabase':{getSupabase:()=>client}});
    const {Shell}=load(root+'/apps/sistema/src/components/shell.tsx'),{mountSystem}=load(root+'/apps/sistema/src/engine/runtime.ts');
    app=createRoot(document.getElementById('root'));flushSync(()=>app.render(React.createElement(Shell)));
    dispose=await mountSystem({userId:data.profiles[0].id,name:'Propietario QA',email:'owner@example.invalid',role:'owner',roleId:'dueno',...data.identity,businessConfigured:true,branchCount:1,branchIds:[],allBranches:true,modules:[],actions:[]});
  }
  const $=selector=>{const e=document.querySelector(selector);assert.ok(e,selector);return e;};
  const click=async selector=>{const e=typeof selector==='string'?$(selector):selector;if(typeof e.onclick==='function')await e.onclick.call(e,new window.MouseEvent('click',{bubbles:true}));else e.click();};
  const change=async(selector,value)=>{const e=$(selector);e.value=String(value);await e.onchange.call(e,{target:e,currentTarget:e});};
  const close=async()=>{if(document.getElementById('modal-close'))await click('#modal-close');};
  const nav=id=>click('[data-nav="'+id+'"]');
  /** Abre una pestaña de Artículos e inventario (categorias, ofertas, combos, movimientos). */
  const invTab=async id=>{await nav('inventario');await click('[data-ivista="'+id+'"]');};
  const raw=element=>nativeValue.get.call(typeof element==='string'?$(element):element);
  const enter=(element,value)=>{const el=typeof element==='string'?$(element):element;nativeValue.set.call(el,value);el.dispatchEvent(new window.Event('input',{bubbles:true}));};
  try{
    await mount();await run({$,click,change,close,nav,invTab,raw,enter,data,commits,archives,resets,userSaves,rejected,
      /** El próximo guardado vuelve con un error del servidor (con código, como los de Postgres). */
      rejectNextCommit:(message,code='23514')=>{rejectNext={message,code};},
      rpcLog,
      /** Corta o repone la conexión: los guardados fallan sin código, como un fetch sin internet. */
      sinRed:v=>{offline=v;},
      /** Simula a otro usuario guardando: cambia el servidor y registra el delta, sin pasar por este cliente. */
      remote:(changes,{log=true}={})=>{data.revision++;const delta={};for(const [table,change] of Object.entries(changes)){const model=DOMAIN_MODELS.find(m=>m.table===table),key=model.columns[model.key].column;data.tables[table]??=[];
        for(const row of change.upsert??[]){const i=data.tables[table].findIndex(r=>String(r[key])===String(row[key]));const next={...row,row_revision:data.revision};if(i<0)data.tables[table].push(next);else data.tables[table][i]=next;}
        data.tables[table]=data.tables[table].filter(r=>!(change.delete??[]).includes(r[key]));
        delta[table]={rows:(change.upsert??[]).map(row=>structuredClone(data.tables[table].find(r=>String(r[key])===String(row[key])))),gone:(change.delete??[]).map(String)};}
        if(log)deltas.set(data.revision,delta);},reload:async()=>{dispose();flushSync(()=>app.unmount());await mount();}});
    assert.deepEqual(errors,[]);
  }finally{dispose?.();if(app)flushSync(()=>app.unmount());console.error=originalError;dom.window.close();}
}

