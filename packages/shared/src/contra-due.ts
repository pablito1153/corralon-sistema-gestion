/** Calendar-day deadlines for cash-on-delivery sales outside current accounts. */
export function dayKey(value:unknown):string{
 if(value instanceof Date){if(!Number.isFinite(value.getTime()))return '';return value.getFullYear()+'-'+String(value.getMonth()+1).padStart(2,'0')+'-'+String(value.getDate()).padStart(2,'0');}
 const text=String(value??'');const match=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
 const iso=match?match[3]+'-'+match[2]+'-'+match[1]:text;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return '';
 const date=new Date(iso+'T12:00:00');return Number.isFinite(date.getTime())&&dayKey(date)===iso?iso:'';
}
export const dayLabel=(value:unknown)=>{const iso=dayKey(value);return iso?iso.slice(8,10)+'/'+iso.slice(5,7)+'/'+iso.slice(0,4):'';};
export function addDays(value:unknown,days:number):string{const date=new Date(dayKey(value)+'T12:00:00');date.setDate(date.getDate()+days);return dayKey(date);}
export function contraWindow(sale:any,client:any,delivery:any=null,today:unknown=new Date()):any{
 const stored=sale.cobroDomicilio;
 if(!stored?.sinCuentaCorriente&&((Number(client?.limiteCredito)||0)>0||!(sale.entrega?.contrarrembolso||Number(delivery?.aCobrar)>0)))return null;
 const now=dayKey(today);
 const origin=dayKey(stored?.fechaOrigen)||dayKey(sale.fechaDespacho)||dayKey(delivery?.historial?.[0]?.fecha)||dayKey(sale.fecha)||now;
 const max=addDays(origin,2);
 const recorded=dayKey(stored?.fechaVencimiento);
 const due=recorded&&recorded>=origin&&recorded<=max?recorded:origin;
 return {origin,due,max,expired:due<now,legacy:!stored,daysOverdue:due<now?Math.round((Date.parse(now+'T12:00:00Z')-Date.parse(due+'T12:00:00Z'))/86400000):0};
}
/** Pure validation; call before touching cash, stock or delivery records. */
export function scheduleContra(sale:any,client:any,delivery:any=null,selected?:string,today:unknown=new Date()):any{
 const window=contraWindow(sale,client,delivery,today);if(!window)return null;
 const due=selected===undefined?window.due:dayKey(selected);
 if(!due||due<window.origin||due>window.max)throw Error('La fecha de cobro debe estar entre el despacho y un máximo de 2 días corridos.');
 if((window.expired&&due!==window.due)||(due<dayKey(today)&&due!==window.due))throw Error('Una deuda vencida conserva su fecha original; registrá el cobro desde el reporte de deudas.');
 return {...sale.cobroDomicilio,sinCuentaCorriente:true,fechaOrigen:window.origin,fechaVencimiento:due};
}
export function contraDebt(sale:any,client:any,delivery:any,total:number,payments:any[],balance:number,today:unknown=new Date()):any{
 if(['cancelado','cancelada','rechazado'].includes(sale.estado??sale.etapa))return null;
 const window=contraWindow(sale,client,delivery,today);if(!window?.expired)return null;
 const dated=payments.filter(p=>p.medio!=='Nota de crédito');
 const onTime=dated.filter(p=>{const date=dayKey(p.fecha)||dayKey(sale.fechaCobro)||dayKey(sale.fecha);return date&&date<=window.due;}).reduce((sum,p)=>sum+(Number(p.monto)||0),0);
 const atDue=Math.max(0,Math.round((total-onTime)*100)/100);
 if(atDue<=0)return null;
 return {...window,atDue,balance,latePaid:Math.max(0,Math.round((atDue-balance)*100)/100),status:balance>0?'Vencida':'Saldada fuera de plazo',estimated:window.legacy||dated.some(p=>!dayKey(p.fecha))};
}
