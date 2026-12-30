import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// P2 · E3 Caja segura: conteo ciego para todos (D1), observación obligatoria ante diferencias (D2), confirmaciones y aviso bajo costo (D5).
const tick=(ms=0)=>new Promise(r=>setTimeout(r,ms));
const hoy=(()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');})();
function base(data,{rol='dueno'}={}){
 const t=data.tables;data.profiles[0].rol_id=rol;
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:1000,usuario:'x',turno:'mañana',fecha_apertura:hoy,hora_apertura:'08:00',metadata:{sesionId:'s'}}];
 t.productos=[{codigo:'QA',nombre:'Material QA',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:false}];
}
const abrirCierre=async h=>{await h.nav('cajadiaria');await h.click([...document.querySelectorAll('#content button')].find(b=>b.textContent.trim()==='Cerrar turno'));};

test('D1: el Dueño cuenta a ciegas: campos vacíos y esperado oculto hasta ingresar el conteo',()=>withSystem(async h=>{
 await abrirCierre(h);
 assert.equal(h.$('#cd-contado').value,'');assert.equal(h.$('#cd-cheques-monto').value,'');assert.equal(h.$('#cd-cheques-cant').value,'');
 assert.equal(h.$('#cd-revelar').style.display,'none','el esperado no se ve antes de contar');
 h.enter('#cd-contado','900');
 assert.notEqual(h.$('#cd-revelar').style.display,'none');assert.match(h.$('#cd-revelar').textContent,/Efectivo esperado/);assert.match(h.$('#cd-diff-preview').textContent,/-\s?\$\s?100|100/);
},base));

test('D2: cualquier diferencia exige observación; sin diferencia se cierra sin ella',async()=>{
 await withSystem(async h=>{
  await abrirCierre(h);
  h.enter('#cd-contado','900');h.enter('#cd-fondo','0');h.enter('#cd-cheques-monto','0');h.enter('#cd-cheques-cant','0');
  await h.click('#cd-confirmar-cierre');await tick(20);
  assert.equal(h.data.tables.cierres_caja?.length||0,0,'no cierra sin observación');assert.match(document.body.textContent,/escribí una observación/);
  h.$('#cd-obs').value='Faltaron 100 por un vuelto';await h.click('#cd-confirmar-cierre');await tick(20);
  assert.equal(h.data.tables.cierres_caja.length,1);assert.equal(h.data.tables.cierres_caja[0].diferencia,-100);
 },base);
 await withSystem(async h=>{
  await abrirCierre(h);
  h.enter('#cd-contado','1000');h.enter('#cd-fondo','0');h.enter('#cd-cheques-monto','0');h.enter('#cd-cheques-cant','0');
  await h.click('#cd-confirmar-cierre');await tick(20);
  assert.equal(h.data.tables.cierres_caja.length,1,'sin diferencia no hace falta observación');
 },base);
});

test('D2: una diferencia de cheques también exige observación (aunque el efectivo coincida)',()=>withSystem(async h=>{
 await abrirCierre(h);
 h.enter('#cd-contado','1000');h.enter('#cd-fondo','0');h.enter('#cd-cheques-monto','5000');h.enter('#cd-cheques-cant','1');
 await h.click('#cd-confirmar-cierre');await tick(20);
 assert.equal(h.data.tables.cierres_caja?.length||0,0);assert.match(document.body.textContent,/escribí una observación/);
},base));

test('cheques vacíos cuentan como 0; cargar solo uno de los dos campos se rechaza',async()=>{
 await withSystem(async h=>{
  await abrirCierre(h);
  h.enter('#cd-contado','1000');h.enter('#cd-fondo','0');
  await h.click('#cd-confirmar-cierre');await tick(20);
  assert.equal(h.data.tables.cierres_caja.length,1,'sin cheques no hace falta escribir 0');
  assert.deepEqual(h.data.tables.cierres_caja[0].metadata.chequesContado,{monto:0,cantidad:0});
 },base);
 await withSystem(async h=>{
  await abrirCierre(h);
  h.enter('#cd-contado','1000');h.enter('#cd-fondo','0');h.enter('#cd-cheques-monto','5000');
  await h.click('#cd-confirmar-cierre');await tick(20);
  assert.equal(h.data.tables.cierres_caja?.length||0,0,'importe sin cantidad no cierra');assert.match(document.body.textContent,/Contá los cheques físicos/);
 },base);
});

test('confirmaciones: un modal que no cambió se cierra sin preguntar y uno con datos pide confirmar',()=>withSystem(async h=>{
 const mensajes=[];const previo=globalThis.confirm;globalThis.confirm=m=>{mensajes.push(m);return true;};
 try{
  await abrirCierre(h);await h.click('#modal-close');await tick(10);
  assert.equal(mensajes.length,0,'sin cambios no se pregunta');assert.equal(document.getElementById('modal-overlay').classList.contains('open'),false);
  await abrirCierre(h);h.enter('#cd-contado','5');h.enter('#cd-contado','');await h.click('#modal-close');await tick(10);
  assert.equal(mensajes.length,0,'tipear y volver al valor inicial tampoco pregunta');
  await abrirCierre(h);h.enter('#cd-contado','5');await h.click('#modal-close');await tick(10);
  assert.equal(mensajes.length,1,'con datos cargados sí pregunta');
 }finally{globalThis.confirm=previo;}
},base));

function conRolSinCostos(data){base(data);const r=structuredClone(data.tables.roles.find(x=>x.id==='dueno'));r.id='sin_costos';r.acciones=r.acciones.filter(a=>a!=='verCostos');data.tables.roles.push(r);data.profiles[0].rol_id='sin_costos';}
test('D5: precio manual menor al costo avisa (sin bloquear) solo a quien ve costos',async()=>{
 await withSystem(async h=>{
  await h.nav('inventario');await h.click('#inv-nuevo');
  h.enter('#ar-costo','1000');h.enter('#ar-precio-pos','800');
  assert.match(h.$('#ar-precio-aviso-pos').textContent,/menor al costo/);
  h.enter('#ar-precio-pos','1500');assert.equal(h.$('#ar-precio-aviso-pos').textContent,'');
  h.enter('#ar-precio-pos','800');
  h.$('#ar-cod').value='NB';h.$('#ar-nom').value='Bajo costo';h.$('#ar-cat').value='Materiales';await h.click('#ar-ok');await tick(20);
  assert.ok(h.data.tables.productos.some(p=>p.codigo==='NB'),'el guardado no se bloquea');
 },base);
 await withSystem(async h=>{
  await h.nav('inventario');await h.click('#inv-nuevo');
  assert.equal(document.getElementById('ar-costo'),null,'no ve costos');assert.equal(document.querySelector('[id^="ar-precio-aviso"]'),null,'ni avisos que los insinúen');
 },conRolSinCostos);
});
