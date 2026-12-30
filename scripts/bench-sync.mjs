// Mide el costo del lado del cliente de la sincronización (inflate / diff / rebase / clones / serialización) con datos
// SINTÉTICOS del tamaño de producción (23/11/2026: ~1,6 MB, ~2.400 filas) y múltiplos. Solo CPU local; no usa red ni producción.
// Uso: node scripts/bench-sync.mjs [factores, ej. 1,5,20]
import {createTsLoader, root} from '../tests/helpers/load-ts.mjs';
const load = createTsLoader();
const {DOMAIN_MODELS} = load(root + '/packages/shared/src/domain-schema.ts');
const {inflateBusiness, flattenBusiness, diffBusiness, rebaseBusinessState, stateForStorage} = load(root + '/packages/shared/src/domain-data.ts');
// Filas por tabla en producción (medidas) y bytes por fila aproximados (jsonb completo).
const PROD = {ventas: [137, 1020], clientes: [89, 520], entregas: [134, 1170], productos: [109, 680], venta_items: [203, 590], venta_pagos: [134, 560], cierres_caja: [18, 8290], entrega_items: [181, 620], notificaciones: [165, 560], stock_sucursal: [327, 395], movimientos_caja: [144, 705], historial_precios: [140, 1055], movimientos_stock: [247, 536], cuenta_corriente_movimientos: [32, 555]};
const factors = (process.argv[2] || '1,5,20').split(',').map(Number);
const fill = n => 'x'.repeat(Math.max(1, n));
function build(factor) {
  const tables = {};
  for (const m of DOMAIN_MODELS) {
    const [count, bytes] = PROD[m.table] ?? [20, 300];
    const n = Math.round(count * factor), cols = Object.values(m.columns);
    const pad = Math.max(8, Math.floor(bytes / Math.max(cols.length, 1)) - 14);
    tables[m.table] = Array.from({length: n}, (_, i) => {
      const row = {metadata: {}, orden: i, row_revision: 1, created_at: '2026-11-23T00:00:00Z', updated_at: '2026-11-23T00:00:00Z'};
      for (const [name, c] of Object.entries(m.columns)) row[c.column] = /numeric|integer|bigint/.test(c.type) ? i : c.type === 'boolean' ? false : /jsonb/.test(c.type) ? {} : c.type === 'date' ? '2026-11-23' : (name === m.key ? m.table + '-' + i : fill(pad));
      return row;
    });
  }
  return {tables, profiles: [{id: 'u', nombre: 'x', email: 'x@x', rol_id: 'dueno', activo: true, todas_sucursales: true, comision_pos: 0, comision_pedidos: 0, sucursales: []}], revision: 1, updated_at: '', sequences: {}};
}
const time = (label, fn) => { const t = performance.now(); const r = fn(); return [label, +(performance.now() - t).toFixed(0), r]; };
console.log('factor | filas | MB json | ' + ['inflate', 'stateForStorage(clone)', 'flatten×1', 'diff(1 fila)', 'rebase', 'JSON.stringify(estado)'].join(' | ') + ' (ms)');
for (const f of factors) {
  const data = build(f);
  const mb = (JSON.stringify(data).length / 1e6).toFixed(2), rows = Object.values(data.tables).reduce((a, t) => a + t.length, 0);
  const [, tInflate, snap] = time('inflate', () => inflateBusiness(data));
  const state = snap.data;
  const [, tStore, stored] = time('store', () => stateForStorage({...state, sesion: {}, ui: {}}));
  const [, tFlat] = time('flatten', () => flattenBusiness(stored));
  const next = structuredClone(stored); const first = Object.values(next).find(v => Array.isArray(v) && v.length && typeof v[0] === 'object'); if (first) first[0].__t = 1;
  const [, tDiff] = time('diff', () => diffBusiness(stored, next));
  const [, tRebase] = time('rebase', () => rebaseBusinessState(stored, next, data));
  const [, tJson] = time('json', () => JSON.stringify(stored));
  console.log([f + '×', rows, mb, tInflate, tStore, tFlat, tDiff, tRebase, tJson].join(' | '));
}
