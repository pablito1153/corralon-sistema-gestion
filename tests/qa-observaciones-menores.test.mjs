import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

const configure=data=>{
  data.tables.sucursales=[{id:'a',nombre:'Sucursal A',activa:true}];
  data.tables.productos=[{codigo:'QA',nombre:'Material QA',categoria:'Materiales',unidad:'Unidad',costo:100,estado:'activo',por_encargo:false}];
  data.tables.stock_sucursal=[{id:'["QA","a"]',producto_codigo:'QA',sucursal:'a',cantidad:50}];
};
const digits=text=>Number(String(text).replace(/\D/g,''));

test('el total del POS se actualiza mientras se escribe la cantidad, sin guardar ni redibujar',()=>withSystem(async ({$,nav,click,enter,commits})=>{
  await nav('pos');
  await click('.product-pick');
  const unit=digits($('#pos-total').textContent);
  assert.ok(unit>0);
  const input=$('.pos-qty'),before=commits.length;
  enter(input,'3');
  assert.equal(digits($('#pos-total').textContent),unit*3,'el total refleja la cantidad sin salir del campo');
  assert.equal(digits($('#pos-subtotal').textContent),unit*3);
  assert.equal($('.pos-qty'),input,'el campo no se redibuja: conserva el foco');
  assert.equal(commits.length,before,'escribir no genera escrituras');
  enter(input,'');
  assert.equal(digits($('#pos-total').textContent),unit*3,'un campo vacío no deja el carrito en cantidad inválida');
},configure));

test('el email del cliente es opcional pero, si se completa, tiene que tener formato de correo',()=>withSystem(async ({$,nav,click,enter,data})=>{
  await nav('pos');
  const abrir=async()=>{await click('#pos-new-client');};
  await abrir();
  enter('#nc-nombre','Cliente QA');
  enter('#nc-email','esto no es un correo');
  await click('#nc-save');
  assert.equal(data.tables.clientes.length,0,'un email inválido no guarda el cliente');
  assert.ok(document.getElementById('nc-save'),'el formulario sigue abierto para corregirlo');
  enter('#nc-email','cliente@correo.com');
  await click('#nc-save');
  assert.equal(data.tables.clientes.length,1);
  assert.equal(data.tables.clientes[0].email,'cliente@correo.com');
  await nav('pos');await abrir();
  enter('#nc-nombre','Cliente sin email');
  enter('#nc-email','');
  await click('#nc-save');
  assert.equal(data.tables.clientes.length,2,'sin email se guarda normalmente');
},configure));
