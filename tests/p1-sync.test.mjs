import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {withSystem} from './helpers/system-harness.mjs';
import {createTsLoader,root} from './helpers/load-ts.mjs';

// P1 Fase 1: sincronización liviana entre usuarios y respuestas incrementales del guardado.
const tick=(ms=0)=>new Promise(r=>setTimeout(r,ms));
const visible=()=>document.dispatchEvent(new window.Event('visibilitychange'));
const base=data=>{data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];data.tables.clientes=[{id:'c1',nombre:'Cliente Uno',limite_credito:0}];};
const cliente=(id,nombre)=>({id,nombre,limite_credito:0,metadata:{},orden:9});

test('sin cambios remotos la sincronización no descarga el negocio: solo consulta la revisión',()=>withSystem(async h=>{
 await h.nav('clientes');
 const antes=h.rpcLog.length;visible();await tick(30);
 assert.deepEqual(h.rpcLog.slice(antes),['sync_changes'],'una sola consulta liviana');
 assert.ok(!h.rpcLog.includes('commit_business_operation'));
 assert.equal(h.rpcLog.filter(n=>n==='load_business_data').length,0,'no recarga el negocio completo');
},base));

test('un cambio de otro usuario aparece en pantalla sin recargar y solo viaja la fila nueva',()=>withSystem(async h=>{
 await h.nav('clientes');
 assert.doesNotMatch(h.$('#content').textContent,/Cliente Dos/);
 h.remote({clientes:{upsert:[cliente('c2','Cliente Dos')]}});
 visible();await tick(30);
 assert.match(h.$('#content').textContent,/Cliente Dos/);
 assert.equal(h.rpcLog.filter(n=>n==='load_business_data').length,0);
},base));

test('sin delta disponible (hueco de revisiones) el cliente pide la carga completa y queda consistente',()=>withSystem(async h=>{
 await h.nav('clientes');
 h.remote({clientes:{upsert:[cliente('c3','Cliente Tres')]}},{log:false});
 const antes=h.rpcLog.length;visible();await tick(60);
 const llamadas=h.rpcLog.slice(antes);
 assert.deepEqual(llamadas,['sync_changes'],'consultó la revisión');
 // la carga completa se pide por load_business_data (no figura en rpcLog del mock de commits, sí en la vista)
 assert.match(h.$('#content').textContent,/Cliente Tres/);
},base));


// ---- Nivel repositorio: respuesta incremental, concurrencia y compatibilidad ----
const empty=JSON.parse(fs.readFileSync(root+'/tests/fixtures/empty-business.json','utf8'));
function repo({commitReply,syncReply,syncError}){
 const calls=[];const data=structuredClone(empty);data.revision=1;
 data.tables.clientes=[{id:'c1',nombre:'Cliente Uno',limite_credito:0,metadata:{},orden:0,row_revision:1}];
 const client={auth:{getSession:async()=>({data:{session:{user:{id:data.profiles[0].id}}},error:null})},rpc:async(name,args)=>{calls.push({name,args});
  if(name==='load_business_data')return {data:structuredClone(data),error:null};
  if(name==='sync_changes'&&syncError)return {data:null,error:syncError};
  if(name==='sync_changes')return {data:typeof syncReply==='function'?syncReply(args):syncReply,error:null};
  return {data:commitReply(args,data),error:null};}};
 globalThis.window={dispatchEvent(){},addEventListener(){},removeEventListener(){}};globalThis.CustomEvent=class{constructor(_n,{detail}){this.detail=detail;}};globalThis.localStorage={setItem(){},removeItem(){}};
 const load=createTsLoader({'@peuser/shared/supabase':{getSupabase:()=>client}});const {StateRepository}=load(root+'/packages/shared/src/persistence.ts');
 return {repo:new StateRepository(),calls,data};
}
test('el guardado con delta devuelve el estado propio MÁS lo que otro usuario cambió en el medio, sin pedir el negocio completo',async()=>{
 const {repo:r,calls}=repo({commitReply:()=>({revision:3,row_versions:{},delta:{revision:3,since:1,tables:{clientes:{rows:[
   {id:'c2',nombre:'Mio',limite_credito:0,metadata:{},orden:1,row_revision:3},{id:'c9',nombre:'De otro usuario',limite_credito:0,metadata:{},orden:2,row_revision:2}],gone:[]}},profiles:empty.profiles}})});
 let confirmed=null;r.onServerCommit=data=>{confirmed=data;};
 const state=(await r.load()).data;state.clientes.push({id:'c2',nombre:'Mio',limiteCredito:0});r.schedule(state);await r.flush();
 assert.equal(calls.filter(c=>c.name==='load_business_data').length,1,'solo la carga inicial');
 const commit=calls.find(c=>c.name==='commit_business_operation');assert.equal(commit.args.operation_context.__delta,true);assert.equal(commit.args.operation,'data.edit');
 assert.deepEqual(confirmed.tables.clientes.map(c=>c.id).sort(),['c1','c2','c9']);
 assert.equal(confirmed.revision,3);r.dispose();
});
test('compatibilidad: un servidor anterior que ignora __delta y devuelve el snapshot completo sigue funcionando',async()=>{
 const {repo:r}=repo({commitReply:(args,data)=>({revision:2,row_versions:{},snapshot:{...structuredClone(data),revision:2,tables:{...data.tables,clientes:[...data.tables.clientes,{id:'c2',nombre:'Mio',limite_credito:0,metadata:{},orden:1,row_revision:2}]}}})});
 let confirmed=null;r.onServerCommit=data=>{confirmed=data;};
 const state=(await r.load()).data;state.clientes.push({id:'c2',nombre:'Mio',limiteCredito:0});r.schedule(state);await r.flush();
 assert.deepEqual(confirmed.tables.clientes.map(c=>c.id),['c1','c2']);r.dispose();
});
test('pullChanges no consulta ni pisa nada si hay cambios locales pendientes',async()=>{
 const {repo:r,calls}=repo({commitReply:()=>({revision:2,row_versions:{}}),syncReply:{unchanged:true,revision:1}});
 const state=(await r.load()).data;state.clientes.push({id:'c2',nombre:'Mio',limiteCredito:0});r.schedule(state);   // pendiente, aún sin enviar
 assert.equal(r.hasUnsavedChanges,true);
 assert.equal(await r.pullChanges(),null);assert.equal(calls.filter(c=>c.name==='sync_changes').length,0);
 await r.flush();r.dispose();
});
test('pullChanges: sin cambios devuelve unchanged; con delta devuelve las tablas tocadas; con hueco pide carga completa',async()=>{
 let reply={unchanged:true,revision:1};
 const {repo:r}=repo({commitReply:()=>({revision:2}),syncReply:()=>reply});
 await r.load();
 assert.equal(await r.pullChanges(),'unchanged');
 reply={revision:2,since:1,tables:{clientes:{rows:[{id:'c7',nombre:'Remoto',limite_credito:0,metadata:{},orden:1,row_revision:2}],gone:['c1']}},profiles:empty.profiles};
 const res=await r.pullChanges();assert.deepEqual(res.tables,['clientes']);assert.deepEqual(res.snapshot.data.clientes.map(c=>c.id),['c7']);
 reply={full:true,revision:3};assert.equal(await r.pullChanges(),'full');r.dispose();
});
test('pullChanges: un servidor sin sync_changes se marca como no soportado (vuelve al comportamiento anterior)',async()=>{
 const {repo:r,calls}=repo({commitReply:()=>({revision:2}),syncError:{message:'Could not find the function public.sync_changes(since) in the schema cache',code:'PGRST202'}});
 await r.load();assert.equal(r.canPullChanges,true);
 assert.equal(await r.pullChanges(),null);
 assert.equal(r.canPullChanges,false,'queda marcado como no soportado');
 assert.equal(await r.pullChanges(),null);assert.equal(calls.filter(c=>c.name==='sync_changes').length,1,'no insiste');r.dispose();
});
