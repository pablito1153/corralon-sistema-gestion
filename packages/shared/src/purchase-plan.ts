/** 23/12/2026 · Compras con una entrega de dinero al recibir y el resto en cuotas, cada una con su importe y su vencimiento. */
export interface Installment{monto:number;vencimiento:string}
export interface PurchasePlan{entrega:number;cuotas:Installment[]}
export interface PlanPayment{tipo:'entrega'|'cuota';numero:number;monto:number;vencimiento:string;pagado:number;pendiente:number}
const round=(value:number)=>Math.round((value+Number.EPSILON)*100)/100;

/** Partes iguales en pesos enteros; la última absorbe la diferencia. */
export function splitInstallments(total:number,count:number):number[]{
 const n=Math.max(1,Math.floor(count)),amount=Math.max(0,round(total));
 const base=amount>=n?Math.floor(amount/n):round(Math.floor(amount*100/n)/100);
 return Array.from({length:n},(_,i)=>i===n-1?round(amount-base*(n-1)):base);
}
/** Plan aplicado al total vigente de la compra. Si el total cambió (otro IVA, algo que no llegó), la diferencia va a la última cuota;
 * si alcanza menos, se recorta desde el final. Lo pagado cubre primero la entrega y después las cuotas en orden. */
export function planSchedule(plan:PurchasePlan,total:number,pending:number,deliveryDate=''):PlanPayment[]{
 const rows:PlanPayment[]=[];let left=Math.max(0,round(total));
 const add=(tipo:'entrega'|'cuota',numero:number,amount:number,vencimiento:string)=>{const monto=round(Math.min(left,Math.max(0,amount)));left=round(left-monto);if(monto>0)rows.push({tipo,numero,monto,vencimiento,pagado:0,pendiente:monto});};
 add('entrega',0,plan.entrega,deliveryDate);
 plan.cuotas.forEach((c,i)=>add('cuota',i+1,i===plan.cuotas.length-1?Infinity:c.monto,c.vencimiento));
 let paid=round(Math.max(0,round(total)-Math.max(0,pending)));
 for(const row of rows){row.pagado=round(Math.min(paid,row.monto));row.pendiente=round(row.monto-row.pagado);paid=round(paid-row.pagado);}
 return rows;
}
