/** Horas extra de la semana (23/12/2026). El servidor repite esta cuenta: business_internal.attendance_week_pay.
    - De lunes a viernes, lo que pasa de la semana completa (5 días) son horas de más.
    - El sábado con presente se paga como un día completo. Las horas que le faltan (día completo − horario del sábado) se cubren
      primero con las horas de más de la semana y después con las del propio sábado. Si no alcanzan, el sábado se paga completo igual.
    - Lo que sobra es hora extra: se paga la hora común más el recargo. */
export const DEFAULT_OVERTIME_PCT=50;
export interface OvertimeInput{semana:number;sabado:number;vinoSabado:boolean;diaCompleto:number;horarioSabado:number}
export interface OvertimeResult{comunes:number;cubiertas:number;extraSemana:number;extraSabado:number;pagar:number}
/** Recargo guardado en Configuración: entero de 0 a 300; sin guardar, 50%. */
export function overtimePct(value:unknown):number{const n=value===''||value==null?NaN:Number(value);return Number.isInteger(n)&&n>=0&&n<=300?n:DEFAULT_OVERTIME_PCT;}
/** Todo en minutos. */
export function weekOvertime({semana,sabado,vinoSabado,diaCompleto,horarioSabado}:OvertimeInput):OvertimeResult{
 const completa=diaCompleto*5,deMas=Math.max(0,semana-completa),deMasSabado=vinoSabado?Math.max(0,sabado-horarioSabado):0;
 const faltan=vinoSabado?Math.max(0,diaCompleto-horarioSabado):0;
 const conSemana=Math.min(faltan,deMas),conSabado=Math.min(faltan-conSemana,deMasSabado);
 const comunes=Math.min(semana,completa)+(vinoSabado?diaCompleto:0),extraSemana=deMas-conSemana,extraSabado=deMasSabado-conSabado;
 return {comunes,cubiertas:conSemana+conSabado,extraSemana,extraSabado,pagar:comunes+extraSemana+extraSabado};
}
/** Sueldo bruto en pesos enteros. */
export function weekGross(r:OvertimeResult,valorHora:number,recargo:number,recargoSabado:number):number{
 return Math.round((r.comunes*100+r.extraSemana*(100+recargo)+r.extraSabado*(100+recargoSabado))*valorHora/6000);
}
