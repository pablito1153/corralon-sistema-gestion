import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withSystem} from './helpers/system-harness.mjs';

// Correcciones de la prueba en producción del 16/12/2026 (R7, R8, R10, R34, barra de Configuración y «Total acreditado»).
const iso=delta=>{const d=new Date();d.setDate(d.getDate()+delta);return d.toISOString().slice(0,10);};
function seed(d){
  const t=d.tables;d.profiles[0].rol_id='dueno';
  t.categorias=[{nombre:'Materiales'}];t.ofertas=[];
  t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  t.productos=[
    {codigo:'Z1',nombre:'Zócalo QA',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:false},
    {codigo:'A1',nombre:'arena QA',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:false},
    {codigo:'C1',nombre:'Cemento QA',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:false}];
  t.stock_sucursal=['Z1','A1','C1'].map(c=>({id:JSON.stringify([c,'qa']),producto_codigo:c,sucursal:'qa',cantidad:5}));
  t.listas_precios=[{id:'pos',nombre:'Mostrador',margen_pct:20,overrides:{}},{id:'pedidos',nombre:'Pedidos',margen_pct:50,overrides:{}}];
  t.clientes=[{id:'c1',nombre:'Cliente QA',limite_credito:0}];
}
const lleno=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new window.Event('input',{bubbles:true}));e.dispatchEvent(new window.Event('change',{bubbles:true}));};
const precioCarrito=()=>[...document.querySelectorAll('#content .cart-row')].map(r=>r.textContent.replace(/\s+/g,' '));

test('R7 · el listado del Punto de venta está en orden alfabético (sin distinguir mayúsculas ni tildes)',()=>withSystem(async h=>{
  await h.nav('pos');
  const nombres=[...document.querySelectorAll('#content .product-pick .pname')].map(e=>e.textContent.trim());
  assert.deepEqual(nombres,['arena QA','Cemento QA','Zócalo QA']);
},seed));

test('R10 · «Precio y costo» guarda el margen individual del artículo',()=>withSystem(async h=>{
  await h.nav('inventario');await h.click('.inv-ver[data-codigo="C1"]');await h.click('#inv-rapido');
  const modo=document.getElementById('ar-precio-modo-pos');
  assert.match(modo.options[0].textContent,/20% de la lista/);
  lleno('ar-margen','40');
  assert.equal(document.getElementById('ar-precio-pos').value,'1400');
  assert.match(modo.options[0].textContent,/40% individual/);
  await h.click('#ar-ok');
  assert.equal(h.commits.length,1);
  assert.equal(Number(h.commits[0].changes.productos.upsert[0].margen_pct),40);
},seed));

test('R8 · el Punto de venta muestra y cobra el precio con la oferta vigente; una oferta de otra sucursal o vencida no se aplica',()=>withSystem(async h=>{
  await h.nav('pos');
  const pick=document.querySelector('.product-pick[data-codigo="C1"]');
  assert.match(pick.querySelector('.pprice').textContent.replace(/\s+/g,' '),/1\.200.*1\.080/,'precio de lista tachado y precio con oferta');
  assert.doesNotMatch(document.querySelector('.product-pick[data-codigo="A1"] .pprice').textContent,/1\.080/,'oferta de otra sucursal');
  assert.doesNotMatch(document.querySelector('.product-pick[data-codigo="Z1"] .pprice').textContent,/1\.080|900/,'oferta vencida');
  await h.click(pick.querySelector('.pick-add'));
  assert.match(precioCarrito().join(' '),/oferta/);
  assert.match(document.getElementById('content').textContent.replace(/\s+/g,' '),/1\.080/);
},d=>{seed(d);d.tables.ofertas=[
  {id:'of1',producto_codigo:'C1',tipo:'porcentaje',valor:10,desde:iso(-1),hasta:iso(1),sucursales:[],activa:true},
  {id:'of2',producto_codigo:'A1',tipo:'porcentaje',valor:10,desde:iso(-1),hasta:iso(1),sucursales:['otra'],activa:true},
  {id:'of3',producto_codigo:'Z1',tipo:'precio_fijo',valor:900,desde:iso(-5),hasta:iso(-2),sucursales:[],activa:true}];}));

test('R34 · «Imprimir / PDF» de la ficha imprime la ventana emergente sola y la hoja de impresión la muestra',()=>withSystem(async h=>{
  await h.nav('cuentascorrientes');await h.click('.cc-ver[data-ccid="c1"]');
  let impresiones=0;const original=window.print;window.print=()=>{impresiones++;assert.ok(document.body.classList.contains('imprimiendo-modal'));};
  try{ await h.click('#cc-imprimir'); }finally{ window.print=original; }
  assert.equal(impresiones,1);
  window.dispatchEvent(new window.Event('afterprint'));
  assert.ok(!document.body.classList.contains('imprimiendo-modal'),'se limpia al terminar de imprimir');
  const css=readFileSync(new URL('../apps/sistema/src/app/print.css',import.meta.url),'utf8');
  assert.match(css,/body\.imprimiendo-modal #app[^{]*\{display:none!important;\}/);
  assert.match(css,/body\.imprimiendo-modal #modal-overlay\.open\{display:block!important/);
},d=>{seed(d);d.tables.cuenta_corriente_movimientos=[{id:'["c1",0]',cliente_id:'c1',fecha:'2026-12-01',tipo:'venta',monto:1000,comprobante:'#10',observacion:'',usuario:'QA'}];}));

test('la barra de accesos de Configuración no queda en las demás secciones',()=>withSystem(async h=>{
  await h.nav('configuracion');
  assert.ok(document.querySelector('#content .cfg-nav'),'Configuración la muestra');
  for(const s of ['pos','clientes','reportes']){ await h.nav(s); assert.equal(document.querySelectorAll('#content .cfg-nav').length,0,s); }
  await h.nav('configuracion');
  assert.equal(document.querySelectorAll('#content .cfg-nav').length,1,'al volver aparece una sola vez');
},seed));

test('Control de transferencias: «Total acreditado» no suma las pendientes ni las que no impactaron',()=>withSystem(async h=>{
  await h.nav('cajadiaria');await h.click('[data-ctab="transferencias"]');
  const kpi=[...document.querySelectorAll('#content .kpi')].find(k=>/Total acreditado/.test(k.textContent));
  assert.ok(kpi,'existe el indicador');
  assert.match(kpi.querySelector('.value').textContent,/\$\s?300\b/);
},d=>{seed(d);d.tables.movimientos_caja=[['m1','acreditada',300],['m2','pendiente',550],['m3','rechazada',100]].map(([id,acreditacion,monto])=>(
  {id,tipo:'venta',canal:'pos',sucursal:'qa',medio_pago:'Transferencia',monto,fecha:'2026-12-16',hora:'10:00',usuario:'QA',acreditacion,pedido_numero:null,pedido_venta_numero:null,metadata:{}}));}));
