import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import React from 'react';
import {JSDOM,VirtualConsole} from 'jsdom';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {answerConfirmations} from './helpers/confirm-dialog.mjs';

async function withPOS(run,{role='owner',kmRate=2000}={}) {
  const data=JSON.parse(await fs.readFile(root+'/tests/fixtures/empty-business.json','utf8'));
  data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  data.tables.clientes=[{id:'cliente',nombre:'Cliente QA',limite_credito:0,zona_id:'urbana',direccion:'Dirección QA'}];
  data.tables.productos=[{codigo:'QA',nombre:'Material QA',categoria:'Materiales',unidad:'Unidad',costo:role==='owner'?100:0,estado:'activo',por_encargo:false}];
  data.tables.stock_sucursal=[{id:'["QA","qa"]',producto_codigo:'QA',sucursal:'qa',cantidad:20}];
  data.tables.zonas_entrega=[
    {id:'urbana',nombre:'Zona urbana',rural:false,flete_fijo:5000,km_default:0},
    {id:'rural',nombre:'Zona rural',rural:true,flete_fijo:0,km_default:8},
    {id:'sin-tarifa',nombre:'Sin tarifa sugerida',rural:false,flete_fijo:0,km_default:0}
  ];
  data.tables.configuracion_empresa[0].flete={precioKmRural:kmRate,recargoRural:99999,pctDefault:0};
  data.profiles[0].rol_id=role==='owner'?'dueno':'vendedor_pos';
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
    dispose=await mountSystem({userId:data.profiles[0].id,name:'Propietario QA',email:'owner@example.invalid',role:role==='owner'?'owner':'staff',roleId:role==='owner'?'dueno':'vendedor_pos',businessConfigured:true,branchCount:1,branchIds:[],allBranches:true,modules:[],actions:[]});
  }
  const $=selector=>{const e=document.querySelector(selector);assert.ok(e,selector);return e;};
  const click=async selector=>{const e=typeof selector==='string'?$(selector):selector;if(typeof e.onclick==='function')await e.onclick.call(e,new window.MouseEvent('click',{bubbles:true}));else e.click();};
  const change=async(selector,value)=>{const e=$(selector);e.value=String(value);await e.onchange.call(e,{target:e,currentTarget:e});};
  const close=async()=>{if(document.getElementById('modal-close'))await click('#modal-close');};
  const nav=id=>click('[data-nav="'+id+'"]');
  const input=async(selector,value)=>{const e=$(selector);e.value=String(value);await e.oninput.call(e,{target:e,currentTarget:e});};
  const prepare=async()=>{await nav('pos');await change('#pos-cliente','cliente');await click('.product-pick');await change('input[name=pos-modalidad][value=reparto]','reparto');};
  try{
    await mount();await run({$,click,change,input,prepare,close,nav,data,commits,reload:async()=>{dispose();flushSync(()=>app.unmount());await mount();}});
    assert.deepEqual(errors,[]);
    if(process.env.PEUSER_QA_CAPTURE)await fs.writeFile(process.env.PEUSER_QA_CAPTURE,JSON.stringify({initial,commits,final:data},null,2));
  }finally{dispose?.();if(app)flushSync(()=>app.unmount());console.error=originalError;dom.window.close();}
}


test('reparto permite precio específico, actualiza el total sin perder el foco y conserva la cotización',()=>withPOS(async ({$,prepare,input,click,data})=>{
  await prepare();assert.equal($('#pos-env-flete-modo').value,'fijo');
  const field=$('#pos-env-costo');field.focus();await input('#pos-env-costo',7200);
  assert.equal(document.activeElement,field);assert.equal($('#pos-env-costo'),field);
  assert.match($('#pos-total').textContent,/7.300/);
  await click('.product-pick');assert.equal($('#pos-env-costo').value,'7200');assert.match($('#pos-total').textContent,/7.400/);
  await click('#pos-submit');
  assert.equal(data.tables.ventas[0].entrega.costoEnvio,7200);assert.equal(data.tables.ventas[0].entrega.fleteModo,'fijo');
  assert.equal(data.tables.ventas[0].total,7400);
}));

test('camino rural se elige independientemente del barrio y calcula kilómetros decimales por la tarifa',()=>withPOS(async ({$,prepare,change,input,click,data})=>{
  await prepare();await change('#pos-env-flete-modo','rural');await input('#pos-env-km',12.5);
  assert.equal($('#pos-env-costo').disabled,true);assert.equal($('#pos-env-costo').value,'25000');
  assert.match($('#pos-env-calculo').textContent,/12[,.]5/);assert.match($('#pos-env-calculo').textContent,/2.000/);
  assert.match($('#pos-total').textContent,/25.100/);
  await click('#pos-submit');const sale=data.tables.ventas[0];
  assert.equal(sale.entrega.zonaId,'urbana');assert.equal(sale.entrega.fleteModo,'rural');assert.equal(sale.entrega.km,12.5);
  assert.equal(sale.entrega.precioKm,2000);assert.equal(sale.entrega.costoEnvio,25000);assert.equal(sale.total,25100);
}));

test('las zonas sugieren el flete, una zona sin tarifa limpia el anterior y retiro no cobra envío',()=>withPOS(async ({$,prepare,change,input,click,data})=>{
  await prepare();await change('#pos-env-zona','rural');
  assert.equal($('#pos-env-flete-modo').value,'rural');assert.equal($('#pos-env-km').value,'8');assert.equal($('#pos-env-costo').value,'16000');
  await change('#pos-env-zona','sin-tarifa');assert.equal($('#pos-env-flete-modo').value,'fijo');assert.equal($('#pos-env-costo').value,'0');
  await input('#pos-env-costo',5000);await change('input[name=pos-modalidad][value=retiro]','retiro');
  await click('#pos-submit');assert.equal(data.tables.ventas[0].total,100);assert.deepEqual(data.tables.ventas[0].entrega,{tipo:'retiro'});
}));

test('rural sin distancia y precios específicos negativos no se guardan',()=>withPOS(async ({prepare,change,input,click,commits,data})=>{
  await prepare();await change('#pos-env-flete-modo','rural');await input('#pos-env-km',0);await click('#pos-submit');
  assert.equal(commits.length,0);assert.equal(data.tables.ventas.length,0);
  await change('#pos-env-flete-modo','fijo');await input('#pos-env-costo',-1);await click('#pos-presupuesto');
  assert.equal(commits.length,0);assert.equal(data.tables.presupuestos.length,0);
}));

test('rural sin tarifa configurada no se presupone gratis',()=>withPOS(async ({prepare,change,input,click,data})=>{
  await prepare();await change('#pos-env-flete-modo','rural');await input('#pos-env-km',10);await click('#pos-presupuesto');
  assert.equal(data.tables.presupuestos.length,0);assert.match(document.body.textContent,/tarifa.*kilómetro/i);
},{kmRate:0}));

test('el presupuesto rural mantiene tarifa e importe al reabrir y convertirlo en venta',()=>withPOS(async ({$,prepare,change,input,click,close,nav,data,reload})=>{
  await prepare();await change('#pos-env-flete-modo','rural');await input('#pos-env-km',12.5);await click('#pos-presupuesto');
  assert.equal(data.tables.presupuestos[0].metadata.entrega.costoEnvio,25000);
  data.tables.configuracion_empresa[0].flete.precioKmRural=3000;await reload();await close();await nav('pos');
  await click([...document.querySelectorAll('#content button')].find(e=>e.textContent.includes('Presupuestos vigentes')));
  await click([...document.querySelectorAll('.modal button')].find(e=>e.textContent.includes('Modificar')));
  assert.equal($('#pos-env-km').value,'12.5');assert.equal($('#pos-env-costo').value,'25000');
  assert.match($('#pos-env-calculo').textContent,/2.000/);
  await click('#pos-submit');assert.equal(data.tables.ventas[0].entrega.precioKm,2000);assert.equal(data.tables.ventas[0].entrega.costoEnvio,25000);
}));

test('el vendedor puede cotizar el flete sin habilitar precios o costos de productos',()=>withPOS(async ({$,prepare,change,input,click,data})=>{
  await prepare();assert.equal(document.querySelector('.pprice'),null);await input('#pos-env-costo',4500);
  assert.match($('#pos-flete-cotizado').textContent,/4.500/);assert.equal(document.getElementById('pos-total'),null);
  await change('#pos-env-flete-modo','rural');await input('#pos-env-km',3);
  assert.equal($('#pos-env-costo').value,'6000');await click('#pos-submit');
  assert.equal(data.tables.ventas[0].entrega.costoEnvio,6000);
},{role:'seller'}));

const dmy=(d,year=d.getFullYear())=>String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')+'/'+year;
const daysFromToday=n=>{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()+n);return d;};

test('la fecha prevista del reparto se normaliza a dd/mm/aaaa y un texto inválido no se guarda',()=>withPOS(async ({$,prepare,change,input,click,commits,data})=>{
  await prepare();
  await input('#pos-env-fecha','31/02/2026');await change('#pos-env-fecha','31/02/2026');await click('#pos-submit');
  assert.equal(commits.length,0);assert.equal(data.tables.ventas.length,0);
  const tomorrow=daysFromToday(1);
  const typed=tomorrow.getDate()+'-'+(tomorrow.getMonth()+1);
  await input('#pos-env-fecha',typed);await change('#pos-env-fecha',typed);
  assert.equal($('#pos-env-fecha').value,dmy(tomorrow));
  await click('#pos-submit');assert.equal(data.tables.ventas[0].entrega.fechaPrevista,dmy(tomorrow));
}));

test('una fecha sin año que ya pasó este año se toma como la del año siguiente y el año de dos dígitos se completa',()=>withPOS(async ({$,prepare,change})=>{
  const yesterday=daysFromToday(-1);
  await prepare();
  if(yesterday.getMonth()!==1||yesterday.getDate()!==29){
    await change('#pos-env-fecha',yesterday.getDate()+'/'+(yesterday.getMonth()+1));
    assert.equal($('#pos-env-fecha').value,dmy(yesterday,yesterday.getFullYear()+1));
  }
  await change('#pos-env-fecha','10/1/27');assert.equal($('#pos-env-fecha').value,'10/01/2027');
  await change('#pos-env-fecha','31/02');assert.equal($('#pos-env-fecha').value,'31/02');
}));

test('al tipear la fecha se pone la barra sola después del día y del mes',()=>withPOS(async ({$,prepare,input,change,click,data})=>{
  await prepare();
  for(const [typed,shown] of [['1','1'],['14','14/'],['141','14/1'],['1411','14/11/'],['14112','14/11/2'],['14112027','14/11/2027'],['141120279','14/11/2027'],['5/3','5/3'],['5/3/','5/3/'],['14-11-27','14/11/27']]){
    await input('#pos-env-fecha',typed);assert.equal($('#pos-env-fecha').value,shown,typed);
  }
  await input('#pos-env-fecha','1411');const campo=$('#pos-env-fecha');await campo.onchange.call(campo,{target:campo,currentTarget:campo});
  const year=(()=>{const t=new Date();t.setHours(0,0,0,0);const f=new Date(t.getFullYear(),10,14);return f>=t?t.getFullYear():t.getFullYear()+1;})();
  assert.equal($('#pos-env-fecha').value,'14/11/'+year);
  await click('#pos-submit');assert.equal(data.tables.ventas[0].entrega.fechaPrevista,'14/11/'+year);
}));

test('el ticket de retiro inmediato lleva montos aunque el vendedor no vea importes; el de reparto sigue sin ellos',()=>withPOS(async ({$,nav,change,click})=>{
  await nav('pos');await change('#pos-cliente','cliente');await click('.product-pick');await click('#pos-submit');
  const retiro=$('.print-doc.ticket').textContent;
  assert.ok(retiro.includes('Precio ($)')&&retiro.includes('Importe ($)')&&retiro.includes('Recibí conforme'));
  await nav('pos');await change('#pos-cliente','cliente');await click('.product-pick');await change('input[name=pos-modalidad][value=reparto]','reparto');await click('#pos-submit');
  const reparto=$('.print-doc.ticket').textContent;
  assert.ok(!reparto.includes('Precio ($)')&&reparto.includes('Los importes los informa Caja'));
},{role:'seller'}));
