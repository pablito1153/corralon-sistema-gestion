// Línea base REPRODUCIBLE del servidor: PostgreSQL local descartable, todas las migraciones del repo, datos SINTÉTICOS con el
// volumen de producción (23/11/2026: ~2.400 filas, ~1,6 MB) y múltiplos. Mide, sin red, el procesamiento del servidor:
//   load_business_data · guardado con snapshot (comportamiento anterior) · guardado con delta · sync_changes sin cambios / con cambios.
// Uso: PEUSER_PG_BIN=<carpeta bin de PostgreSQL> node scripts/bench-server.mjs [factores, ej. 1,10]
// No toca ninguna base real. El clúster y la base se eliminan al terminar.
import fs from 'node:fs/promises';
import path from 'node:path';
import net from 'node:net';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createTsLoader} from '../tests/helpers/load-ts.mjs';
const root = fileURLToPath(new URL('..', import.meta.url));
const bin = n => process.env.PEUSER_PG_BIN ? path.join(process.env.PEUSER_PG_BIN, n + (process.platform === 'win32' ? '.exe' : '')) : n;
const factors = (process.argv[2] || '1,10').split(',').map(Number);
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^PG/i.test(k)));
const t0 = Date.now(); const step = m => console.log('[' + Math.round((Date.now() - t0) / 1000) + ' s] ' + m);
const run = (cmd, args, opts = {}) => { const r = spawnSync(bin(cmd), args, {encoding: 'utf8', env, maxBuffer: 1 << 28, timeout: 90000, stdio: ['ignore', 'pipe', 'pipe'], ...opts}); if (r.error) throw new Error(cmd + ' excedió el límite o falló: ' + r.error.message); if (r.status !== 0 && !opts.allowFail) throw new Error(cmd + ' falló: ' + (r.stderr || r.stdout).slice(0, 800)); return r; };
const {DOMAIN_MODELS} = createTsLoader()(root + '/packages/shared/src/domain-schema.ts');
const PROD = {ventas: [137, 1020], clientes: [89, 520], entregas: [134, 1170], productos: [109, 680], venta_items: [203, 590], venta_pagos: [134, 560], cierres_caja: [18, 8290], entrega_items: [181, 620], notificaciones: [165, 560], stock_sucursal: [327, 395], movimientos_caja: [144, 705], historial_precios: [140, 1055], movimientos_stock: [247, 536], cuenta_corriente_movimientos: [32, 555]};
const fill = n => 'x'.repeat(Math.max(1, n));
function rowsFor(m, factor) {
  const [count, bytes] = PROD[m.table] ?? [20, 300];
  const n = Math.round(count * factor), cols = Object.values(m.columns), pad = Math.max(8, Math.floor(bytes / Math.max(cols.length, 1)) - 14);
  return Array.from({length: n}, (_, i) => {
    const row = {metadata: {}, orden: i, row_revision: 1, created_at: '2026-11-23T00:00:00Z', updated_at: '2026-11-23T00:00:00Z'};
    for (const [name, c] of Object.entries(m.columns)) row[c.column] = /numeric|integer|bigint/.test(c.type) ? i + 1 : c.type === 'boolean' ? false : c.type === 'text[]' ? [] : /jsonb/.test(c.type) ? {} : c.type === 'date' ? '2026-11-23' : (name === m.key ? m.table + '-' + i : fill(pad));
    return row;
  });
}
const port = await new Promise((res, rej) => { const l = net.createServer(); l.once('error', rej); l.listen(0, '127.0.0.1', () => { const p = l.address().port; l.close(() => res(p)); }); });
const dir = await fs.mkdtemp(path.join(root, '.cache', 'bench-pg-')), data = path.join(dir, 'data'), db = 'bench';
const conn = ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres'];
const psql = (database, sql) => run('psql', [...conn, '-d', database, '-c', sql]).stdout.trim();
const psqlFile = (database, file) => run('psql', [...conn, '-d', database, '-f', file]);
let started = false;
try {
  step('initdb');
  run('initdb', ['-D', data, '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8']);
  // El servidor hereda la salida: con tuberías el arranque no termina nunca. Se redirige a un archivo (igual que el runner de seguridad).
  const startLog = await fs.open(path.join(dir, 'pg-ctl.log'), 'w');
  run('pg_ctl', ['start', '-D', data, '-l', path.join(dir, 'pg.log'), '-o', '-h 127.0.0.1 -p ' + port, '-w', '-t', '30'], {stdio: ['ignore', startLog.fd, startLog.fd]}); started = true; await startLog.close();
  step('arrancó el clúster'); psql('postgres', 'create database ' + db);
  psqlFile(db, path.join(root, 'tests/sql/bootstrap.sql'));
  // Mismo orden que el runner de seguridad: base -> fixtures -> migraciones de seguridad y posteriores.
  const migrations = (await fs.readdir(path.join(root, 'supabase/migrations'))).filter(n => n.endsWith('.sql')).sort();
  for (const f of migrations.filter(n => n < '20261016000000')) psqlFile(db, path.join(root, 'supabase/migrations', f));
  psqlFile(db, path.join(root, 'tests/sql/fixtures.sql'));
  for (const f of migrations.filter(n => n >= '20261016000000')) { step('migración ' + f); psqlFile(db, path.join(root, 'supabase/migrations', f)); }
  const results = [];
  let loaded = 0;
  for (const factor of factors) {
    // Carga sintética (sin disparadores ni FK: solo volumen de lectura)
    const failed = [];
    for (const m of DOMAIN_MODELS) {
      if (['sucursales', 'roles', 'configuracion_empresa'].includes(m.table) || m.kind === 'strings') continue;
      const rows = rowsFor(m, factor);
      if (!rows.length) continue;
      await fs.writeFile(path.join(dir, 'load.sql'), `set session_replication_role=replica;\ndelete from public.${m.table} where ${m.columns[m.key].column}::text like '${m.table}-%';\ninsert into public.${m.table} select * from jsonb_populate_recordset(null::public.${m.table}, $j$${JSON.stringify(rows)}$j$::jsonb) on conflict do nothing;`);
      const r = run('psql', [...conn, '-d', db, '-f', path.join(dir, 'load.sql')], {allowFail: true});
      if (r.status !== 0) failed.push(m.table);
    }
    if (failed.length) console.log('Tablas sin carga sintética (restricciones propias): ' + failed.join(', '));
    const rowsTotal = Number(psql(db, "select sum((xpath('/row/c/text()', query_to_xml('select count(*) c from public.'||table_name,false,true,'')))[1]::text::int) from business_internal.models"));
    // Medición (3 repeticiones; mediana). Identidad: dueño de las fixtures.
    const sql = `
      select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
      create or replace function pg_temp.med(a numeric[]) returns numeric language sql as $f$ select percentile_cont(0.5) within group (order by x) from unnest(a) x $f$;
      create or replace function pg_temp.huella(j jsonb) returns text language sql as $f$ select md5(string_agg(k||':'||(select md5(coalesce(string_agg(r::text,',' order by r::text),'')) from jsonb_array_elements(v) r),';' order by k)) from jsonb_each(j->'tables') t(k,v) $f$;
      do $$ declare t timestamptz; i int; v1_ms numeric[]='{}'; load_ms numeric[]='{}'; snap_ms numeric[]='{}'; delta_ms numeric[]='{}'; un_ms numeric[]='{}'; sy_ms numeric[]='{}';
        v1_b int; load_b int; snap_b int; delta_b int; un_b int; sy_b int; rev bigint; resp jsonb; chg jsonb; a jsonb; b jsonb; eq text='';
      begin
        for i in 1..${factor >= 10 ? 1 : 3} loop
          t=clock_timestamp(); a=business_internal.load_business_data_v1(); v1_ms=v1_ms||(extract(epoch from clock_timestamp()-t)*1000)::numeric; v1_b=octet_length(a::text);
          t=clock_timestamp(); b=public.load_business_data(); load_ms=load_ms||(extract(epoch from clock_timestamp()-t)*1000)::numeric; load_b=octet_length(b::text);
          select revision into rev from public.business_revision where id;
          chg=jsonb_build_object('clientes',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','bench-cli-s'||i||'-${factor}','nombre','Bench','limite_credito',0,'orden',99999,'metadata','{}'::jsonb)),'delete','[]'::jsonb));
          t=clock_timestamp(); resp=public.commit_business_operation('data.edit',chg,rev,gen_random_uuid(),'{}'); snap_ms=snap_ms||(extract(epoch from clock_timestamp()-t)*1000)::numeric; snap_b=octet_length(resp::text);
          select revision into rev from public.business_revision where id;
          chg=jsonb_build_object('clientes',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','bench-cli-d'||i||'-${factor}','nombre','Bench','limite_credito',0,'orden',99999,'metadata','{}'::jsonb)),'delete','[]'::jsonb));
          t=clock_timestamp(); resp=public.commit_business_operation('data.edit',chg,rev,gen_random_uuid(),'{"__delta":true}'); delta_ms=delta_ms||(extract(epoch from clock_timestamp()-t)*1000)::numeric; delta_b=octet_length(resp::text);
          select revision into rev from public.business_revision where id;
          t=clock_timestamp(); resp=public.sync_changes(rev); un_ms=un_ms||(extract(epoch from clock_timestamp()-t)*1000)::numeric; un_b=octet_length(resp::text);
          t=clock_timestamp(); resp=public.sync_changes(rev-1); sy_ms=sy_ms||(extract(epoch from clock_timestamp()-t)*1000)::numeric; sy_b=octet_length(resp::text);
        end loop;
        -- Equivalencia por huella (todas las tablas, como conjuntos) para el dueno y la cajera
        for i in 1..2 loop
          perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000'||i,true);
          a=business_internal.load_business_data_v1(); b=public.load_business_data();
          eq=eq||case when pg_temp.huella(a)=pg_temp.huella(b) and a->'profiles'=b->'profiles' and a->'sequences'=b->'sequences' then 'ok' else 'DIFERENTE' end||(case i when 1 then ' dueno;' else ' cajera;' end);
        end loop;
        perform set_config('qa.r',jsonb_build_object('v1_ms',pg_temp.med(v1_ms),'v1_bytes',v1_b,'load_ms',pg_temp.med(load_ms),'load_bytes',load_b,'equivalencia',eq,'commit_snapshot_ms',pg_temp.med(snap_ms),'commit_snapshot_bytes',snap_b,'commit_delta_ms',pg_temp.med(delta_ms),'commit_delta_bytes',delta_b,'sync_sin_cambios_ms',pg_temp.med(un_ms),'sync_sin_cambios_bytes',un_b,'sync_un_cambio_ms',pg_temp.med(sy_ms),'sync_un_cambio_bytes',sy_b)::text,false);
      end $$;
      select current_setting('qa.r');`;
    step('midiendo ' + factor + '×');
    const out = run('psql', [...conn, '-d', db, '-c', sql], {timeout: 170000}).stdout.trim().split('\n').filter(Boolean).pop();
    // Llamadas por fila: pg_stat_user_functions (una sola ejecución de cada implementación)
    await fs.writeFile(path.join(dir, 'calls.sql'), `
      set track_functions='all'; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
      select pg_stat_reset();
      select length(business_internal.load_business_data_v1()::text) > 0;
      select pg_stat_clear_snapshot();
      select 'v1:' || coalesce(sum(calls) filter (where funcname='row_in_scope'),0) || '/' || coalesce(sum(calls) filter (where funcname='business_can'),0) || '/' || coalesce(sum(calls) filter (where funcname='business_branch_allowed'),0) from pg_stat_user_functions;
      select pg_stat_reset();
      select length(public.load_business_data()::text) > 0;
      select pg_stat_clear_snapshot();
      select 'nueva:' || coalesce(sum(calls) filter (where funcname='row_in_scope'),0) || '/' || coalesce(sum(calls) filter (where funcname='business_can'),0) || '/' || coalesce(sum(calls) filter (where funcname='business_branch_allowed'),0) from pg_stat_user_functions;`);
    const calls = run('psql', [...conn, '-d', db, '-f', path.join(dir, 'calls.sql')]).stdout.split('\n').filter(l => /^(v1|nueva):/.test(l));
    results.push({factor, filas: rowsTotal, ...JSON.parse(out), llamadas_row_in_scope_business_can_branch: calls.join(' ')});
    loaded++;
  }
  const f = x => Math.round(x * 10) / 10;
  console.log('\nfactor | filas | ANTES load ms | KB | DESPUÉS load ms | KB | equivalencia | guardado snapshot ms | guardado delta ms | sync sin cambios ms | llamadas (row_in_scope/business_can/branch)');
  for (const r of results) console.log([r.factor + '×', r.filas, f(r.v1_ms), f(r.v1_bytes / 1024), f(r.load_ms), f(r.load_bytes / 1024), r.equivalencia, f(r.commit_snapshot_ms), f(r.commit_delta_ms), f(r.sync_sin_cambios_ms), r.llamadas_row_in_scope_business_can_branch].join(' | '));
  await fs.mkdir(path.join(root, '.cache'), {recursive: true});
  await fs.writeFile(path.join(root, '.cache/bench-server.json'), JSON.stringify({at: new Date().toISOString(), pg: psql(db, 'show server_version'), results}, null, 2));
} finally {
  // BENCH_KEEP=1 deja el clúster encendido para inspeccionarlo a mano (se apaga con: pg_ctl stop -D <dir>/data -m immediate).
  if (process.env.BENCH_KEEP === '1') { await fs.writeFile(path.join(root, '.cache/bench-keep.json'), JSON.stringify({port, dir, db})); console.log('Clúster conservado: puerto ' + port + ' · ' + dir); } else
  if (started) run('pg_ctl', ['stop', '-D', data, '-m', 'immediate', '-w'], {allowFail: true});
  if (process.env.BENCH_KEEP !== '1') await fs.rm(dir, {recursive: true, force: true}).catch(() => {});
}
