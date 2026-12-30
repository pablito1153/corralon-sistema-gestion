import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// 18/12/2026 · Asistencia por hora trabajada (sábado con presente = día completo) y presente solo desde la red del corralón.
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const tick=()=>new Promise(r=>setTimeout(r,20));
const lunesPasado=()=>{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7)-7);return d;};
const dia=n=>{const d=lunesPasado();d.setDate(d.getDate()+n);return iso(d);};
function base(data){
  const t=data.tables;
  t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  Object.assign(t.configuracion_empresa[0],{horarios:{mananaDesde:'08:00',mananaHasta:'12:30',tardeDesde:'16:00',tardeHasta:'20:00',sabadoDesde:'08:00',sabadoHasta:'12:00',toleranciaMin:0},
    puestos:[{nombre:'Operario',valorHora:1000},{nombre:'Viejo',valorDia:8500}]});
  t.empleados=[{id:'e1',nombre:'Empleado QA',puesto:'Operario',sucursal:'qa',activo:true},{id:'e2',nombre:'Viejo QA',puesto:'Viejo',sucursal:'qa',activo:true}];
  t.asistencias=[
    {id:'a1',empleado_id:'e1',fecha:dia(0),turno:'mañana',ingreso:'08:00',salida:'12:30'},{id:'a2',empleado_id:'e1',fecha:dia(0),turno:'tarde',ingreso:'16:00',salida:'20:00'},
    {id:'a3',empleado_id:'e1',fecha:dia(1),turno:'mañana',ingreso:'08:10',salida:'12:00'},{id:'a4',empleado_id:'e1',fecha:dia(2),turno:'mañana',ingreso:'08:00',salida:''},
    {id:'a5',empleado_id:'e1',fecha:dia(5),turno:'mañana',ingreso:'08:00',salida:'10:00'}];
}
const fila=nombre=>[...document.querySelectorAll('#content tr')].find(tr=>tr.textContent.includes(nombre));

test('sueldo por hora: turnos reales, sábado como día completo y aviso de turno sin salida', ()=>withSystem(async h=>{
  await h.nav('personal');await h.click('[data-ptab="sueldos"]');await h.click('#ps-prev');
  const f=fila('Empleado QA').textContent;
  assert.match(f,/20 h 50 min/);       // 8:30 + 3:50 + sábado completo 8:30
  assert.match(f,/sábado completo/);
  assert.match(f,/1 turno sin salida/);
  assert.match(f,/20\.833/);            // 1250 min × $1.000/h
  // Un puesto sin valor por hora toma su jornada ÷ 8,5 h.
  await h.click('[data-ptab="empleados"]');
  assert.equal(Number([...document.querySelectorAll('.puesto-valor')][1].value),1000);
},base));

test('la red del corralón se registra desde Sucursales y el presente avisa si falta', ()=>withSystem(async h=>{
  await h.nav('personal');
  assert.match(h.$('#content').textContent,/Sin red registrada/);
  await h.nav('sucursales');
  assert.match(h.$('#redes-asistencia').textContent,/Sin registrar/);
  await h.click('[data-red-registrar="qa"]');await tick();await h.click('#confirm-ok');await tick();
  assert.deepEqual(h.data.tables.sucursales[0].metadata.redesAsistencia.map(r=>r.ip),['181.1.2.3']);
  assert.match(h.$('#redes-asistencia').textContent,/181\.1\.2\.3/);
  await h.nav('personal');
  assert.match(h.$('#content').textContent,/solo se acepta desde el WiFi del corralón/);
},base));
