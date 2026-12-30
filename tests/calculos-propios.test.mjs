import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';

// 18/12/2026 · Cálculos propios de la calculadora de materiales: los cargan el dueño y el administrador general en Configuración.
const shared=createTsLoader()(root+'/packages/shared/src/material-calculator.ts');
const revoque={id:'calc_1',nombre:'Revoque grueso',base:'m2cm',espesor:2,activa:true,nota:'',materiales:[{nombre:'Cemento',cantidad:4,unidad:'bolsas de 50 kg',desperdicio:0,redondear:true},{nombre:'Arena',cantidad:1.1,unidad:'m³',desperdicio:10,redondear:false}]};

test('un cálculo propio multiplica la medida por la cantidad de cada material y descarta los datos rotos',()=>{
 const r=shared.calculateCustom(revoque,50,2);
 assert.equal(r.items[0].cantidad,4);// 50 m² × 2 cm = 1 m³ × 4 bolsas
 assert.equal(r.items[1].cantidad,1.21);
 assert.match(r.items[1].nota,/10% de desperdicio/);
 assert.throws(()=>shared.calculateCustom(revoque,0),/medida/);
 const leidos=shared.readCalculatorSettings({personalizadas:[revoque,{id:'x',nombre:'Sin materiales',materiales:[]},'basura']});
 assert.equal(leidos.personalizadas.length,1);
 assert.equal(leidos.pared.ladrillosPorM2,60);
});

test('el catálogo web muestra los cálculos propios activos como pestañas de la calculadora',()=>{
 const load=createTsLoader({'next/link':({children,...props})=>React.createElement('a',props,children),'./catalog-context':{useCatalog:()=>({categories:[],products:[],business:{calculadoras:{personalizadas:[revoque,{...revoque,id:'calc_2',nombre:'Oculto QA',activa:false}]}},quote:[],addItem(){},openQuote(){},whatsappUrl:()=>'#'})}});
 const {Calculator}=load(root+'/apps/catalogo/src/components/calculator.tsx');
 const html=renderToStaticMarkup(React.createElement(Calculator));
 assert.match(html,/Revoque grueso/);
 assert.doesNotMatch(html,/Oculto QA/);
});

test('el dueño agrega un cálculo en Configuración y aparece en la calculadora del punto de venta',()=>withSystem(async h=>{
 await h.nav('configuracion');
 await h.click('#cfg-calc-nuevo');
 h.$('#cp-nombre').value='Carpeta QA testing';
 h.$('#cp-base').value='m2';
 const fila=h.$('#cp-materiales .calc-propio-mat');
 fila.querySelector('.cpm-nombre').value='Cemento';
 fila.querySelector('.cpm-cantidad').value='0.3';
 const unidad=fila.querySelector('.cpm-unidad-sel');unidad.value='otra';unidad.onchange();
 fila.querySelector('.cpm-unidad').value='bolsas';
 await h.click('#cp-guardar');
 await new Promise(r=>setTimeout(r,20));
 assert.match(h.$('#content').textContent,/Carpeta QA testing/);
 await h.nav('pos');
const boton=[...document.querySelectorAll('#content button')].find(b=>/Calculadora de materiales/.test(b.textContent));
 boton.click();
 const modo=h.$('#calc-modo');
 const opcion=[...modo.options].find(o=>o.textContent==='Carpeta QA testing');
 assert.ok(opcion,'falta el cálculo propio en el punto de venta');
 modo.value=opcion.value;modo.onchange();
 const area=h.$('#calc-area');area.value='10';area.oninput();
 assert.match(h.$('#calc-resultado').textContent,/Cemento\s*3\s*bolsas/);
},data=>{const t=data.tables;t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];const d=new Date(),iso=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0,usuario:'Cajera QA',turno:'mañana',fecha_apertura:iso,hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];}));

// 23/12/2026 · Cada material se carga como se vende y, con espesor, por m² del trabajo.
const losa={id:'calc_l',nombre:'Losa',base:'m2cm',espesor:12,activa:true,nota:'',materiales:[{nombre:'Arena',cantidad:.06,unidad:'m³',desperdicio:0,redondear:false,por:'espesor'},{nombre:'Cemento',cantidad:.84,unidad:'bolsas de 50 kg',desperdicio:0,redondear:true,por:'espesor'},{nombre:'Malla',cantidad:.08,unidad:'unidades',desperdicio:0,redondear:true,por:'m2'}]};
test('losa: arena por m³ y cemento siguen al espesor; la malla solo a los m²',()=>{
 const [leida]=shared.readCustomCalculators([losa]);
 assert.deepEqual(shared.calculateCustom(leida,40).items.map(i=>i.cantidad),[2.4,34,4]);
 assert.deepEqual(shared.calculateCustom(leida,40,15).items.map(i=>i.cantidad),[3,42,4]);
 for(const u of ['m³','m3','kg','litros','metros cúbicos'])assert.ok(shared.unitAllowsDecimals(u),u);
 for(const u of ['bolsas de 50 kg','unidades','cajas de 2 m²'])assert.ok(!shared.unitAllowsDecimals(u),u);
});
test('una calculadora anterior (por m³) da lo mismo al pasarla a por m²',()=>{
 const nueva={...revoque,materiales:revoque.materiales.map(m=>shared.materialPerSquareMeter(m,revoque.espesor))};
 for(const [m2,cm] of [[50,2],[37,1.5],[120,3]])assert.deepEqual(shared.calculateCustom(nueva,m2,cm).items,shared.calculateCustom(revoque,m2,cm).items);
});
test('el dueño carga la losa con unidades de una lista y el redondeo se acomoda; al reabrirla conserva todo',()=>withSystem(async h=>{
 await h.nav('configuracion');await h.click('#cfg-calc-nuevo');
 h.$('#cp-nombre').value='Losa';h.$('#cp-base').value='m2cm';h.$('#cp-espesor').value='12';
 for(const [i,m] of losa.materiales.entries()){
  if(i)await h.click('#cp-agregar');
  const f=[...document.querySelectorAll('#cp-materiales .calc-propio-mat')][i];
  f.querySelector('.cpm-nombre').value=m.nombre;f.querySelector('.cpm-cantidad').value=String(m.cantidad);
  const u=f.querySelector('.cpm-unidad-sel');u.value=m.unidad;u.onchange();
  assert.equal(f.querySelector('.cpm-redondear').value,m.redondear?'1':'0');
  if(m.por==='m2')f.querySelector('.cpm-por-espesor').value='0';
 }
 await h.click('#cp-guardar');await new Promise(r=>setTimeout(r,20));
 const fila=h.data.tables.configuracion_empresa[0],[g]=(fila.calculadoras??fila.metadata?.calculadoras).personalizadas;
 assert.deepEqual(g.materiales.map(m=>[m.nombre,m.cantidad,m.unidad,m.redondear,m.por]),losa.materiales.map(m=>[m.nombre,m.cantidad,m.unidad,m.redondear,m.por]));
 await h.click([...document.querySelectorAll('#cfg-calculadoras tr')].find(r=>r.textContent.includes('Losa')).querySelector('button'));
 assert.deepEqual([...document.querySelectorAll('.cpm-unidad-sel')].map(x=>x.value),['m³','bolsas de 50 kg','unidades']);
 assert.deepEqual([...document.querySelectorAll('.cpm-por-espesor')].map(x=>x.value),['1','1','0']);
 assert.match(h.$('#cp-ejemplo').textContent,/0,6 m³ de Arena/);
},data=>{data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];}));

// 18/12/2026 · Configuración más ordenada: una lista sin números; cada calculadora se abre para modificarla.
test('las calculadoras se listan sin números y cada una se modifica por separado',()=>withSystem(async h=>{
 await h.nav('configuracion');
 const card=h.$('#cfg-calculadoras');
 assert.equal(card.querySelectorAll('input').length,0,'la lista no muestra campos');
 assert.match(card.textContent,/Contrapiso[\s\S]*Pared de ladrillos[\s\S]*Pintura/);
 await h.click('[data-calc-modificar="contrapiso"]');
 h.$('#cf-cementoPorM3').value='8';
 await h.click('#cf-guardar');await new Promise(r=>setTimeout(r,20));
 const fila0=h.data.tables.configuracion_empresa[0],guardado=fila0.calculadoras??fila0.metadata?.calculadoras;
 assert.equal(guardado.contrapiso.cementoPorM3,8);
 assert.equal(guardado.rubros,undefined,'no fija los rubros si no se tocaron');
 assert.match(h.$('[data-calc="contrapiso"]').textContent,/Valores cambiados/);
 await h.click('[data-calc-modificar="contrapiso"]');
 await h.click('#cf-fabrica');assert.equal(h.$('#cf-cementoPorM3').value,'7');
 await h.close();
 await h.click('#cfg-calc-rubros');
 assert.ok(document.getElementById('cr-form'),'abre los rubros en una ventana aparte');
},data=>{data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];}));
