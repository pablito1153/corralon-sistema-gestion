import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createTsLoader,root} from './helpers/load-ts.mjs';
const empty=JSON.parse(await fs.readFile(root+'/tests/fixtures/empty-business.json','utf8'));
function setup(){
 const calls=[],events=[];let offline=false,conflict=false,revision=0;
 const client={auth:{getSession:async()=>({data:{session:{user:{id:empty.profiles[0].id}}},error:null})},rpc:async(name,args)=>{calls.push({name,args});if(name==='load_business_data')return {data:structuredClone(empty),error:null};if(offline)throw new Error('offline');return conflict?{data:null,error:{message:'revision_conflict'}}:{data:{revision:++revision},error:null};}};
 globalThis.window={dispatchEvent:event=>events.push(event.detail),addEventListener(){},removeEventListener(){}};globalThis.CustomEvent=class{constructor(_name,{detail}){this.detail=detail;}};globalThis.localStorage={setItem(){},removeItem(){}};
 const load=createTsLoader({'@peuser/shared/supabase':{getSupabase:()=>client}});const {StateRepository}=load(root+'/packages/shared/src/persistence.ts');
 return {repo:new StateRepository(),calls,events,client,setOffline:value=>offline=value,setConflict:value=>conflict=value};
}
test('navegar no genera escrituras y un alta envía únicamente filas nuevas',async()=>{
 const {repo,calls}=setup();const state=(await repo.load()).data;repo.schedule(state);await repo.flush();assert.equal(calls.length,1);
 state.clientes.push({id:'client-qa',nombre:'Cliente QA',limiteCredito:0});repo.schedule(state);await repo.flush();const call=calls.at(-1);assert.equal(call.name,'commit_business_operation');assert.equal(call.args.operation,'data.edit');assert.equal(call.args.operation_context.__delta,true);assert.deepEqual(Object.keys(call.args.changes),['clientes']);assert.equal(call.args.expected_revision,0);assert.equal(call.args.payload,undefined);repo.dispose();
});
test('el reintento conserva el identificador para no duplicar una operación',async()=>{
 const {repo,calls,setOffline}=setup();const state=(await repo.load()).data;state.clientes.push({id:'client-qa',nombre:'Cliente QA'});setOffline(true);repo.schedule(state);await repo.flush();assert.equal(repo.hasUnsavedChanges,true);const first=calls.at(-1);setOffline(false);await repo.flush();assert.equal(calls.at(-1).args.request_id,first.args.request_id);assert.equal(repo.hasUnsavedChanges,false);repo.dispose();
});
test('un conflicto detiene las escrituras y conserva los cambios pendientes',async()=>{
 const {repo,calls,events,setConflict}=setup();const state=(await repo.load()).data;state.clientes.push({id:'client-qa',nombre:'Cliente QA'});setConflict(true);repo.schedule(state);await repo.flush();await repo.flush();assert.equal(calls.filter(c=>['commit_business_changes','commit_business_operation'].includes(c.name)).length,1);assert.equal(repo.hasUnsavedChanges,true);assert.equal(events.at(-1).state,'conflict');repo.dispose();
});

test('actualizar avisos remotos no genera escrituras ni borra avisos al guardar otro módulo',async()=>{
 const {repo,client,calls}=setup(),state=(await repo.load()).data,remote=structuredClone(empty);remote.tables.notificaciones=[{id:'remote',fecha:'2026-10-15',hora:'10:00',modulo:'compras',texto:'Pedir material',sucursales:null,leido_por:[],metadata:{tipo:'pedido_proveedor'},row_revision:4}];
 const original=client.rpc;client.rpc=async(name,args)=>name==='load_business_data'?{data:remote,error:null}:original(name,args);
 assert.equal(await repo.refreshNotifications(state),true);assert.equal(state.notificaciones[0].id,'remote');repo.schedule(state);await repo.flush();assert.equal(calls.filter(c=>['commit_business_changes','commit_business_operation'].includes(c.name)).length,0);
 state.clientes.push({id:'other-edit',nombre:'Otro cambio'});repo.schedule(state);await repo.flush();assert.deepEqual(Object.keys(calls.at(-1).args.changes),['clientes']);state.notificaciones[0].leidoPor.push('owner');repo.schedule(state);await repo.flush();assert.equal(calls.at(-1).args.changes.notificaciones.expected.remote,4);assert.deepEqual(calls.at(-1).args.changes.notificaciones.delete,[]);repo.dispose();
});
test('una lectura que termina durante una edición no pisa los avisos ni cambia la base del guardado',async()=>{
 const {repo,client,calls}=setup(),state=(await repo.load()).data;let release;client.rpc=async(name,args)=>{if(name==='load_business_data')return await new Promise(resolve=>{release=resolve;});calls.push({name,args});return {data:{revision:1},error:null};};
 const reading=repo.refreshNotifications(state);state.clientes.push({id:'editing',nombre:'Edición local'});repo.schedule(state);const remote=structuredClone(empty);remote.tables.notificaciones=[{id:'remote',texto:'Nuevo'}];release({data:remote,error:null});assert.equal(await reading,false);assert.equal(state.notificaciones.length,0);await repo.flush();assert.deepEqual(Object.keys(calls.at(-1).args.changes),['clientes']);repo.dispose();
});
test('recargar un documento desde un aviso conserva trabajo local pendiente',async()=>{
 const {repo,client}=setup(),state=(await repo.load()).data;state.clientes.push({id:'editing',nombre:'Edición local'});repo.schedule(state);assert.equal(await repo.refreshBusiness(),null);assert.equal(state.clientes.at(-1).nombre,'Edición local');repo.dispose();
});

test('operación crítica conserva nombre, contexto e identificador al reintentar',async()=>{
 const {repo,client,calls,setOffline}=setup(),state=(await repo.load()).data;
 state.asistencia.push({id:'clock',empleadoId:'qa',fecha:'16/10/2026',turno:'mañana',ingreso:'08:00',salida:''});
 setOffline(true);repo.schedule(state,undefined,{name:'attendance.correct',context:{reason:'Corrección justificada'}});
 await repo.flush();const first=calls.at(-1);assert.equal(first.name,'commit_business_operation');
 assert.equal(first.args.operation,'attendance.correct');setOffline(false);await repo.flush();
 assert.deepEqual(calls.at(-1).args,first.args);repo.dispose();
});
test('confirmación SQL corrige valores locales y rebasa ediciones hechas durante el guardado',async()=>{
 const {repo,client}=setup();let local=(await repo.load()).data,release;
 local.clientes.push({id:'qa',nombre:'Nombre enviado',telefono:'100',limiteCredito:0});
 repo.onServerCommit=(data,base)=>{const {rebaseBusinessState}=createTsLoader()(root+'/packages/shared/src/domain-data.ts');local=rebaseBusinessState(base,local,data);};
 const original=client.rpc;let savedArgs,commits=0;
 client.rpc=async(name,args)=>{
  if(name==='load_business_data')return original(name,args);commits++;
  if(commits===1){savedArgs=structuredClone(args);return new Promise(resolve=>release=resolve);}
  assert.equal(args.changes.clientes.upsert[0].nombre,'Nombre canónico');
  assert.equal(args.changes.clientes.upsert[0].telefono,'200');
  return {data:{revision:2},error:null};
 };
 repo.schedule(local);const saving=repo.flush();
 while(!release)await new Promise(r=>setTimeout(r,1));
 local.clientes[0].telefono='200';repo.schedule(local);
 const remote=structuredClone(empty);remote.revision=1;remote.tables.clientes=[{...savedArgs.changes.clientes.upsert[0],nombre:'Nombre canónico',row_revision:7}];
 release({data:{revision:1,snapshot:remote},error:null});await saving;
 assert.equal(local.clientes[0].nombre,'Nombre canónico');assert.equal(local.clientes[0].telefono,'200');
 assert.equal(commits,2);assert.equal(repo.hasUnsavedChanges,false);repo.dispose();
});

test('un envío rechazado por el servidor no se reintenta en bucle aunque haya cambios nuevos pendientes',async()=>{
 const {repo,client,calls}=setup(),state=(await repo.load()).data;const load=client.rpc;
 client.rpc=async(name,args)=>{
  if(!name.startsWith('commit_'))return load(name,args);
  calls.push({name,args});
  if(calls.length>30)return {data:{revision:1,row_versions:{}},error:null};// corta el bucle si existiera
  return {data:null,error:{code:'42501',message:'La operación no está permitida.'}};
 };
 state.clientes.push({id:'rechazado',nombre:'Cliente QA'});repo.schedule(state);await repo.flush();
 state.clientes.push({id:'nuevo',nombre:'Otro cliente'});repo.schedule(state);await repo.flush();
 assert.ok(calls.length<=4,'envíos al servidor: '+calls.length);
 assert.equal(repo.failureKind,'validation');
});

test('sin conexión el error es legible y al reconectar se avisa que lo pendiente quedó guardado',async()=>{
 const {repo,events,setOffline}=setup();const state=(await repo.load()).data;let recovered=0;repo.onRecovered=()=>{recovered++;};
 state.clientes.push({id:'client-offline',nombre:'Cliente sin conexión'});setOffline(true);repo.schedule(state);await repo.flush();
 assert.equal(repo.failureKind,'network');assert.doesNotMatch(repo.errorMessage,/TypeError|Failed to fetch/);assert.match(repo.errorMessage,/Sin conexión/);
 assert.doesNotMatch(events.at(-1).message,/TypeError|Failed to fetch/);assert.equal(recovered,0);
 setOffline(false);await repo.flush();assert.equal(repo.hasUnsavedChanges,false);assert.equal(recovered,1);
 state.clientes.push({id:'client-online',nombre:'Cliente normal'});repo.schedule(state);await repo.flush();assert.equal(recovered,1,'un guardado normal no es una recuperación');repo.dispose();
});
