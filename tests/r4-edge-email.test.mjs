import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

// R4 · Edge Function manage-business-user con un Supabase simulado: cambio de correo solo por Dueño/Admin general, con
// motivo, sin duplicados, auditado y con reversión si falla el perfil. (Nunca toca usuarios reales.)
const src = fs.readFileSync('supabase/functions/manage-business-user/index.ts', 'utf8').replace(/^import \{createClient\}.*$/m, 'const createClient=globalThis.__createClient;');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-'));
let seq = 0;

async function setup({identity, perfiles, profileError = null, auditError = false, archiveError = false, failRevert = false}) {
  const calls = {authUpdates: [], audits: [], rpcs: [], deleted: [], callerRpcs: [], order: []};
  const rows = {
    roles: [{id: 'vendedor_pos', acciones: [], modulos: []}, {id: 'admin_general', acciones: [], modulos: []}, {id: 'dueno', acciones: [], modulos: []}],
    sucursales: [{id: 'qa', activa: true}], perfiles
  };
  const q = table => {
    let list = rows[table] || [];
    const b = {
      select() { return b; },
      eq(c, v) { list = list.filter(r => r[c] === v); return b; },
      neq(c, v) { list = list.filter(r => r[c] !== v); return b; },
      in(c, v) { list = list.filter(r => v.includes(r[c])); return b; },
      maybeSingle: async () => ({data: list[0] || null, error: null}),
      insert: async row => { if (table === 'auditoria') { if (auditError && row.accion === 'usuario.email') return {error: {message: 'x'}}; calls.audits.push(row); calls.order.push('audit:' + row.accion); } return {error: null}; },
      then(res) { res({data: list, error: null}); }
    };
    return b;
  };
  globalThis.__createClient = (url, key, opts) => {
    if (key === 'anon') return {
      auth: {getUser: async () => ({data: {user: {id: identity.userId}}, error: null})},
      rpc: async (n, a) => { if (n === 'get_business_identity') return {data: identity, error: null}; calls.callerRpcs.push([n, a.archive]); return archiveError ? {error: {message: 'sin permiso'}} : {data: {}, error: null}; }
    };
    return {
      from: q,
      rpc: async (n, a) => { calls.rpcs.push([n, a]); return profileError ? {error: {message: profileError}} : {data: null, error: null}; },
      auth: {admin: {
        updateUserById: async (id, a) => { calls.authUpdates.push([id, a]); if (a.email) calls.order.push('auth:' + a.email); if (failRevert && a.email === 'viejo@x.com') return {error: {message: 'caído'}}; return {error: null}; },
        createUser: async () => ({data: {user: {id: 'new'}}, error: null}),
        deleteUser: async id => { calls.deleted.push(id); return {error: null}; }
      }}
    };
  };
  Object.assign(process.env, {});
  globalThis.Deno = {env: {get: k => ({SUPABASE_URL: 'http://x', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'svc'})[k]}, serve: h => { globalThis.__handler = h; }};
  const file = path.join(dir, 'fn' + (++seq) + '.ts');
  fs.writeFileSync(file, src);
  await import(pathToFileURL(file).href);
  const call = async body => {
    const r = await globalThis.__handler(new Request('http://x', {method: 'POST', headers: {Authorization: 'Bearer t'}, body: JSON.stringify(body)}));
    return {status: r.status, body: await r.json()};
  };
  return {call, calls};
}
const OWNER = {userId: 'u-owner', role: 'owner', roleId: 'dueno', actions: ['gestionarUsuarios'], modules: [], allBranches: true, branchIds: []};
const ADMIN = {userId: 'u-adm', role: 'admin', roleId: 'admin_general', actions: ['gestionarUsuarios'], modules: [], allBranches: true, branchIds: []};
const TARGET = '11111111-1111-1111-1111-111111111111';
const perfiles = () => [{id: TARGET, email: 'viejo@x.com', rol_id: 'vendedor_pos', todas_sucursales: true}, {id: '22222222-2222-2222-2222-222222222222', email: 'otro@x.com', rol_id: 'vendedor_pos'}];
const base = {id: TARGET, nombre: 'Persona', rol: 'vendedor_pos', sucursales: 'todas', activo: true, comision: {pos: 0, pedidos: 0}};

test('R4 · el Dueño cambia el correo con motivo: auditado y aplicado en Auth', async () => {
  const {call, calls} = await setup({identity: OWNER, perfiles: perfiles()});
  const r = await call({...base, email: 'Nuevo@x.com', motivoCorreo: 'Cambio de correo pedido por la persona'});
  assert.equal(r.status, 200);
  assert.deepEqual(calls.authUpdates.find(u => u[1].email)[1], {email: 'nuevo@x.com', email_confirm: true});
  assert.equal(calls.audits.length, 1);
  assert.equal(calls.audits[0].accion, 'usuario.email');
  assert.equal(calls.audits[0].antes.email, 'viejo@x.com');
});
test('R4 · sin motivo, duplicado, o sin permiso: rechazado y sin tocar Auth', async () => {
  const mk = async (identity, body) => { const s = await setup({identity, perfiles: perfiles()}); return {...(await s.call(body)), calls: s.calls}; };
  let r = await mk(OWNER, {...base, email: 'nuevo@x.com'});
  assert.equal(r.status, 400); assert.match(r.body.error, /motivo/i); assert.equal(r.calls.authUpdates.length, 0);
  r = await mk(OWNER, {...base, email: 'otro@x.com', motivoCorreo: 'Motivo suficientemente largo'});
  assert.equal(r.status, 400); assert.match(r.body.error, /ya pertenece/); assert.equal(r.calls.authUpdates.length, 0);
  r = await mk({...OWNER, role: 'admin', roleId: 'vendedor_pos'}, {...base, email: 'nuevo@x.com', motivoCorreo: 'Motivo suficientemente largo'});
  assert.equal(r.status, 403); assert.equal(r.calls.authUpdates.length, 0);
  r = await mk(ADMIN, {...base, email: 'nuevo@x.com', motivoCorreo: 'Motivo suficientemente largo'});
  assert.equal(r.status, 200, 'el Administrador general sí puede sobre cuentas que no son de acceso completo');
  r = await mk({...OWNER, userId: TARGET}, {...base, email: 'nuevo@x.com', motivoCorreo: 'Motivo suficientemente largo'});
  assert.equal(r.status, 400); assert.match(r.body.error, /propio/);
});
test('R4 · si falla el perfil se revierte el correo en Auth', async () => {
  const {call, calls} = await setup({identity: OWNER, perfiles: perfiles(), profileError: 'boom'});
  const r = await call({...base, email: 'nuevo@x.com', motivoCorreo: 'Motivo suficientemente largo'});
  assert.equal(r.status, 400);
  const emails = calls.authUpdates.filter(u => u[1].email).map(u => u[1].email);
  assert.deepEqual(emails, ['nuevo@x.com', 'viejo@x.com']);
});
test('R4 · sin cambio de correo la función se comporta como antes (no audita ni toca el correo)', async () => {
  const {call, calls} = await setup({identity: OWNER, perfiles: perfiles()});
  const r = await call({...base, email: 'viejo@x.com'});
  assert.equal(r.status, 200); assert.equal(calls.audits.length, 0); assert.ok(!calls.authUpdates.some(u => u[1].email));
});
test('R4 · si la auditoría falla el cambio se revierte (queda el correo anterior)', async () => {
  const {call, calls} = await setup({identity: OWNER, perfiles: perfiles(), auditError: true});
  const r = await call({...base, email: 'nuevo@x.com', motivoCorreo: 'Motivo suficientemente largo'});
  assert.equal(r.status, 400); assert.deepEqual(calls.authUpdates.filter(u => u[1].email).map(u => u[1].email), ['nuevo@x.com', 'viejo@x.com']);
});

test('R4 · tras cambiar el correo se cierran las sesiones (archivar y reactivar con la sesión de quien llama) y la auditoría viene después de Auth', async () => {
  const {call, calls} = await setup({identity: OWNER, perfiles: perfiles().map(p => ({...p, activo: true}))});
  const r = await call({...base, email: 'nuevo@x.com', motivoCorreo: 'Motivo suficientemente largo'});
  assert.equal(r.status, 200); assert.equal(r.body.advertencia, undefined);
  assert.deepEqual(calls.callerRpcs, [['business_archive_user', true], ['business_archive_user', false]]);
  assert.deepEqual(calls.order, ['auth:nuevo@x.com', 'audit:usuario.email']);
});
test('R4 · si no se pueden cerrar las sesiones el correo queda cambiado y se devuelve una advertencia', async () => {
  const {call, calls} = await setup({identity: OWNER, perfiles: perfiles().map(p => ({...p, activo: true})), archiveError: true});
  const r = await call({...base, email: 'nuevo@x.com', motivoCorreo: 'Motivo suficientemente largo'});
  assert.equal(r.status, 200); assert.match(r.body.advertencia, /no se pudieron cerrar las sesiones/);
  assert.equal(calls.callerRpcs.length, 1, 'no intenta reactivar lo que no archivó');
});
test('R4 · una cuenta inactiva no pasa por el cierre de sesiones', async () => {
  const {call, calls} = await setup({identity: OWNER, perfiles: perfiles().map(p => ({...p, activo: false}))});
  const r = await call({...base, email: 'nuevo@x.com', motivoCorreo: 'Motivo suficientemente largo', activo: false});
  assert.equal(r.status, 200); assert.equal(calls.callerRpcs.length, 0);
});
test('R4 · si falla el perfil se revierte el correo y la auditoría registra la reversión', async () => {
  const {call, calls} = await setup({identity: OWNER, perfiles: perfiles(), profileError: 'boom'});
  const r = await call({...base, email: 'nuevo@x.com', motivoCorreo: 'Motivo suficientemente largo'});
  assert.equal(r.status, 400);
  assert.deepEqual(calls.order, ['auth:nuevo@x.com', 'audit:usuario.email', 'auth:viejo@x.com', 'audit:usuario.email.revertido']);
});
test('R4 · si además falla la reversión se avisa que hay que revisar la cuenta a mano y se audita', async () => {
  const {call, calls} = await setup({identity: OWNER, perfiles: perfiles(), profileError: 'boom', failRevert: true});
  const r = await call({...base, email: 'nuevo@x.com', motivoCorreo: 'Motivo suficientemente largo'});
  assert.equal(r.status, 500); assert.match(r.body.error, /ATENCIÓN/);
  assert.ok(calls.order.includes('audit:usuario.email.reversion_fallida'));
});
