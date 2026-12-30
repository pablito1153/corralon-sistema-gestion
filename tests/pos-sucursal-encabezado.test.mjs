import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

const configure=data=>{
  data.tables.sucursales=[{id:'a',nombre:'Sucursal A',activa:true},{id:'b',nombre:'Sucursal B',activa:true}];
  data.tables.productos=[{codigo:'QA',nombre:'Material QA',categoria:'Materiales',unidad:'Unidad',costo:100,estado:'activo',por_encargo:false}];
  data.tables.stock_sucursal=[
    {id:'["QA","a"]',producto_codigo:'QA',sucursal:'a',cantidad:20},
    {id:'["QA","b"]',producto_codigo:'QA',sucursal:'b',cantidad:20}
  ];
};

test('el punto de venta toma la sucursal elegida arriba si el carrito está vacío',()=>withSystem(async ({$,nav,change})=>{
  await nav('pos');
  assert.equal($('#pos-sucursal').value,'a');
  await change('#sel-sucursal','b');
  assert.equal($('#pos-sucursal').value,'b','la venta debe quedar en la sucursal del encabezado');
},configure));

test('un carrito con artículos conserva su sucursal aunque se cambie la del encabezado',()=>withSystem(async ({$,nav,click,change})=>{
  await nav('pos');
  await click('.product-pick');
  await change('#sel-sucursal','b');
  assert.equal($('#pos-sucursal').value,'a','no se cambia en silencio una venta ya cargada');
},configure));
