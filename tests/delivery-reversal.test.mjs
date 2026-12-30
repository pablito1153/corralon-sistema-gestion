import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';
const {deliveryStateChange,DELIVERY_STATES}=createTsLoader()(root+'/packages/shared/src/delivery-state.ts');
const actor={usuario:'Operador QA',usuarioId:'qa',fecha:'15/10/2026',hora:'10:15',registradoEn:'2026-10-15T13:15:00Z'};
test('salir de Entregado hacia cualquier estado anterior exige motivo, sin aceptar espacios ni exceso de longitud',()=>{
 for(const next of DELIVERY_STATES.filter(s=>s!=='entregado')){
  for(const reason of ['',null,' \t\n ','\u00a0','\u200b','a'.repeat(1001)])assert.throws(()=>deliveryStateChange('entregado',next,actor,reason),/Explicá/);
  const log=deliveryStateChange('entregado',next,actor,'  Error al registrar la entrega  ');
  assert.equal(log.motivo,'Error al registrar la entrega');assert.equal(log.estadoAnterior,'entregado');assert.equal(log.estado,next);assert.equal(log.usuarioId,'qa');assert.equal(log.hora,'10:15');
 }
});
test('avanzar no pide motivo; volver a cualquier etapa anterior sí, también antes de Entregado',()=>{
 assert.equal(deliveryStateChange('entregado','entregado',actor),null);
 assert.equal(deliveryStateChange('en_reparto','entregado',actor).motivo,undefined);
 assert.equal(deliveryStateChange('pendiente','listo_despacho',actor).motivo,undefined);
 assert.throws(()=>deliveryStateChange('listo_despacho','pendiente',actor),/Explicá/);
 assert.throws(()=>deliveryStateChange('en_preparacion','pendiente',actor,'  '),/Explicá/);
 const log=deliveryStateChange('listo_despacho','pendiente',actor,'Faltaba cargar un artículo');
 assert.equal(log.motivo,'Faltaba cargar un artículo');assert.equal(log.estadoAnterior,'listo_despacho');assert.match(log.detalle,/Retroceso desde Listo para despacho/);
 assert.throws(()=>deliveryStateChange('entregado','inventado',actor,'Motivo válido'),/inválido/);
});
// Lo entregado en días anteriores pasa al archivo: el tablero muestra lo entregado hoy.
const hoy=new Date().toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'});
function seed(data,estado='entregado'){
 data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 data.tables.clientes=[{id:'cliente',nombre:'Cliente reparto'}];
 data.tables.entregas=[{id:'entrega-qa',cliente_id:'cliente',sucursal:'qa',direccion:'Obra QA',estado,historial:[{estado,fecha:hoy,usuario:'Carga original'}],metadata:{tipo:'reparto',aCobrar:10000,cobrado:true}}];
}
const sel='.entrega-estado-sel[data-id="entrega-qa"]';
test('elegir un estado anterior conserva Entregado hasta ingresar y confirmar un motivo',()=>withSystem(async h=>{
 await h.nav('entregas');const before=structuredClone(h.data.tables.entregas[0]),writes=h.commits.length;
 await h.change(sel,'en_reparto');assert.equal(h.$(sel).value,'entregado');assert.ok(document.getElementById('entrega-retroceso-motivo'));
 await h.click('#entrega-retroceso-confirmar');assert.match(h.$('#entrega-retroceso-error').textContent,/Explicá/);
 h.$('#entrega-retroceso-motivo').value=' \n\t ';await h.click('#entrega-retroceso-confirmar');
 assert.equal(h.commits.length,writes);assert.deepEqual(h.data.tables.entregas[0],before);
 h.$('#entrega-retroceso-motivo').value='x'.repeat(1001);await h.click('#entrega-retroceso-confirmar');assert.equal(h.commits.length,writes);
},seed));
test('cancelar el retroceso no deja un cambio que se guarde después al operar en otro módulo',()=>withSystem(async h=>{
 await h.nav('entregas');const before=structuredClone(h.data.tables.entregas[0]);
 await h.change(sel,'pendiente');h.$('#entrega-retroceso-motivo').value='No confirmar';await h.close();
 assert.equal(h.$(sel).value,'entregado');assert.deepEqual(h.data.tables.entregas[0],before);
 await h.nav('configuracion');await h.click('#cfg-tj-nuevo');h.$('#tarjeta-nombre').value='Cambio independiente QA';await h.click('#tarjeta-crear');
 assert.deepEqual(Object.keys(h.commits.at(-1).changes),['configuracion_empresa']);assert.deepEqual(h.data.tables.entregas[0],before);
},seed));
test('confirmar guarda motivo, estados, actor y hora; persiste al recargar y lo muestra en el historial',()=>withSystem(async h=>{
 await h.nav('entregas');await h.change(sel,'en_reparto');
 h.$('#entrega-retroceso-motivo').value='  Se marcó por error; el cliente <b>no recibió</b>  ';await h.click('#entrega-retroceso-confirmar');
 const row=h.data.tables.entregas[0],log=row.historial.at(-1);
 assert.equal(row.estado,'en_reparto');assert.equal(row.historial.length,2);assert.equal(log.motivo,'Se marcó por error; el cliente <b>no recibió</b>');
 assert.equal(log.estadoAnterior,'entregado');assert.equal(log.usuarioId,h.data.profiles[0].id);assert.equal(log.usuario,h.data.profiles[0].nombre);
 assert.match(log.fecha,/^\d{2}\/\d{2}\/\d{4}$/);assert.match(log.hora,/^\d{2}:\d{2}/);assert.ok(Number.isFinite(Date.parse(log.registradoEn)));
 assert.equal(row.metadata.cobrado,true);assert.equal(row.metadata.aCobrar,10000);
 assert.deepEqual(Object.keys(h.commits.at(-1).changes),['entregas']);
 await h.reload();await h.nav('entregas');await h.click('.entrega-detalle[data-id="entrega-qa"]');
 assert.match(h.$('#modal-body').textContent,/Motivo: Se marcó por error; el cliente <b>no recibió<\/b>/);
 assert.equal([...document.querySelectorAll('#modal-body b')].some(b=>b.textContent==='no recibió'),false);
},seed));
test('se exige motivo también al volver varios pasos o corregir una entrega inmediata',async()=>{
 for(const next of ['pendiente','en_preparacion','listo_despacho'])await withSystem(async h=>{
  await h.nav('mostrador');await h.click('[data-mtab="hoy"]');await h.change(sel,next);assert.ok(document.getElementById('entrega-retroceso-motivo'));
  h.$('#entrega-retroceso-motivo').value='Reprogramación del reparto';await h.click('#entrega-retroceso-confirmar');
  assert.equal(h.data.tables.entregas[0].estado,next);assert.equal(h.data.tables.entregas[0].historial.at(-1).motivo,'Reprogramación del reparto');
 },data=>{seed(data);data.tables.entregas[0].metadata.tipo='inmediata';});
});
test('avanzar a Entregado no pide motivo; el retroceso posterior sí lo exige',()=>withSystem(async h=>{
 await h.nav('entregas');await h.change(sel,'entregado');assert.equal(document.getElementById('entrega-retroceso-motivo'),null);
 assert.equal(h.data.tables.entregas[0].estado,'entregado');
 await h.change(sel,'en_reparto');assert.ok(document.getElementById('entrega-retroceso-motivo'));assert.equal(h.data.tables.entregas[0].estado,'entregado');
},data=>seed(data,'en_reparto')));
test('volver desde una etapa intermedia también exige motivo y lo guarda en el historial',()=>withSystem(async h=>{
 await h.nav('entregas');const writes=h.commits.length;
 await h.change(sel,'pendiente');assert.equal(h.data.tables.entregas[0].estado,'listo_despacho');assert.ok(document.getElementById('entrega-retroceso-motivo'));
 await h.click('#entrega-retroceso-confirmar');assert.match(h.$('#entrega-retroceso-error').textContent,/Explicá/);assert.equal(h.commits.length,writes);
 h.$('#entrega-retroceso-motivo').value='Falta un artículo en la carga';await h.click('#entrega-retroceso-confirmar');
 const row=h.data.tables.entregas[0];assert.equal(row.estado,'pendiente');assert.equal(row.historial.at(-1).motivo,'Falta un artículo en la carga');assert.equal(row.historial.at(-1).estadoAnterior,'listo_despacho');
},data=>seed(data,'listo_despacho')));
test('un rol sin permiso no puede forzar el retroceso desde el selector',()=>withSystem(async h=>{
 await h.nav('entregas');assert.equal(h.$(sel).disabled,true);const writes=h.commits.length;
 await h.change(sel,'en_reparto');assert.equal(document.getElementById('entrega-retroceso-motivo'),null);
 assert.equal(h.data.tables.entregas[0].estado,'entregado');assert.equal(h.commits.length,writes);
},data=>{seed(data);const role=structuredClone(data.tables.roles.find(r=>r.id===data.profiles[0].rol_id));role.id='qa_sin_entrega';role.acciones=role.acciones.filter(a=>a!=='entregaEstado');data.tables.roles.push(role);data.profiles[0].rol_id=role.id;}));
