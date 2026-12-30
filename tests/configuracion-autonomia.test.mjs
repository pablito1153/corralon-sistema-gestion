import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// 18/12/2026 · Configuración más autónoma: planes de tarjeta (modificar, archivar), rubros de gastos, unidades y pie de comprobantes.
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const tick=()=>new Promise(r=>setTimeout(r,20));
const boton=(texto,dentro=document)=>[...dentro.querySelectorAll('button')].find(b=>b.textContent.trim()===texto);
function base(data){
  const t=data.tables;
  t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0,usuario:'Cajera QA',turno:'mañana',fecha_apertura:iso(new Date()),hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];
  t.configuracion_empresa[0].tarjetas=[{id:'visa3',tarjeta:'Visa',tipo:'Crédito',cuotas:3,recargoPct:10},{id:'naranja6',tarjeta:'Naranja',tipo:'Crédito',cuotas:6,recargoPct:20}];
}
const filaTarjeta=nombre=>[...document.querySelectorAll('#content tr')].find(tr=>tr.textContent.includes(nombre)&&tr.querySelector('.cfg-tj'));

test('un plan de tarjeta se modifica y, archivado, deja de ofrecerse en el punto de venta', ()=>withSystem(async h=>{
  await h.nav('configuracion');
  boton('Modificar',filaTarjeta('Naranja')).click();
  h.$('#tarjeta-cuotas').value='12';h.$('#tarjeta-recargo').value='35';
  await h.click('#tarjeta-crear');await tick();
  const plan=h.data.tables.configuracion_empresa[0].tarjetas.find(t=>t.id==='naranja6');
  assert.equal(plan.cuotas,12);assert.equal(plan.recargoPct,35);
  boton('Archivar',filaTarjeta('Visa')).click();await tick();
  assert.equal(h.data.tables.configuracion_empresa[0].tarjetas.find(t=>t.id==='visa3').activa,false);
  assert.match(filaTarjeta('Visa').textContent,/Archivada/);
  await h.nav('pos');await h.change('#pos-fp-medio','Tarjeta');
  const opciones=[...h.$('#pos-fp-plan').options].map(o=>o.value);
  assert.deepEqual(opciones,['naranja6']);
},base));

test('rubros de gastos, unidades y pie de comprobantes se administran desde Configuración', ()=>withSystem(async h=>{
  await h.nav('configuracion');
  h.$('#cfg-gasto-nuevo').value='Publicidad QA';await h.click('#cfg-gasto-add');await tick();
  h.$('#cfg-unidad-nueva').value='Pallet QA';await h.click('#cfg-unidad-add');await tick();
  assert.match(h.$('#content').textContent,/Pallet QA/);
  h.$('#cfg-pie').value='Cambios dentro de los 7 días QA';await h.click('#cfg-pie-guardar');await tick();
  await h.nav('cajadiaria');
  boton('Registrar gasto / retiro').click();
  assert.ok([...h.$('#cd-categoria').options].some(o=>o.textContent==='Publicidad QA'),'falta el rubro nuevo en el egreso');
  await h.click('#modal-close');
  await h.nav('pos');
  [...document.querySelectorAll('#content button')].find(b=>/ticket de prueba/i.test(b.textContent)).click();
  assert.match(h.$('.print-doc').textContent,/Cambios dentro de los 7 días QA/);
},base));
