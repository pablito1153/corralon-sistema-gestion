
import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';
function seed(data){
 data.tables.sucursales=[{id:'qa',nombre:'QA',activa:true}];
 data.tables.empleados=[{id:'e',nombre:'Empleado QA',puesto:'Operario',sucursal:'qa',activo:true}];
 data.tables.asistencias=[{id:'as',empleado_id:'e',fecha:'2026-10-15',turno:'mañana',ingreso:'08:00',salida:'12:00'}];
 data.tables.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0,fecha_apertura:'2026-10-16',hora_apertura:'08:00',usuario:'QA'}];
 data.tables.movimientos_manuales=[{id:'manual',caja:'pos',sucursal:'qa',tipo:'ingreso',monto:100,descripcion:'Cambio inicial',fecha:'2026-10-16',hora:'08:05',usuario:'QA'}];
 data.tables.caja_movimientos=[{id:'["[\\"pos\\",\\"qa\\"]",0]',caja_id:'["pos","qa"]',tipo:'ingreso',monto:100,medio_pago:'Efectivo',descripcion:'Cambio inicial',hora:'08:05',metadata:{manualId:'manual'}}];
}
const textButton=(text)=>[...document.querySelectorAll('#content button')].find(b=>b.textContent.includes(text));
test('reverso manual registra compensación y motivo sin modificar el original',()=>withSystem(async h=>{
 const original=structuredClone(h.data.tables.movimientos_manuales[0]);
 await h.nav('cajadiaria');await h.click(textButton('Revertir movimiento manual'));
 h.$('#cr-reason').value='Error de carga verificado';await h.click('#cr-save');
 assert.deepEqual(h.data.tables.movimientos_manuales[0],original);
 assert.equal(h.data.tables.movimientos_manuales[1].tipo,'egreso');
 assert.equal(h.data.tables.movimientos_manuales[1].monto,100);
 assert.equal(h.data.tables.movimientos_manuales[1].metadata.reversoDe,'manual');
 assert.equal(h.commits.at(-1).operation,'cash.reverse');
 assert.deepEqual(h.commits.at(-1).operation_context,{sourceId:'manual',reason:'Error de carga verificado'});
},seed));
test('asistencia ordinaria no muestra edición laboral, adelantos ni correcciones administrativas',()=>withSystem(async h=>{
 await h.nav('personal');await h.click('[data-ptab="empleados"]');
 assert.equal(textButton('+ Nuevo'),undefined);assert.equal(document.querySelector('.puesto-valor'),null);
 await h.click('[data-ptab="adelantos"]');assert.equal(textButton('Registrar adelanto'),undefined);
 await h.click('[data-ptab="historial"]');assert.equal(textButton('Corregir'),undefined);
},data=>{seed(data);data.tables.roles.push({id:'qa-asistencia',nombre:'Solo asistencia',modulos:['personal'],acciones:['asistenciaRegistrar']});data.profiles[0].rol_id='qa-asistencia';}));
test('corrección administrativa exige motivo y envía una operación explícita',()=>withSystem(async h=>{
 await h.nav('personal');await h.click('[data-ptab="historial"]');await h.click(textButton('Corregir'));
 h.$('#asc-in').value='08:15';h.$('#asc-reason').value=' ';const writes=h.commits.length;await h.click('#asc-save');assert.equal(h.commits.length,writes);
 h.$('#asc-reason').value='Revisión de planilla firmada';await h.click('#asc-save');
 assert.equal(h.commits.at(-1).operation,'attendance.correct');
 assert.deepEqual(h.commits.at(-1).operation_context,{reason:'Revisión de planilla firmada'});
 assert.equal(h.data.tables.asistencias[0].ingreso,'08:15');
},seed));
