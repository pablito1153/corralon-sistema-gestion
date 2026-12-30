// Levanta el sistema contra el backend SIMULADO local (scripts/mock-supabase.mjs). Nunca toca producción:
// pisa NEXT_PUBLIC_SUPABASE_URL/KEY del entorno (que tiene prioridad sobre .env.local) y se niega a seguir
// si la URL efectiva no es de esta máquina.
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const require = createRequire(import.meta.url);
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const mockPort = process.env.MOCK_SUPABASE_PORT || '54321';
const appPort = process.env.ISOLATED_APP_PORT || '3100';
const env = {...process.env, NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:' + mockPort, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'clave-simulada-local', MOCK_SUPABASE_PORT: mockPort};
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(env.NEXT_PUBLIC_SUPABASE_URL)) { console.error('Se niega a continuar: la URL de Supabase no es local.'); process.exit(1); }
const children = [];
const start = (name, args, cwd) => { const c = spawn(process.execPath, args, {stdio: 'inherit', env, cwd, windowsHide: true}); children.push(c); c.on('exit', code => { console.log('[' + name + '] terminó (' + code + ')'); stop(); }); return c; };
let stopping = false;
function stop() { if (stopping) return; stopping = true; for (const c of children) { try { c.kill(); } catch {} } setTimeout(() => process.exit(0), 300); }
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, stop);
console.log('[aislado] Backend simulado en 127.0.0.1:' + mockPort + ' · app en http://localhost:' + appPort + ' · NO se conecta a producción.');
start('mock-supabase', [resolve(root, 'scripts/mock-supabase.mjs')], root);
// loadEnvConfig no pisa variables ya definidas en el proceso, así que gana el backend simulado.
// ISOLATED_PROD=1: compila y sirve la versión de producción (para medir rendimiento sin la sobrecarga de desarrollo).
if (process.env.ISOLATED_PROD === '1') {
  const build = spawn(process.execPath, [resolve(root, 'scripts/next.mjs'), 'build'], {stdio: 'inherit', env, cwd: resolve(root, 'apps/sistema'), windowsHide: true});
  children.push(build);
  build.on('exit', code => { if (code !== 0) { console.log('[next build] falló (' + code + ')'); stop(); return; } start('next', [resolve(root, 'scripts/next.mjs'), 'start', appPort], resolve(root, 'apps/sistema')); });
} else start('next', [resolve(root, 'scripts/next.mjs'), 'dev', appPort], resolve(root, 'apps/sistema'));
