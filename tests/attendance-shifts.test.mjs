import test from 'node:test';import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';import {withSystem} from './helpers/system-harness.mjs';
const {attendanceMoment,attendanceWindow,activeAttendanceShift,attendanceScheduleError}=createTsLoader()(root+'/packages/shared/src/attendance-shifts.ts');
const schedule={mananaDesde:'08:00',mananaHasta:'12:00',tardeDesde:'16:00',tardeHasta:'20:00',sabadoDesde:'08:00',sabadoHasta:'12:00',toleranciaMin:15};
const arg=(time,day='2026-10-15')=>new Date(day+'T'+time+':00-03:00');
test('mañana y tarde se habilitan solo en sus horarios, con inicio incluido y fin excluido',()=>{
 for(const [time,shift]of [['07:59',null],['08:00','mañana'],['11:59','mañana'],['12:00',null],['15:59',null],['16:00','tarde'],['19:59','tarde'],['20:00',null]]){assert.equal(activeAttendanceShift(schedule,arg(time)),shift,time);for(const t of ['mañana','tarde'])assert.equal(attendanceWindow(schedule,t,arg(time)).allowed,t===shift,time+' '+t);}
 assert.equal(attendanceWindow(schedule,'otro',arg('09:00')).allowed,false);
});
test('horarios personalizados y tolerancia no permiten fichar el otro turno o anticiparlo',()=>{
 const custom={...schedule,mananaDesde:'07:00',mananaHasta:'11:00',tardeDesde:'13:00',tardeHasta:'17:00'};
 assert.equal(activeAttendanceShift(custom,arg('13:10')),'tarde');assert.equal(attendanceWindow(custom,'mañana',arg('13:10')).allowed,false);assert.equal(attendanceWindow(schedule,'mañana',arg('07:55')).allowed,false);
 assert.match(attendanceScheduleError({...schedule,tardeDesde:'10:00'}),/superponerse/);assert.match(attendanceScheduleError({...schedule,mananaDesde:'25:00'}),/válidas/);assert.equal(attendanceWindow({},'mañana',arg('09:00')).allowed,false);
});
test('sábado usa su horario propio, no habilita tarde y domingo no registra presentes',()=>{
 const custom={...schedule,sabadoDesde:'09:00',sabadoHasta:'13:00'};assert.equal(attendanceWindow(custom,'mañana',arg('08:30','2026-10-17')).allowed,false);assert.equal(activeAttendanceShift(custom,arg('12:30','2026-10-17')),'mañana');assert.equal(attendanceWindow(custom,'tarde',arg('16:30','2026-10-17')).allowed,false);assert.equal(activeAttendanceShift(schedule,arg('09:00','2026-10-18')),null);
});
test('fecha y hora corresponden a Argentina y no al huso del navegador',()=>{
 assert.deepEqual(attendanceMoment(new Date('2026-10-16T01:30:00Z')),{iso:'2026-10-15',fecha:'15/10/2026',hora:'22:30',weekday:4,minutes:1350});assert.equal(attendanceMoment(new Date('2026-10-16T03:00:00Z')).hora,'00:00');
});
function seed(data){data.tables.sucursales=[{id:'qa',nombre:'Casa central',activa:true}];data.tables.empleados=[{id:'e1',nombre:'Empleado uno',puesto:'Operario',sucursal:'qa',activo:true},{id:'e2',nombre:'Empleado dos',puesto:'Operario',sucursal:'qa',activo:true}];data.tables.configuracion_empresa[0].horarios={...schedule};}
async function withClock(run,configure=seed,initial='2026-10-15T09:00:00-03:00'){const RealDate=globalThis.Date;let stamp=initial;globalThis.Date=class extends RealDate{constructor(...args){if(args.length)super(...args);else super(stamp);}};try{await withSystem(h=>run({...h,advance:value=>stamp=value}),configure);}finally{globalThis.Date=RealDate;}}
const button=(id,turno,kind='ingreso')=>'.as-marcar[data-e="'+id+'"][data-t="'+turno+'"][data-k="'+kind+'"]';
test('por la mañana no se puede marcar la tarde, aun forzando el botón deshabilitado',()=>withClock(async h=>{
 await h.nav('personal');assert.equal(h.$(button('e1','mañana')).disabled,false);const afternoon=h.$(button('e1','tarde'));assert.equal(afternoon.disabled,true);assert.match(afternoon.title,/16:00 a 20:00/);afternoon.disabled=false;await h.click(afternoon);assert.equal(h.commits.length,0);assert.equal(h.data.tables.asistencias.length,0);
 await h.click(button('e1','mañana'));assert.equal(h.data.tables.asistencias.length,1);assert.equal(h.data.tables.asistencias[0].turno,'mañana');assert.equal(h.data.tables.asistencias[0].ingreso,'09:00');assert.equal(h.data.tables.asistencias[0].fecha,'2026-10-15');
}));
test('por la tarde se bloquea mañana y se permite el presente de tarde',()=>withClock(async h=>{
 await h.nav('personal');assert.equal(h.$(button('e1','mañana')).disabled,true);assert.equal(h.$(button('e1','tarde')).disabled,false);await h.click(button('e1','mañana'));assert.equal(h.commits.length,0);await h.click(button('e1','tarde'));assert.equal(h.data.tables.asistencias[0].turno,'tarde');assert.equal(h.data.tables.asistencias[0].ingreso,'16:30');
},seed,'2026-10-15T16:30:00-03:00'));
test('un botón abierto en otro turno vuelve a validar la hora antes de guardar',()=>withClock(async h=>{
 await h.nav('personal');const morning=h.$(button('e1','mañana'));h.advance('2026-10-15T16:30:00-03:00');await h.click(morning);assert.equal(h.commits.length,0);assert.equal(h.$(button('e1','mañana')).disabled,true);assert.equal(h.$(button('e1','tarde')).disabled,false);
}));
test('la salida sigue disponible después del turno y no duplica el presente',()=>withClock(async h=>{
 await h.nav('personal');await h.click(button('e1','mañana'));h.advance('2026-10-15T16:30:00-03:00');await h.nav('personal');await h.click(button('e1','mañana','salida'));assert.equal(h.data.tables.asistencias.length,1);assert.equal(h.data.tables.asistencias[0].ingreso,'09:00');assert.equal(h.data.tables.asistencias[0].salida,'16:30');
}));
test('cambio de fecha en una pestaña abierta marca el día actual, no el día anterior',()=>withClock(async h=>{
 await h.nav('personal');const morning=h.$(button('e1','mañana'));h.advance('2026-10-16T09:00:00-03:00');await h.click(morning);assert.equal(h.data.tables.asistencias[0].fecha,'2026-10-16');assert.match(h.$('#content').textContent,/16\/10\/2026/);
}));
test('fuera de horario ambos presentes quedan bloqueados y el sábado no ofrece tarde',()=>withClock(async h=>{
 await h.nav('personal');for(const t of ['mañana','tarde'])assert.equal(h.$(button('e1',t)).disabled,true);h.advance('2026-10-17T09:30:00-03:00');await h.nav('personal');assert.equal(document.querySelector(button('e1','tarde')),null);assert.equal(h.$(button('e1','mañana')).disabled,false);h.advance('2026-10-18T09:30:00-03:00');await h.nav('personal');assert.equal(h.$(button('e1','mañana')).disabled,true);
},seed,'2026-10-15T13:00:00-03:00'));
test('horarios superpuestos no se guardan y un cambio válido se aplica al presente',()=>withClock(async h=>{
 await h.nav('configuracion');h.$('#cfg-h3').value='11:00';await h.click('#cfg-var-guardar');assert.equal(h.commits.length,0);h.$('#cfg-h1').value='07:00';h.$('#cfg-h3').value='16:00';await h.click('#cfg-var-guardar');assert.equal(h.commits.length,1);await h.nav('personal');assert.equal(h.$(button('e1','mañana')).disabled,false);
},seed,'2026-10-15T07:30:00-03:00'));
