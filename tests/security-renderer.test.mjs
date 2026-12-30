import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {withSystem} from './helpers/system-harness.mjs';
import {createTsLoader,root} from './helpers/load-ts.mjs';
const seed=data=>{
 data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 data.tables.clientes=[{id:"qa' <cliente>",nombre:'Cliente con comillas',telefono:"');window.__securityAuditXss=true;//",limite_credito:0}];
};
test('teléfono e identificador de cliente se conservan como datos al abrir la ficha y compartir',()=>withSystem(async h=>{
 window.open=()=>null;window.__securityAuditXss=false;
 await h.nav('clientes');
 await h.click([...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Ver ficha'));
 assert.match(h.$('.modal').textContent,/Cliente con comillas/);
 await h.click([...document.querySelectorAll('.modal button')].find(b=>b.textContent.includes('WhatsApp')));
 assert.equal(window.__securityAuditXss,false);
 await h.click([...document.querySelectorAll('.modal button')].find(b=>b.textContent.includes('Editar datos')));
 assert.equal(h.$('#nc-tel').value,"');window.__securityAuditXss=true;//");
 assert.equal(h.commits.length,0);
},seed));
test('renderer ignora código inline, etiquetas ejecutables y enlaces con protocolos activos',()=>withSystem(async()=>{
 const {createMarkupRenderer}=createTsLoader()(root+'/packages/shared/src/react-renderer.tsx');
 const renderer=createMarkupRenderer(),host=document.createElement('div');document.body.append(host);
 try{
  renderer.render(host,'<button id="evil" onclick="window.__securityAuditXss=true">No ejecutar</button><img src="x" onerror="window.__securityAuditXss=true"><a id="link" href="java&#x09;script:alert(1)">Enlace</a><iframe srcdoc="script"></iframe><script>window.__securityAuditXss=true</script>');
  assert.equal(host.querySelector('#evil').onclick,null);
  assert.equal(host.querySelector('img').onerror,null);
  assert.equal(host.querySelector('#link').hasAttribute('href'),false);
  assert.equal(host.querySelector('iframe,script'),null);
 }finally{renderer.dispose();host.remove();}
},seed));
test('eventos registrados preservan this, event, promesas, return false y renders repetidos',()=>withSystem(async()=>{
 const {createMarkupRenderer}=createTsLoader()(root+'/packages/shared/src/react-renderer.tsx');
 const renderer=createMarkupRenderer(),host=document.createElement('div');document.body.append(host);
 let calls=0,element;
 try{
  const attrs=renderer.action('click',async function(event){assert.equal(event.type,'click');element=this;await Promise.resolve();calls++;return 42;});
  const html='<button '+attrs+'>Seguro</button>';
  renderer.render(host,html);const first=host.querySelector('button');
  assert.equal(await first.onclick(new Event('click')),42);assert.equal(element,first);
  renderer.render(host,html);assert.equal(await host.querySelector('button').onclick(new Event('click')),42);assert.equal(calls,2);
  const anchor='<a href="#" '+renderer.action('click',function(){return false;})+'>Acción</a>';
  renderer.render(host,anchor);const event=new MouseEvent('click',{bubbles:true,cancelable:true});
  host.querySelector('a').dispatchEvent(event);assert.equal(event.defaultPrevented,true);
  assert.throws(()=>renderer.action('error',()=>{}),/Evento no permitido/);
 }finally{renderer.dispose();host.remove();}
},seed));
test('controlador y renderer no evalúan código ni generan atributos de eventos ejecutables',async()=>{
 for(const path of ['apps/sistema/src/engine/runtime.ts','packages/shared/src/react-renderer.tsx']){
  const text=await fs.readFile(root+'/'+path,'utf8');
  assert.doesNotMatch(text,/\beval\s*\(|new\s+Function\s*\(/);
  assert.doesNotMatch(text,/\bon(?:click|change|input|keydown|submit)\s*=\s*["']/);
 }
});
