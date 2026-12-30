import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// P2 · E4 Avisos útiles: D3 (sin alerta de agotado con mínimo 0), prioridad de avisos con acción, agrupación, lectura al abrir la pantalla y menos interrupciones.
const tick=(ms=0)=>new Promise(r=>setTimeout(r,ms));
const prod=(codigo,minimo,stock)=>({codigo,nombre:'Art '+codigo,categoria:'Materiales',unidad:'Unidad',costo:10,estado:'activo',por_encargo:false,stock_minimo:minimo,_stock:stock});
function base(data,{avisos=[]}={}){
 const t=data.tables;
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 const lista=[prod('SIN',0,0),prod('CON',5,0),prod('BAJO',5,3)];
 t.productos=lista.map(({_stock,...p})=>p);
 t.stock_sucursal=lista.map(p=>({id:JSON.stringify([p.codigo,'qa']),producto_codigo:p.codigo,sucursal:'qa',cantidad:p._stock}));
 t.notificaciones=avisos;
}
const aviso=(id,modulo,texto,extra={})=>({id,fecha:'2026-11-23',hora:'10:00',modulo,texto,sucursales:null,leido_por:[],metadata:{},...extra});
const abrirAvisos=async h=>{await h.click('#btn-bell');await tick(20);};

test('D3: un artículo agotado con mínimo 0 no genera alerta; con mínimo > 0 sí',()=>withSystem(async h=>{
 await h.nav('inicio');
 const txt=h.$('#content').textContent;
 assert.doesNotMatch(txt,/Art SIN/,'mínimo 0 y sin stock: sin alerta');
 assert.match(txt,/Art CON/);assert.match(txt,/Art BAJO/);
 assert.match(h.$('#bell-count').textContent,/^2$/,'el contador solo cuenta las alertas reales');
},base));

test('las alertas extensas se muestran de a diez con «Ver más»',()=>withSystem(async h=>{
 await h.nav('inicio');await abrirAvisos(h);
 assert.equal(document.querySelectorAll('#modal-body tbody tr').length,10);
 const mas=h.$('#alertas-mas');assert.match(mas.textContent,/7 alerta\(s\) más de 17/);
 await h.click(mas);assert.equal(document.querySelectorAll('#modal-body tbody tr').length,17);assert.equal(document.getElementById('alertas-mas'),null);
},data=>{base(data);const t=data.tables;for(let i=0;i<15;i++){const c='M'+i;t.productos.push({codigo:c,nombre:'Mín '+c,categoria:'Materiales',unidad:'Unidad',costo:10,estado:'activo',por_encargo:false,stock_minimo:5});t.stock_sucursal.push({id:JSON.stringify([c,'qa']),producto_codigo:c,sucursal:'qa',cantidad:0});}}));

test('al entrar no aparece ningún cartel de avisos: se cuentan solo en la campanita',async()=>{
 await withSystem(async h=>{
  await tick(30);assert.doesNotMatch(document.getElementById('toast-wrap').textContent,/aviso\(s\) sin leer/);
 },base);
 await withSystem(async h=>{
  await tick(30);assert.doesNotMatch(document.getElementById('toast-wrap').textContent,/aviso\(s\) sin leer/);assert.match(document.getElementById('bell-count')?.textContent||'',/^[1-9]/,'la campanita muestra el número');
 },d=>base(d,{avisos:[aviso('a1','caja','Cobrar seña en Caja: pedido PV-9')]}));
});
