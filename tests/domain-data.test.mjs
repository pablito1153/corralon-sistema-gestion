import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createTsLoader,root} from './helpers/load-ts.mjs';
const load=createTsLoader();const {inflateBusiness,flattenBusiness,diffBusiness}=load(root+'/packages/shared/src/domain-data.ts');
const empty=JSON.parse(await fs.readFile(root+'/tests/fixtures/empty-business.json','utf8'));
test('una base vacía no genera productos, clientes, ventas, cajas ni personal de ejemplo',()=>{
 const state=inflateBusiness(empty).data;
 for(const name of ['productos','clientes','proveedores','pedidos','pedidosVenta','movimientosCaja','movimientosStock','empleados','asistencia','acopios'])assert.deepEqual(state[name],[],name);
 assert.equal(state.usuarios.length,1);assert.equal(state.usuarios[0].usuario,'owner@example.invalid');assert.equal(state.usuarios[0].clave,undefined);
 assert.deepEqual(diffBusiness(state,structuredClone(state)),{});
});
test('los artículos, stock y proveedores se separan en tablas y el cambio envía solo filas afectadas',()=>{
 const original=inflateBusiness(empty).data;const changed=structuredClone(original);
 changed.categorias.push('Rubro QA');changed.productos.push({codigo:'QA-1',nombre:'Material QA',categoria:'Rubro QA',unidad:'Unidad',costo:100,estado:'activo',publicado:false,stockMinimo:0,pesoKg:1,porEncargo:false,tiempoEntrega:'',stock:{'suc-qa':10},proveedores:[]});
 const diff=diffBusiness(original,changed);assert.deepEqual(Object.keys(diff).sort(),['categorias','productos','stock_sucursal']);
 assert.equal(diff.productos.upsert[0].nombre,'Material QA');assert.equal(diff.productos.upsert[0].stock,undefined);assert.equal(diff.productos.upsert[0].proveedores,undefined);assert.equal(diff.stock_sucursal.upsert[0].cantidad,10);
 assert.equal(diff.productos.upsert[0].metadata.stock,undefined);
});
test('ítems y pagos mantienen su relación y no se guardan dentro de una cabecera JSON',()=>{
 const state=inflateBusiness(empty).data;state.pedidos.push({numero:1,clienteId:'client-qa',sucursal:'suc-qa',fecha:'15/10/2026',estado:'pendiente',items:[{codigo:'QA-1',nombre:'Material QA',cantidad:2,precio:150,costo:100}],pagos:[],subtotal:300,descuento:0,total:300});
 const flat=flattenBusiness(state);assert.equal(flat.ventas[0].items,undefined);assert.equal(flat.venta_items.length,1);assert.equal(flat.venta_items[0].venta_numero,1);assert.equal(flat.ventas[0].fecha,'2026-10-15');
 const restored=inflateBusiness({...empty,tables:flat}).data;assert.equal(restored.pedidos[0].items[0].codigo,'QA-1');assert.equal(restored.pedidos[0].fecha,'15/10/2026');assert.equal(restored.numeroSeq,2);
});
test('la aplicación operativa no contiene generadores ni accesos de la demo',async()=>{
 const runtime=await fs.readFile(root+'/apps/sistema/src/engine/runtime.ts','utf8');assert.doesNotMatch(runtime,/function (?:buildSeed\w*|freshState|mostrarLogin|intentarLogin|resetDemo)\(/);assert.doesNotMatch(runtime,/load_business_snapshot|save_business_snapshot|peuser_demo_state|1234/);assert.doesNotMatch(runtime,/\.innerHTML\s*=/);
 const catalog=await fs.readFile(root+'/apps/catalogo/src/components/catalog-context.tsx','utf8');assert.doesNotMatch(catalog,/demoProducts|demoCategories|defaultBranches/);
});
test('cerrar un turno de mostrador no reenvía los cierres de la caja de pedidos',()=>{
 const original=inflateBusiness(empty).data;
 const cierre=(id,fecha)=>({id,fecha,usuario:'QA',montoInicial:0,esperado:0,contado:0,diferencia:0,turno:'mañana',fondoSiguiente:0,otrosMedios:{},estado:'pendiente_control'});
 original.cajaDiaria.historialCierres['suc-qa']=[cierre('ci-pos-1','19/10/2026')];
 original.cajaPedidos.historialCierres['suc-qa']=[cierre('ci-ped-1','19/10/2026')];
 const changed=structuredClone(original);changed.cajaDiaria.historialCierres['suc-qa'].push(cierre('ci-pos-2','26/10/2026'));
 const diff=diffBusiness(original,changed);
 assert.deepEqual(diff.cierres_caja.upsert.map(row=>row.id),['ci-pos-2']);
 const reloaded=inflateBusiness({...empty,tables:{...empty.tables,cierres_caja:flattenBusiness(changed).cierres_caja}}).data;
 assert.deepEqual(reloaded.cajaDiaria.historialCierres['suc-qa'].map(c=>c.id),['ci-pos-1','ci-pos-2']);
 assert.deepEqual(reloaded.cajaPedidos.historialCierres['suc-qa'].map(c=>c.id),['ci-ped-1']);
});
