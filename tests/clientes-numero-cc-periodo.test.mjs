import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// 17/12/2026 · Número de cliente (lo asigna el servidor) y período del historial de cuenta corriente.
const dmy=d=>String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')+'/'+d.getFullYear();
const haceDias=n=>{const d=new Date();d.setDate(d.getDate()-n);return dmy(d);};
function base(data){
  const t=data.tables;
  t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  t.clientes=[{id:'a',nombre:'Ana QA',numero:1,limite_credito:500000},{id:'b',nombre:'Beto QA',numero:2,limite_credito:0},{id:'consumidor-final',nombre:'Consumidor final',limite_credito:0,metadata:{sistema:true}}];
  t.cuenta_corriente_movimientos=[
    {id:'m1',cliente_id:'a',orden:1,numero:1,fecha:haceDias(200),tipo:'venta',monto:10000,comprobante:'#VIEJA',observacion:'',usuario:'QA'},
    {id:'m2',cliente_id:'a',orden:2,numero:2,fecha:haceDias(10),tipo:'venta',monto:3000,comprobante:'#NUEVA',observacion:'',usuario:'QA'},
  ];
}

test('el número de cliente se ve en el listado y se puede buscar por número', ()=>withSystem(async h=>{
  await h.nav('clientes');
  assert.match(h.$('#content thead').textContent,/N°/);
  h.$('#cli-search').value='#2';await h.$('#cli-search').oninput({target:h.$('#cli-search')});
  const filas=[...document.querySelectorAll('#content tbody tr')];
  assert.equal(filas.length,1);assert.match(filas[0].textContent,/Beto QA/);
},base));

test('el historial de cuenta corriente se filtra por período y arranca con el saldo anterior', ()=>withSystem(async h=>{
  await h.nav('cuentascorrientes');
  await h.click('.cc-ver[data-ccid="a"]');
  let modal=h.$('#modal-box').textContent;
  assert.match(modal,/#VIEJA/);assert.match(modal,/#NUEVA/);assert.match(modal,/N° 1/);
  const sel=h.$('#cc-periodo');sel.value='2m';await sel.onchange({target:sel});
  modal=h.$('#modal-box').textContent;
  assert.doesNotMatch(modal,/#VIEJA/);assert.match(modal,/#NUEVA/);
  assert.match(modal,/Saldo anterior.*10\.000/);
  assert.match(modal,/Desde el/);
},base));
