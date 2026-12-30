import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';
const {weekOvertime,weekGross,overtimePct}=createTsLoader()(root+'/packages/shared/src/overtime.ts');
const h=n=>n*60,semana=(semana,sabado,extra={})=>weekOvertime({semana:h(semana),sabado:h(sabado||0),vinoSabado:sabado!=null,diaCompleto:h(8),horarioSabado:h(4),...extra});
const horas=r=>[r.comunes/60,r.extraSemana/60,r.extraSabado/60];

test('las horas de más cubren el sábado y solo lo que sobra es extra',()=>{
 assert.deepEqual(horas(semana(46,4)),[48,2,0]);
 assert.deepEqual(horas(semana(42,4)),[48,0,0],'no alcanza a cubrir: el sábado se paga completo igual');
 assert.deepEqual(horas(semana(40,2)),[48,0,0]);
 assert.deepEqual(horas(semana(43,7)),[48,0,2],'cubre primero la semana y después el propio sábado');
 assert.deepEqual(horas(semana(42,null)),[40,2,0],'sin sábado no hay nada que cubrir');
 assert.deepEqual(horas(semana(36,4)),[44,0,0],'con un día de ausencia parcial, sin horas de más');
});
test('el recargo se suma a la hora común y admite valores distintos para el sábado',()=>{
 assert.equal(weekGross(semana(46,4),1000,50,50),51000);
 assert.equal(weekGross(semana(46,4),1000,0,100),50000);
 assert.equal(weekGross(semana(43,7),1000,50,100),52000);
 assert.equal(overtimePct(undefined),50);assert.equal(overtimePct(0),0);assert.equal(overtimePct('80'),80);assert.equal(overtimePct(-1),50);
});
function seed(data){
 const t=data.tables;t.sucursales=[{id:'a',nombre:'Central',activa:true}];
 t.empleados=[{id:'e',nombre:'Empleado QA',puesto:'Operario',sucursal:'a',activo:true}];
 Object.assign(t.configuracion_empresa[0],{puestos:[{nombre:'Operario',valorHora:1000}],horarios:{mananaDesde:'08:00',mananaHasta:'12:00',tardeDesde:'14:00',tardeHasta:'18:00',sabadoDesde:'08:00',sabadoHasta:'12:00',toleranciaMin:0}});
 t.asistencias=[];
 for(let d=12;d<=16;d++)t.asistencias.push({id:'m'+d,empleado_id:'e',fecha:'2026-10-'+d,turno:'mañana',ingreso:'08:00',salida:'12:00'},{id:'t'+d,empleado_id:'e',fecha:'2026-10-'+d,turno:'tarde',ingreso:'14:00',salida:d<15?'20:00':'18:00'});
 t.asistencias.push({id:'s',empleado_id:'e',fecha:'2026-10-17',turno:'mañana',ingreso:'08:00',salida:'12:00'});
 t.cajas=[{id:'["pos","a"]',canal:'pos',sucursal:'a',abierta:true,fecha_apertura:'2026-10-17',hora_apertura:'08:00',monto_inicial:90000,turno:'mañana',usuario:'Cajera'}];
 t.caja_movimientos=[{id:'["[\\"pos\\",\\"a\\"]",0]',caja_id:'["pos","a"]',orden:0,tipo:'apertura',monto:90000,medio_pago:'Efectivo',metadata:{fecha:'17/10/2026'}}];
}
async function clock(run){const RealDate=globalThis.Date;globalThis.Date=class extends RealDate{constructor(...args){if(args.length)super(...args);else super('2026-10-17T13:00:00-03:00');}};try{await withSystem(run,seed);}finally{globalThis.Date=RealDate;}}
test('Sueldos muestra comunes y extra, y el pago guarda el bruto con recargo',()=>clock(async s=>{
 await s.nav('personal');await s.click('[data-ptab="sueldos"]');
 const text=s.$('#content').textContent;assert.match(text,/48 h/);assert.match(text,/\+ 2 h extra/);assert.match(text,/51\.000/);
 await s.click('.sueldo-pagar[data-e="e"]');await s.click('#sp-confirmar');
 const p=s.data.tables.liquidaciones_sueldo[0];assert.equal(p.bruto,51000);assert.equal(p.metadata.horas,50);assert.equal(p.metadata.horasExtra,2);assert.match(s.$('#content').textContent,/\+ 2 h extra/);
}));
test('el recargo se cambia en Configuración y rechaza valores inválidos',()=>clock(async s=>{
 await s.nav('configuracion');
 if(!s.$('#cfg-extra'))for(const b of [...document.querySelectorAll('#content .tab-btn')].map(b=>b.textContent)){await s.click([...document.querySelectorAll('#content .tab-btn')].find(x=>x.textContent===b));if(s.$('#cfg-extra'))break;}
 assert.equal(s.$('#cfg-extra').value,'50');
 s.$('#cfg-extra').value='';await s.click('#cfg-var-guardar');assert.equal(s.commits.length,0);
 s.$('#cfg-extra').value='100';await s.click('#cfg-var-guardar');
 assert.equal(s.data.tables.configuracion_empresa[0].horarios.recargoExtraPct,100);assert.equal(s.data.tables.configuracion_empresa[0].horarios.recargoExtraSabadoPct,50);
 await s.nav('personal');await s.click('[data-ptab="sueldos"]');assert.match(s.$('#content').textContent,/52\.000/);
}));
