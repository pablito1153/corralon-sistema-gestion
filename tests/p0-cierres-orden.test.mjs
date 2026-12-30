import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// P0 · R27 + X3: los cierres se ordenan por el instante en que se rindieron y se ven la apertura y la rendición.
const cierre=(id,fecha,rendidoEn,fechaCierre,horaCierre,estado='pendiente_control')=>({
  id,canal:'pos',sucursal:'qa',fecha,usuario:'Cajera QA',turno:'mañana',estado,esperado:1000,contado:1000,diferencia:0,monto_inicial:0,fondo_siguiente:0,
  otros_medios:{},controlado_por:estado==='controlado'?'Dueño QA':null,fecha_control:estado==='controlado'?fecha:null,recontado:estado==='controlado'?1000:null,
  metadata:{rendidoEn,fechaCierre,horaCierre,horaApertura:'08:00',sesionId:'s-'+id,detalleCierre:{version:1,totals:{}}}});

function seed(data){
  data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  data.tables.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:false,monto_inicial:0}];
  // Orden de carga deliberadamente desordenado respecto del tiempo (como en la base real, donde «orden» es de inserción).
  data.tables.cierres_caja=[
    cierre('a','2026-11-23','2026-11-23T12:00:00Z','23/11/2026','09:00'),
    cierre('b','2026-11-30','2026-11-30T11:46:00Z','30/11/2026','08:46'),
    cierre('c','2026-11-23','2026-11-26T12:47:00Z','26/11/2026','09:47'),   // abierto el 23, rendido el 26
    cierre('d','2026-11-23','2026-11-23T11:07:00Z','23/11/2026','08:07'),
  ];
}
const filas=(selector,$)=>[...$(selector).querySelectorAll('tbody tr')].map(r=>[...r.cells].slice(0,2).map(c=>c.textContent.trim()));

test('R27 · «Turnos cerrados» va en orden cronológico (del más reciente al más antiguo, 21/12/2026) según la rendición, mostrando apertura y rendición',()=>withSystem(async ({$,nav,click})=>{
  await nav('cajadiaria');await click('[data-ctab="mostrador"],[data-ctab="pos"]').catch?.(()=>{});
  const tabla=[...document.querySelectorAll('h4')].find(h=>h.textContent.trim()==='Turnos cerrados');
  assert.ok(tabla,'se muestra «Turnos cerrados»');
  const filasTabla=[...tabla.nextElementSibling.querySelectorAll('tbody tr')].map(r=>[...r.cells].slice(0,2).map(c=>c.textContent.trim()));
  const cabecera=[...tabla.nextElementSibling.querySelectorAll('thead th')].map(h=>h.textContent.trim());
  assert.deepEqual(cabecera.slice(0,2),['Apertura','Rendido']);
  assert.deepEqual(filasTabla.map(f=>f[1]),['30/11/2026 08:46','26/11/2026 09:47','23/11/2026 09:00','23/11/2026 08:07']);
  assert.match(filasTabla[1][0],/^23\/11\/2026/,'el turno rendido el 26 conserva su fecha de apertura 23/11');
},seed));

test('R27 · «Control de cierres» ordena los pendientes del más reciente al más antiguo por rendición (21/12)',()=>withSystem(async ({$,nav,click})=>{
  await nav('cajadiaria');await click('[data-ctab="control"]');
  const tablas=[...document.querySelectorAll('#content table')];
  const pendientes=[...tablas[0].querySelectorAll('tbody tr')].map(r=>r.cells[1].textContent.trim());
  assert.deepEqual(pendientes,['30/11/2026 08:46','26/11/2026 09:47','23/11/2026 09:00','23/11/2026 08:07']);
},seed));
