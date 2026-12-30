import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import React from 'react';
import {JSDOM, VirtualConsole} from 'jsdom';
import {createTsLoader, root} from './helpers/load-ts.mjs';
import {answerConfirmations} from './helpers/confirm-dialog.mjs';

async function withSystem(run) {
  const data = JSON.parse(await fs.readFile(root + '/tests/fixtures/empty-business.json', 'utf8'));
  const monday = new Date(); monday.setHours(0,0,0,0); monday.setDate(monday.getDate() - (monday.getDay()+6)%7);
  const date = [monday.getFullYear(), String(monday.getMonth()+1).padStart(2,'0'), String(monday.getDate()).padStart(2,'0')].join('-');
  data.tables.sucursales = [{id:'qa',nombre:'Sucursal QA',activa:true}];
  data.tables.empleados = [
    {id:'chofer',nombre:'Chofer QA',puesto:'Chofer',sucursal:'qa',activo:true},
    {id:'sin-jornadas',nombre:'Sin jornadas',puesto:'Operario',sucursal:'qa',activo:true},
    {id:'normal',nombre:'Sueldo normal',puesto:'Operario',sucursal:'qa',activo:true},
    {id:'cero',nombre:'Neto cero',puesto:'Operario',sucursal:'qa',activo:true}
  ];
  data.tables.configuracion_empresa[0].puestos = [{nombre:'Operario',valorDia:30000}];
  data.tables.configuracion_empresa[0].transporte.pctChofer = 10;
  data.tables.asistencias = ['normal','cero'].map(id=>({id:'as-'+id,empleado_id:id,fecha:date,turno:'mañana',ingreso:'08:00',salida:'12:00'}));
  data.tables.adelantos_sueldo = [
    {id:'ad-invalido',empleado_id:'sin-jornadas',fecha:date,monto:1000},
    {id:'ad-normal',empleado_id:'normal',fecha:date,monto:1000},
    {id:'ad-cero',empleado_id:'cero',fecha:date,monto:15000}
  ];
  data.tables.viajes_proveedor = [{id:'viaje',fecha:date,chofer_id:'chofer',motivo:'Viaje QA',pago_chofer:25000,pagado_chofer:null,
    egresos:[{id:'reintegro',fecha:date,descripcion:'Comida',abona:'chofer',cantidad:1,pu:1000}]}];
  data.tables.fletes = [{id:'flete',numero:1,fecha:date,chofer_id:'chofer',detalle:'Flete QA',empresa:'QA',neto_tn:1,tarifa:10000,tramos:[],egresos:[],factura:{},pagado_chofer:null}];
  data.tables.trabajos_transporte = [{id:'interno',fecha:date,chofer_id:'chofer',detalle:'Interno QA',modo:'fijo',tarifa:20000,pagado_chofer:null}];
  data.tables.adelantos_chofer = [{id:'ad-chofer',fecha:date,empleado_id:'chofer',monto:500,descontado:null}];
  const errors=[], commits=[], confirmations=[];
  const virtualConsole=new VirtualConsole(); virtualConsole.on('jsdomError',e=>errors.push(e.message));
  const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'http://localhost:3000',pretendToBeVisual:true,virtualConsole});
  const {window}=dom;
  for(const key of ['window','document','localStorage','HTMLElement','HTMLInputElement','HTMLSelectElement','Node','MutationObserver','CustomEvent','Event','MouseEvent','AbortController','AbortSignal'])
    Object.defineProperty(globalThis,key,{value:key==='window'?window:window[key],configurable:true,writable:true});
  globalThis.addEventListener=window.addEventListener.bind(window);
  globalThis.removeEventListener=window.removeEventListener.bind(window);
  globalThis.requestAnimationFrame=cb=>setTimeout(()=>cb(Date.now()),1); globalThis.cancelAnimationFrame=clearTimeout;
  globalThis.matchMedia=window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
  let accept=true;
  globalThis.confirm=message=>{confirmations.push(message);return accept;}; globalThis.alert=()=>{};globalThis.scrollX=0;globalThis.scrollY=0;globalThis.scrollTo=window.scrollTo=()=>{}; answerConfirmations(window);
  const {DOMAIN_MODELS}=createTsLoader()(root+'/packages/shared/src/domain-schema.ts');
  const client={
    auth:{getSession:async()=>({data:{session:{user:{id:data.profiles[0].id}}},error:null}),signOut:async()=>({error:null})},
    rpc:async(name,args)=>{
      if(name==='load_business_data')return {data:structuredClone(data),error:null};
      assert.ok(['commit_business_changes','commit_business_operation'].includes(name),name); commits.push(structuredClone(args));
      const row_versions={}; data.revision++;
      for(const [table,change] of Object.entries(args.changes)){
        const model=DOMAIN_MODELS.find(m=>m.table===table), key=model.columns[model.key].column;
        row_versions[table]={};
        for(const item of change.upsert){
          const rows=data.tables[table], index=rows.findIndex(r=>String(r[key])===String(item[key]));
          const next={...item,row_revision:data.revision}; if(index<0)rows.push(next);else rows[index]=next;
          row_versions[table][String(item[key])]=data.revision;
        }
        data.tables[table]=data.tables[table].filter(r=>!change.delete.includes(r[key]));
      }
      return {data:{revision:data.revision,row_versions},error:null};
    }
  };
  const load=createTsLoader({'@peuser/shared/supabase':{getSupabase:()=>client}});
  const {Shell}=load(root+'/apps/sistema/src/components/shell.tsx'), {mountSystem}=load(root+'/apps/sistema/src/engine/runtime.ts');
  const {createRoot}=await import('react-dom/client'), {flushSync}=await import('react-dom');
  const originalError=console.error; console.error=(...args)=>errors.push(args.map(String).join(' '));
  const app=createRoot(document.getElementById('root'));let dispose;
  const $=selector=>{const e=document.querySelector(selector);assert.ok(e,selector);return e;};
  const click=async selector=>{
    const e=typeof selector==='string'?$(selector):selector;
    await e.onclick.call(e,new window.MouseEvent('click',{bubbles:true}));
  };
  try{
    flushSync(()=>app.render(React.createElement(Shell)));
    dispose=await mountSystem({userId:data.profiles[0].id,name:'Propietario QA',email:'owner@example.invalid',role:'owner',roleId:'dueno',businessConfigured:true,branchCount:1,branchIds:[],allBranches:true,modules:[],actions:[]});
    await run({$,click,data,commits,confirmations,setAccept:value=>{accept=value;},nav:id=>click('[data-nav="'+id+'"]')});
    assert.deepEqual(errors,[]);
  }finally{dispose?.();flushSync(()=>app.unmount());console.error=originalError;dom.window.close();}
}

test('cancelar pago de chofer conserva viajes, fletes, trabajos, reintegros y adelantos incluso tras otro guardado',()=>withSystem(async ({$,click,nav,data,commits,setAccept})=>{
  await nav('transporte');await click('[data-trtab="sueldos"]');
  assert.equal(document.querySelectorAll('.trs-item').length,5);
  const before=structuredClone(data.tables), writes=commits.length;
  setAccept(false);await click('#trs-pagar');await click('#sp-confirmar');document.getElementById('modal-close').click();setAccept(true);
  await click('[data-trtab="resumen"]');await click('[data-trtab="sueldos"]');
  assert.equal(document.querySelectorAll('.trs-item').length,5);
  assert.equal(commits.length,writes);
  await nav('configuracion');await click('#cfg-tj-nuevo');$('#tarjeta-nombre').value='Guardado posterior';await click('#tarjeta-crear');
  assert.deepEqual(Object.keys(commits.at(-1).changes),['configuracion_empresa']);
  for(const table of ['viajes_proveedor','fletes','trabajos_transporte','adelantos_chofer','pagos_chofer'])assert.deepEqual(data.tables[table],before[table],table);
}));

test('confirmar pago de chofer guarda solo los conceptos elegidos junto con la liquidación',()=>withSystem(async ({$,click,nav,data,commits})=>{
  await nav('transporte');await click('[data-trtab="sueldos"]');
  $('.trs-item[data-tipo="flete"]').checked=false;
  $('.trs-item[data-tipo="interno"]').checked=false;
  await click('#trs-pagar');await click('#sp-confirmar');
  const changes=commits.at(-1).changes, payment=changes.pagos_chofer.upsert[0];
  assert.equal(payment.neto,25500);
  assert.equal(changes.viajes_proveedor.upsert[0].pagado_chofer,payment.id);
  assert.equal(changes.viajes_proveedor.upsert[0].egresos[0].reintegrado,payment.id);
  assert.equal(changes.adelantos_chofer.upsert[0].descontado,payment.id);
  assert.equal(changes.fletes,undefined);assert.equal(changes.trabajos_transporte,undefined);
  assert.equal(data.tables.fletes[0].pagado_chofer,null);
  assert.equal(document.querySelectorAll('.trs-item').length,2);
}));

test('sueldo negativo se bloquea antes de confirmar y no descuenta adelantos ni afecta caja',()=>withSystem(async ({click,nav,data,commits,confirmations})=>{
  await nav('personal');await click('[data-ptab="sueldos"]');
  const writes=commits.length, before=structuredClone(data.tables.adelantos_sueldo);
  await click('.sueldo-pagar[data-e="sin-jornadas"]');
  assert.equal(confirmations.length,0);
  assert.equal(commits.length,writes);
  assert.deepEqual(data.tables.adelantos_sueldo,before);
  assert.equal(data.tables.liquidaciones_sueldo.length,0);
  assert.equal(data.tables.movimientos_manuales.length,0);
  assert.match(document.body.textContent,/adelantos superan el sueldo bruto/i);
  await nav('configuracion');await click('#cfg-tj-nuevo');document.getElementById('tarjeta-nombre').value='Guardado posterior';await click('#tarjeta-crear');
  assert.deepEqual(Object.keys(commits.at(-1).changes),['configuracion_empresa']);
}));

test('sueldo normal descuenta adelanto y neto cero liquida sin generar egreso de caja',()=>withSystem(async ({click,nav,data,commits})=>{
  await nav('personal');await click('[data-ptab="sueldos"]');
  await click('.sueldo-pagar[data-e="normal"]');document.getElementById('sp-detalle').value='Caja chica';await click('#sp-confirmar');
  let changes=commits.at(-1).changes;
  assert.equal(changes.liquidaciones_sueldo.upsert[0].neto,14000);
  assert.equal(changes.movimientos_manuales.upsert[0].monto,14000);
  assert.equal(changes.adelantos_sueldo.upsert[0].metadata.descontadoEn,changes.liquidaciones_sueldo.upsert[0].id);
  await click('.sueldo-pagar[data-e="cero"]');await click('#sp-confirmar');
  changes=commits.at(-1).changes;
  assert.equal(changes.liquidaciones_sueldo.upsert[0].neto,0);
  assert.equal(changes.movimientos_manuales,undefined);
  assert.equal(data.tables.movimientos_manuales.length,1);
  assert.equal(changes.adelantos_sueldo.upsert[0].metadata.descontadoEn,changes.liquidaciones_sueldo.upsert[0].id);
}));
