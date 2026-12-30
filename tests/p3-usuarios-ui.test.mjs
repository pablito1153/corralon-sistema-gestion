import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// P3 (cliente) · R3 enlace de recuperación, R4 cambio de correo (la validación real es de la Edge Function: tests/r4-edge-email),
// R6 vinculación manual usuario ↔ empleado. Pruebas DOM con backend simulado.
const VID='22222222-2222-4222-8222-222222222222';
function seed(d){
  const t=d.tables;d.profiles[0].rol_id='dueno';
  t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  t.empleados=[{id:'e1',nombre:'Empleada Uno',puesto:'Cajero',telefono:'',sucursal:'qa',activo:true,licencia:{},cnrt:{}},{id:'e2',nombre:'Empleado Dos',puesto:'Peón',telefono:'',sucursal:'qa',activo:true,licencia:{},cnrt:{},usuario_id:'99999999-9999-4999-8999-999999999999'}];
  d.profiles.push({id:VID,nombre:'Vendedor QA',email:'v@qa.invalid',rol_id:'vendedor_pos',activo:true,todas_sucursales:true,comision_pos:0,comision_pedidos:0});
}
const abrir=async h=>{await h.nav('usuarios');await h.click('.usr-editar[data-id="'+VID+'"]');};

test('R3 · «Enviar enlace de recuperación» pide confirmación y usa Supabase Auth (sin mostrar ni guardar contraseñas)',()=>withSystem(async h=>{
  await abrir(h);
  globalThis.confirm=()=>false;await h.click('#uf-reset');assert.equal(h.resets.length,0,'sin confirmar no se envía nada');
  globalThis.confirm=()=>true;await h.click('#uf-reset');
  assert.equal(h.resets.length,1);assert.equal(h.resets[0].email,'v@qa.invalid');assert.ok(h.resets[0].opts.redirectTo);
  assert.ok(!document.querySelector('#uf-password').value,'el formulario no muestra ninguna contraseña');
},seed));

test('R4 · el Dueño puede cambiar el acceso (correo → usuario): pide motivo y lo envía a la función; sin cambio no se pide motivo',()=>withSystem(async h=>{
  await abrir(h);
  assert.ok(!document.getElementById('uf-email').disabled);
  document.getElementById('uf-email').value='Vendedor.QA';
  globalThis.__motivoConfirmacion='La persona perdió acceso a su correo anterior';
  await h.click('#uf-save');
  assert.equal(h.userSaves.length,1);assert.equal(h.userSaves[0].email,'vendedor.qa@usuarios.corralondonpeuser.com.ar');assert.match(h.userSaves[0].motivoCorreo,/perdió acceso/);
  await abrir(h);await h.click('#uf-save');
  assert.equal(h.userSaves.length,2);assert.equal(h.userSaves[1].motivoCorreo,undefined);
  delete globalThis.__motivoConfirmacion;
},seed));

test('R4 · el correo de uno mismo y el del Dueño no se editan desde la interfaz',()=>withSystem(async h=>{
  await h.nav('usuarios');await h.click('.usr-editar[data-id="'+h.data.profiles[0].id+'"]');
  assert.ok(document.getElementById('uf-email').disabled);
},seed));

test('R6 · «También es empleado»: vincula a mano, ofrece solo empleados libres y no vincula nada por su cuenta',()=>withSystem(async h=>{
  await abrir(h);
  const opciones=[...document.querySelectorAll('#uf-empleado option')].map(o=>o.value);
  assert.deepEqual(opciones,['','__nueva','e1'],'una cuenta vieja sin ficha la conserva; e2 ya está vinculado a otra persona');
  assert.equal(h.data.tables.empleados[0].usuario_id,undefined,'nada vinculado antes de elegir');
  document.getElementById('uf-empleado').value='e1';
  await h.click('#uf-save');
  assert.equal(h.userSaves.length,1);
  assert.equal(h.commits.length,1);
  const emp=h.commits[0].changes.empleados.upsert.find(e=>e.id==='e1');
  assert.equal(emp.usuario_id,VID);
  assert.deepEqual(Object.keys(h.commits[0].changes).filter(t=>t!=='empleados'),[],'solo toca la ficha del empleado: sin sueldos ni movimientos');
},seed));

test('R6 · una cuenta con ficha no puede quedarse sin ficha; sí cambiarla por otra libre',()=>withSystem(async h=>{
  await abrir(h);
  assert.equal(document.getElementById('uf-empleado').value,'e1');
  const opciones=[...document.querySelectorAll('#uf-empleado option')].map(o=>o.value);
  assert.deepEqual(opciones,['__nueva','e1'],'sin opción «sin ficha»');
},d=>{seed(d);d.tables.empleados[0].usuario_id=VID;}));

test('Crear usuario: se ve la contraseña escrita y se crea su ficha de empleado con puesto y sucursal',()=>withSystem(async h=>{
  await h.nav('usuarios');await h.click('#usr-nuevo');
  assert.equal(document.getElementById('uf-password').type,'text','el dueño ve la contraseña que escribe');
  assert.equal(document.getElementById('uf-empleado').value,'__nueva','por defecto crea la ficha');
  assert.ok(![...document.querySelectorAll('#uf-empleado option')].some(o=>o.value===''),'una cuenta nueva no puede quedar sin ficha');
  document.getElementById('uf-nombre').value='QA testing Nueva';document.getElementById('uf-email').value='qa.nueva';document.getElementById('uf-password').value='secreta1';
  await h.click('#uf-save');
  assert.equal(h.userSaves.length,1);
  const emp=h.commits[0].changes.empleados.upsert.find(e=>e.nombre==='QA testing Nueva');
  assert.ok(emp,'ficha creada');assert.equal(emp.usuario_id,'33333333-3333-4333-8333-333333333333');assert.equal(emp.sucursal,'qa');
},seed));

test('Crear usuario: puede vincularse a una ficha existente libre en vez de crear otra',()=>withSystem(async h=>{
  await h.nav('usuarios');await h.click('#usr-nuevo');
  document.getElementById('uf-nombre').value='QA testing Uno';document.getElementById('uf-email').value='qa.uno';document.getElementById('uf-password').value='secreta1';
  document.getElementById('uf-empleado').value='e1';
  await h.click('#uf-save');
  const ups=h.commits[0].changes.empleados.upsert;
  assert.equal(ups.length,1);assert.equal(ups[0].id,'e1');assert.equal(ups[0].usuario_id,'33333333-3333-4333-8333-333333333333');
},seed));

test('21/12 · el Dueño ve la contraseña guardada de una cuenta; si no hay, se le explica cómo asignarla',()=>withSystem(async h=>{
  await abrir(h);
  await h.click('#uf-ver-clave');
  assert.equal(document.getElementById('uf-clave-actual').textContent,'clave123');
  assert.ok(h.rpcLog.includes('business_view_user_password'));
},d=>{seed(d);d.passwords={[VID]:'clave123'};}));
test('21/12 · sin contraseña guardada se avisa que hay que asignar una nueva',()=>withSystem(async h=>{
  await abrir(h);await h.click('#uf-ver-clave');
  assert.match(document.getElementById('uf-clave-actual').textContent,/No hay contraseña guardada/);
},seed));
test('21/12 · un Administrador general no ve el botón de contraseña',()=>withSystem(async h=>{
  await abrir(h);assert.equal(document.getElementById('uf-ver-clave'),null);
},d=>{seed(d);d.profiles[0].rol_id='admin_general';}));
