import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// P2 · E2 Despacho claro: tarjetas clickeables, pestaña inicial con trabajo, «Entregados hoy» en galpón, confirmación (D4), distintivos y rótulos.
const tick=(ms=0)=>new Promise(r=>setTimeout(r,ms));
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const hoyAr=new Date().toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'});
const dia=n=>{const x=new Date();x.setDate(x.getDate()+n);return iso(x);};
function base(data){
 const t=data.tables;
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 t.zonas_entrega=[{id:'z1',nombre:'Centro',rural:false,flete_fijo:0,km_default:0}];
 t.clientes=[{id:'cliente',nombre:'Cliente QA',direccion:'Calle QA 100',localidad:'Villa QA',telefono:'3850000000',zona_id:'z1',limite_credito:0}];
 t.productos=[{codigo:'P',nombre:'Cemento QA',categoria:'Materiales',unidad:'Bolsa',costo:100,estado:'activo',por_encargo:false,metadata:{ivaPct:21}}];
 t.stock_sucursal=[{id:'["P","qa"]',producto_codigo:'P',sucursal:'qa',cantidad:20}];
}
const ent=(id,{fecha=dia(0),estado='pendiente',hist=hoyAr,extra={},meta={}}={})=>({id,cliente_id:'cliente',sucursal:'qa',direccion:'Retira en galpón',fecha_prevista:fecha,estado,observaciones:id,historial:[{estado,fecha:hist,usuario:'QA'}],metadata:{tipo:'inmediata',despacho:'galpon',...meta},...extra});
function conEntregas(lista){return data=>{base(data);data.tables.entregas=lista;data.tables.entrega_items=lista.map(x=>({id:JSON.stringify([x.id,0]),entrega_id:x.id,codigo:'P',nombre:'Cemento QA',cantidad:2,orden:0}));};}
const tabActiva=()=>document.querySelector('#content .tab-btn.active')?.dataset.rtab;
const kpi=txt=>[...document.querySelectorAll('#content .kpi')].find(k=>k.textContent.includes(txt));

test('Despacho abre en la pestaña con trabajo y no recuerda una pestaña vieja al volver desde otra sección',()=>withSystem(async h=>{
 await h.nav('entregas');assert.equal(tabActiva(),'retiro','hay retiros pendientes');
 await h.click('[data-rtab="tablero"]');assert.equal(tabActiva(),'tablero');
 await h.nav('inicio');await h.nav('entregas');assert.equal(tabActiva(),'retiro','al volver abre otra vez donde hay trabajo');
},conEntregas([ent('a')])));

test('sin retiros pendientes abre el reparto/tablero',()=>withSystem(async h=>{
 await h.nav('entregas');assert.equal(tabActiva(),'tablero');
},conEntregas([])));

test('las tarjetas de Despacho llevan a su pestaña (solo navegación, sin escribir)',()=>withSystem(async h=>{
 await h.nav('entregas');await h.click('[data-rtab="hojas"]');
 await h.click(kpi('Retira en galpón'));assert.equal(tabActiva(),'retiro');
 await h.click('[data-rtab="hojas"]');await h.click(kpi('Para repartir'));assert.equal(tabActiva(),'tablero');
 assert.equal(h.commits.length,0);
 await h.nav('inicio');await h.click(kpi('Entregas pendientes'));assert.match(document.getElementById('content').textContent,/Despacho por galpón/);
},conEntregas([ent('a')])));

test('Retira en galpón muestra «Entregados hoy» y no lo mezcla con lo entregado en días anteriores',()=>withSystem(async h=>{
 await h.nav('entregas');
 const titulo=h.$('#retiro-hoy-titulo');assert.match(titulo.textContent,/Entregados hoy \(1\)/);
 const tarjetas=[...document.querySelectorAll('#content .kanban-card')].map(c=>c.dataset.id);
 assert.deepEqual(tarjetas,['pend','hoy'],'primero lo pendiente y después lo entregado hoy; el de otro día queda en el archivo');
},conEntregas([ent('pend'),ent('hoy',{estado:'entregado'}),ent('viejo',{estado:'entregado',hist:'20/10/2026'})])));

test('D4: «Entregar todo» pide confirmar indicando a quién y qué, y no entrega si se rechaza',()=>withSystem(async h=>{
 const mensajes=[];let ok=false;const previo=globalThis.confirm;globalThis.confirm=m=>{mensajes.push(m);return ok;};
 try{
  await h.nav('entregas');await h.click('.entrega-ya');await tick(20);
  assert.equal(mensajes.length,1);assert.match(mensajes[0],/Cliente QA/);assert.match(mensajes[0],/Cemento QA × 2/);assert.match(mensajes[0],/galpón/);assert.match(mensajes[0],/No se puede deshacer/);assert.doesNotMatch(mensajes[0],/Se descuenta del stock/); // ya se descontó al cobrar (23/12/2026)
  assert.equal(h.data.tables.entregas[0].estado,'pendiente');assert.equal(h.commits.length,0);
  ok=true;await h.click('.entrega-ya');await tick(30);
  assert.equal(h.data.tables.entregas[0].estado,'entregado');
  assert.match(document.body.textContent,/Retiro en galpón registrado/);assert.doesNotMatch(document.body.textContent,/en mostrador registrada/);
 }finally{globalThis.confirm=previo;}
},conEntregas([ent('a')])));

test('distintivos y orden: lo atrasado o listo para despachar va primero y se rotula la venta de mostrador frente al pedido',()=>withSystem(async h=>{
 await h.nav('entregas');
 const cards=[...document.querySelectorAll('#content .kanban-card')];
 assert.deepEqual(cards.map(c=>c.dataset.id).slice(0,2),['vieja','lista'],'atrasada y lista para despachar primero');
 assert.match(cards[0].textContent,/Atrasada 3 días/);assert.match(cards[1].textContent,/Lista para despachar/);
},conEntregas([ent('normal',{extra:{pedido_numero:7}}),ent('lista',{estado:'listo_despacho',extra:{pedido_numero:8}}),ent('vieja',{fecha:dia(-3),extra:{pedido_numero:9}}),ent('pedv',{fecha:dia(0),extra:{pedido_venta_numero:41}})])));
