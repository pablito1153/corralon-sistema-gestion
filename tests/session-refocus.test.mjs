import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {JSDOM} from 'jsdom';
import {createTsLoader,root} from './helpers/load-ts.mjs';

test('volver a la pestaña (SIGNED_IN repetido) no reinicia el sistema si la identidad no cambió',async()=>{
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost:3000',pretendToBeVisual:true});const {window}=dom;
 for(const key of ['window','document','localStorage','HTMLElement','Node','Event'])Object.defineProperty(globalThis,key,{value:key==='window'?window:window[key],configurable:true,writable:true});
 const identity={userId:'u1',name:'Dueño QA',email:'owner@example.invalid',role:'owner',roleId:'dueno',businessConfigured:true,branchCount:1,branchIds:[],allBranches:true,modules:[],actions:[]};
 let listener,serverIdentity=identity,rpcCalls=0;
 const client={auth:{getSession:async()=>({data:{session:{user:{id:'u1'}}},error:null}),onAuthStateChange:callback=>{listener=callback;return {data:{subscription:{unsubscribe(){}}}};}},
  rpc:async()=>{rpcCalls++;return {data:structuredClone(serverIdentity),error:null};}};
 const load=createTsLoader({'@peuser/shared/supabase':{getSupabase:()=>client}});
 const {BusinessSession,useBusinessIdentity}=load(root+'/apps/sistema/src/components/business-session.tsx');
 let mounts=0,unmounts=0;
 function Probe(){const id=useBusinessIdentity();React.useEffect(()=>{mounts++;return()=>{unmounts++;};},[id]);return React.createElement('p',{id:'privado'},id.name);}
 const {createRoot}=await import('react-dom/client'),{flushSync}=await import('react-dom');
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const until=async(condition,message)=>{for(let i=0;i<300;i++){if(condition())return;await sleep(10);}assert.fail(message);};
 const refocus=async event=>{const before=rpcCalls;listener(event,{});await until(()=>rpcCalls>before,'no se volvió a verificar la identidad');await sleep(100);};
 const app=createRoot(document.getElementById('root'));
 try{
  flushSync(()=>app.render(React.createElement(BusinessSession,null,React.createElement(Probe))));await until(()=>document.getElementById('privado')&&mounts===1,'no cargó el sistema');
  assert.equal(document.getElementById('privado').textContent,'Dueño QA');assert.equal(mounts,1);
  await refocus('SIGNED_IN');await refocus('SIGNED_IN');
  assert.equal(mounts,1,'el sistema no debe volver a montarse');assert.equal(unmounts,0);
  serverIdentity={...identity,name:'Dueño renombrado'};await refocus('USER_UPDATED');
  await until(()=>document.getElementById('privado').textContent==='Dueño renombrado','la identidad nueva no se mostró');assert.equal(mounts,2);
 }finally{flushSync(()=>app.unmount());window.close();}
});

test('con una sesión guardada se muestra "Verificando tu sesión" y no el formulario de ingreso',async()=>{
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost:3000',pretendToBeVisual:true});const {window}=dom;
 for(const key of ['window','document','localStorage','HTMLElement','Node','Event'])Object.defineProperty(globalThis,key,{value:key==='window'?window:window[key],configurable:true,writable:true});
 window.localStorage.setItem('sb-proyecto-auth-token','{}');
 let release;const client={auth:{getSession:()=>new Promise(resolve=>{release=()=>resolve({data:{session:null},error:null});}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},rpc:async()=>({data:null,error:null})};
 const load=createTsLoader({'@peuser/shared/supabase':{getSupabase:()=>client}});const {BusinessSession}=load(root+'/apps/sistema/src/components/business-session.tsx');
 const {createRoot}=await import('react-dom/client'),{flushSync}=await import('react-dom');const app=createRoot(document.getElementById('root'));
 const until=async(condition)=>{for(let i=0;i<300;i++){if(condition())return;await new Promise(resolve=>setTimeout(resolve,10));}assert.fail('no se llegó al estado esperado');};
 try{
  flushSync(()=>app.render(React.createElement(BusinessSession,null,React.createElement('p',null,'privado'))));
  await until(()=>/Verificando tu sesión/.test(document.body.textContent));assert.equal(document.getElementById('auth-email'),null);
  release();await until(()=>document.getElementById('auth-email'));
 }finally{flushSync(()=>app.unmount());window.close();}
});
