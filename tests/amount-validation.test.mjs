import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
const {validarImporte,mensajeAmigableServidor,IMPORTE_MAXIMO}=createTsLoader()(root+'/packages/shared/src/amount-validation.ts');

// B4 de la auditoría del 22/11: importes negativos o absurdos llegaban al servidor y volvían como texto técnico.
test('validarImporte acepta importes positivos y devuelve el número',()=>{
  assert.deepEqual({...validarImporte('1500.50',{etiqueta:'El monto'})},{ok:true,valor:1500.5});
  assert.deepEqual({...validarImporte(250,{etiqueta:'El monto'})},{ok:true,valor:250});
});
test('validarImporte rechaza vacío, cero, negativo, texto y no finito con un mensaje claro',()=>{
  for(const malo of ['',' ','0',-5,'-500','abc',NaN,Infinity,null,undefined]){
    const r=validarImporte(malo,{etiqueta:'El monto'});
    assert.equal(r.ok,false,String(malo));
    assert.match(r.mensaje,/^El monto /);
  }
  assert.match(validarImporte('-500',{etiqueta:'El monto'}).mensaje,/mayor a 0/);
});
test('validarImporte permite cero solo si se pide y nunca negativos',()=>{
  assert.equal(validarImporte('0',{etiqueta:'El fondo',permitirCero:true}).ok,true);
  assert.equal(validarImporte('-1',{etiqueta:'El fondo',permitirCero:true}).ok,false);
  assert.match(validarImporte('-1',{etiqueta:'El fondo',permitirCero:true}).mensaje,/negativ/);
});
test('validarImporte aplica un tope máximo, por defecto el global',()=>{
  const r=validarImporte(IMPORTE_MAXIMO+1,{etiqueta:'El monto'});
  assert.equal(r.ok,false);assert.match(r.mensaje,/superar/);
  assert.equal(validarImporte(IMPORTE_MAXIMO,{etiqueta:'El monto'}).ok,true);
  assert.equal(validarImporte(1001,{etiqueta:'El monto',maximo:1000}).ok,false);
  assert.ok(IMPORTE_MAXIMO>=10_000_000&&IMPORTE_MAXIMO<99_999_999,'tope pensado para detectar errores de tipeo, no para operar normal');
});

test('mensajeAmigableServidor traduce restricciones de la base sin exponer tablas ni constraints',()=>{
  const costo=mensajeAmigableServidor('new row for relation "productos" violates check constraint "productos_costo_check"');
  assert.doesNotMatch(costo,/relation|constraint|productos_costo_check/);
  assert.match(costo,/costo/i);
  const caja=mensajeAmigableServidor('Importe inválido en caja_movimientos.monto.');
  assert.doesNotMatch(caja,/caja_movimientos|monto\./);
  assert.match(caja,/importe/i);
  const generico=mensajeAmigableServidor('new row for relation "clientes" violates check constraint "clientes_algo_check"');
  assert.doesNotMatch(generico,/relation|clientes_algo_check/);
  assert.match(mensajeAmigableServidor('duplicate key value violates unique constraint "x_pkey"'),/ya existe/i);
});
test('mensajeAmigableServidor conserva los mensajes de negocio que ya están en castellano',()=>{
  assert.equal(mensajeAmigableServidor('Registrar adelantos requiere permiso específico.'),'Registrar adelantos requiere permiso específico.');
  assert.equal(mensajeAmigableServidor('El sueldo debe coincidir con las jornadas y adelantos registrados.'),'El sueldo debe coincidir con las jornadas y adelantos registrados.');
  assert.match(mensajeAmigableServidor(''),/No se pudo completar/);
});
