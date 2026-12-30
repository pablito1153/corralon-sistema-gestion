import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';
const {formatMoney,formatMoneyAmount,formatMoneyInput,formatMoneyDraft,moneyInputValue}=createTsLoader()(root+'/packages/shared/src/money-format.ts');

test('todos los importes usan punto de miles, incluidos cuatro dígitos y valores negativos',()=>{
  for(const [number,display] of [[1000,'1.000'],[10000,'10.000'],[100000,'100.000'],[1000000,'1.000.000'],[-10000,'-10.000']]){
    assert.equal(formatMoneyAmount(number),display);
    assert.equal(formatMoney(number),'$ '+display);
  }
  assert.equal(formatMoney(10000.5),'$ 10.000,50');
});
test('formatear valores programáticos y texto pegado conserva el importe y los centavos',()=>{
  assert.equal(formatMoneyInput('10000.50',true),'10.000,5');
  assert.equal(formatMoneyInput(10000.5,true),'10.000,5');
  assert.equal(formatMoneyDraft('1.000.000,50',true),'1.000.000,50');
  assert.equal(moneyInputValue('1.000.000,50'),'1000000.50');
  assert.equal(formatMoneyDraft('-10000'),'-10.000');
});

function seed(data){
  data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  data.tables.clientes=[{id:'cliente',nombre:'Cliente QA',limite_credito:0}];
  data.tables.productos=[{codigo:'QA',nombre:'Material QA',categoria:'Materiales',unidad:'Unidad',costo:1000000,estado:'activo',por_encargo:false}];
  data.tables.stock_sucursal=[{id:'["QA","qa"]',producto_codigo:'QA',sucursal:'qa',cantidad:20}];
  data.tables.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0}];
  data.tables.ventas=[{numero:1,cliente_id:'cliente',vendedor:'Propietario QA',sucursal:'qa',subtotal:1000000,descuento:0,total:1000000,descuento_pct:0,
    estado:'esperando_cobro',condicion:'contado',modalidad:'retiro',fecha:'2026-10-15',hora:'10:00',entrega:{tipo:'retiro',costoEnvio:0}}];
  data.tables.venta_items=[{id:'[1,0]',venta_numero:1,codigo:'QA',nombre:'Material QA',cantidad:1,precio:1000000,costo:1000000,orden:0}];
}
test('los campos nuevos se muestran agrupados de inmediato y escribir o pegar no cambia el monto guardado',()=>withSystem(async ({$,click,nav,raw,enter,data})=>{
  await nav('personal');await click('[data-ptab="empleados"]');await click('#puestos-nuevo');
  const amount=$('#puesto-jornada');
  assert.equal(amount.type,'text');assert.ok(amount.classList.contains('in-money'));
  for(const [value,display] of [['10000','10.000'],['100000','100.000'],['1000000','1.000.000']]){
    enter(amount,value);assert.equal(raw(amount),display);assert.equal(Number(amount.value),Number(value));
  }
  amount.value='10000.5';assert.equal(raw(amount),'10.000,5');assert.equal(Number(amount.value),10000.5);
  enter(amount,'1.000.000,50');assert.equal(raw(amount),'1.000.000,50');assert.equal(Number(amount.value),1000000.5);
  $('#puesto-nombre').value='Puesto QA formato';await click('#puesto-crear');
  // 18/12/2026 · Los puestos se pagan por hora, en pesos enteros: 1.000.000,50 se guarda como 1.000.001.
  assert.equal(data.tables.configuracion_empresa[0].puestos.find(p=>p.nombre==='Puesto QA formato').valorHora,1000001);
  assert.equal(raw([...document.querySelectorAll('.puesto-valor')].at(-1)),'1.000.001');
},seed));

test('ticket de prueba, comprobante de venta, presupuesto y caja muestran los mismos separadores',()=>withSystem(async ({$,click,change,close,nav,raw,enter,data})=>{
  await nav('pos');await click([...document.querySelectorAll('#content button')].find(e=>e.textContent.includes('Imprimir ticket de prueba')));
  assert.equal(document.querySelectorAll('.print-doc').length,1);
  assert.match($('.print-doc').textContent,/12\.500/);assert.match($('.print-doc').textContent,/999\.999/);
  await nav('caja');await change('#caja-filtro','todos');await click('.caja-ver[data-numero="1"]');
  assert.equal(raw($('.ep-monto')),'1.000.000');assert.equal(raw($('#cobro-recibido')),'1.000.000');
  enter($('.ep-monto'),'1000000');await click('#cobro-confirmar');
  assert.equal(data.tables.venta_pagos[0].monto,1000000);
  await click([...document.querySelectorAll('.modal button')].find(e=>e.textContent.trim()==='Comprobante de venta'));
  assert.equal(document.querySelectorAll('.print-doc').length,2);
  for(const copy of document.querySelectorAll('.print-doc'))assert.match(copy.textContent,/\$ 1\.000\.000/);
  await nav('pos');await change('#pos-cliente','cliente');await click('.product-pick');await click('#pos-presupuesto');
  for(const copy of document.querySelectorAll('.print-doc'))assert.match(copy.textContent,/\$ 1\.000\.000/);
},seed));

test('un cero negativo o un resto de redondeo se muestran como cero',()=>{
  assert.equal(formatMoney(-0),'$ 0');assert.equal(formatMoney(-0.001),'$ 0');assert.equal(formatMoney(0.004),'$ 0');assert.equal(formatMoney(-0.5),'$ -0,50');
});
