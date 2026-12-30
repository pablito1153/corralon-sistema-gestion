/** Attendance uses Argentina's calendar even if the browser has another time zone. */
export type AttendanceShift='mañana'|'tarde';
const argClock=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function attendanceMoment(now=new Date()){
 const parts=Object.fromEntries(argClock.formatToParts(now).map(p=>[p.type,p.value]));
 const iso=parts.year+'-'+parts.month+'-'+parts.day;
 return {iso,fecha:parts.day+'/'+parts.month+'/'+parts.year,hora:parts.hour+':'+parts.minute,weekday:new Date(iso+'T12:00:00Z').getUTCDay(),minutes:Number(parts.hour)*60+Number(parts.minute)};
}
export function attendanceMinutes(value:unknown):number|null{
 if(typeof value!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))return null;
 const [h,m]=value.split(':').map(Number);return h*60+m;
}
export function attendanceScheduleError(h:any):string|null{
 const values=['mananaDesde','mananaHasta','tardeDesde','tardeHasta','sabadoDesde','sabadoHasta'].map(k=>attendanceMinutes(h?.[k]));
 if(values.some(n=>n==null))return 'Revisá los horarios en Configuración: usá horas válidas en formato HH:MM.';
 const [m1,m2,t1,t2,s1,s2]=values as number[];
 if(m1>=m2||t1>=t2||s1>=s2||m2>t1)return 'Revisá los horarios en Configuración: cada turno debe terminar después de comenzar y los turnos no pueden superponerse.';
 return null;
}
export function attendanceWindow(h:any,shift:string,now=new Date()){
 const clock=attendanceMoment(now),error=attendanceScheduleError(h);
 let from='',to='',reason='';
 if(shift!=='mañana'&&shift!=='tarde')reason='Turno de asistencia inválido.';
 else if(clock.weekday===0)reason='No se registran presentes los domingos.';
 else if(clock.weekday===6&&shift==='tarde')reason='Los sábados solo se registra el turno mañana.';
 else if(error)reason=error;
 else{
  from=shift==='tarde'?h.tardeDesde:clock.weekday===6?h.sabadoDesde:h.mananaDesde;
  to=shift==='tarde'?h.tardeHasta:clock.weekday===6?h.sabadoHasta:h.mananaHasta;
  if(clock.minutes<attendanceMinutes(from)!||clock.minutes>=attendanceMinutes(to)!)reason='El presente del turno '+shift+' solo puede registrarse de '+from+' a '+to+' (hora argentina).';
 }
 return {...clock,from,to,allowed:!reason,reason};
}
export function activeAttendanceShift(h:any,now=new Date()):AttendanceShift|null{
 return (['mañana','tarde'] as const).find(shift=>attendanceWindow(h,shift,now).allowed)??null;
}
