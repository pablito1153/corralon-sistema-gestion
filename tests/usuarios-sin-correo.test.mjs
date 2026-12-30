import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {withSystem} from './helpers/system-harness.mjs';
import {createTsLoader,root} from './helpers/load-ts.mjs';

// 17/12/2026 · Usuarios sin correo: las cuentas nuevas se crean solo con nombre de usuario.
// Auth exige correo, así que el usuario se guarda como «usuario@usuarios.corralondonpeuser.com.ar» (dominio sin correo, cuenta ya confirmada).
const load=createTsLoader({'./supabase':{getSupabase:()=>null}});
const names=load(path.join(root,'packages/shared/src/account-name.ts'));
const DOM='@usuarios.corralondonpeuser.com.ar';
const VID='22222222-2222-4222-8222-222222222222',UID='44444444-4444-4444-8444-444444444444';
function seed(d){
  const t=d.tables;d.profiles[0].rol_id='dueno';
  t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  d.profiles.push({id:VID,nombre:'Vendedor con correo',email:'v@qa.invalid',rol_id:'vendedor_pos',activo:true,todas_sucursales:true,comision_pos:0,comision_pedidos:0});
  d.profiles.push({id:UID,nombre:'Cajera con usuario',email:'cajera.uno'+DOM,rol_id:'vendedor_pos',activo:true,todas_sucursales:true,comision_pos:0,comision_pedidos:0});
}
const val=(id,v)=>{document.getElementById(id).value=v;};

test('login: lo escrito sin @ se convierte en el correo interno; un correo queda igual', ()=>{
  assert.equal(names.loginEmail(' Maria.Lopez '),'maria.lopez'+DOM);
  assert.equal(names.loginEmail('Dueno@Gmail.com'),'dueno@gmail.com');
  assert.equal(names.accountLabel('maria.lopez'+DOM),'maria.lopez');
  assert.equal(names.accountLabel('dueno@gmail.com'),'dueno@gmail.com');
  assert.ok(names.isUsernameAccount('MARIA'+DOM.toUpperCase()));
});

test('validación del nombre de usuario', ()=>{
  assert.equal(names.accessError('maria.lopez'),'');
  assert.equal(names.accessError('jp_2'),'');
  assert.match(names.accessError(''),/Escribí/);
  assert.match(names.accessError('ab'),/3 a 40/);
  assert.match(names.accessError('maría'),/sin acentos/);
  assert.match(names.accessError('juan perez'),/sin espacios/);
  assert.match(names.accessError('juan@gmail.com'),/sin correo/);
  assert.equal(names.accessError('juan@gmail.com',{allowEmail:true}),'');
});

test('crear usuario: pide nombre de usuario, no correo, y lo envía como correo interno', ()=>withSystem(async h=>{
  await h.nav('usuarios');await h.click('#usr-nuevo');
  const campo=document.getElementById('uf-email');
  assert.equal(campo.type,'text');
  assert.match(campo.closest('.field').textContent,/Usuario de acceso/);
  assert.ok(!document.getElementById('uf-reset'),'una cuenta nueva no ofrece enlace por correo');
  val('uf-nombre','QA testing Nuevo');val('uf-email','Nuevo.Vendedor');val('uf-password','secreta1');
  await h.click('#uf-save');
  assert.equal(h.userSaves.length,1);
  assert.equal(h.userSaves[0].email,'nuevo.vendedor'+DOM);
},seed));

test('crear usuario: rechaza un correo y un usuario repetido', ()=>withSystem(async h=>{
  await h.nav('usuarios');await h.click('#usr-nuevo');
  val('uf-nombre','QA testing Nuevo');val('uf-password','secreta1');
  val('uf-email','alguien@gmail.com');await h.click('#uf-save');
  assert.match(document.getElementById('uf-error').textContent,/sin correo/);
  val('uf-email','Cajera.Uno');await h.click('#uf-save');
  assert.match(document.getElementById('uf-error').textContent,/ya existe/);
  assert.equal(h.userSaves.length,0);
},seed));

test('la lista muestra el nombre de usuario; las cuentas con correo siguen igual', ()=>withSystem(async h=>{
  await h.nav('usuarios');
  const filas=[...document.querySelectorAll('tbody tr')].map(tr=>tr.textContent);
  assert.ok(filas.some(f=>f.includes('Cajera con usuario')&&f.includes('cajera.uno')&&!f.includes(DOM)));
  assert.ok(filas.some(f=>f.includes('Vendedor con correo')&&f.includes('v@qa.invalid')));
},seed));

test('editar: una cuenta con usuario no ofrece enlace por correo; una con correo lo conserva sin pedir motivo', ()=>withSystem(async h=>{
  await h.nav('usuarios');await h.click('.usr-editar[data-id="'+UID+'"]');
  assert.equal(document.getElementById('uf-email').value,'cajera.uno');
  assert.ok(!document.getElementById('uf-reset'));
  await h.click('#uf-save');
  assert.equal(h.userSaves.at(-1).email,'cajera.uno'+DOM);assert.equal(h.userSaves.at(-1).motivoCorreo,undefined);
  await h.nav('usuarios');await h.click('.usr-editar[data-id="'+VID+'"]');
  assert.ok(document.getElementById('uf-reset'),'la cuenta con correo real mantiene el enlace de recuperación');
  await h.click('#uf-save');
  assert.equal(h.userSaves.at(-1).email,'v@qa.invalid');assert.equal(h.userSaves.at(-1).motivoCorreo,undefined);
},seed));
