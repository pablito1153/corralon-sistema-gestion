/** Costo final de compra y ganancia sobre costo. La base aplica la misma cuenta al guardar (20261223183312_costo_desde_compras.sql). */
const r2=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
/** Desglose que la base deja en `producto.costoDetalle`. */
export interface CostDetail {ocId:string;oc:number;proveedorId:string;fecha:string;costoNeto:number;ivaPct:number;costoFlete:number;costoFinal:number;costoAnterior:number;costoProvAnterior?:number|null;en:string;revisado?:boolean;previo?:CostDetail}
export const finalCost=(net:number,vatPct:number,freight:number):number=>r2((Number(net)||0)*(1+(Number(vatPct)||0)/100)+(Number(freight)||0));
/** Ganancia sobre el costo; null si falta el costo o el precio. */
export function profit(price:number,cost:number):{monto:number;pct:number}|null{
 if(!(cost>0)||!(price>0))return null;
 return {monto:r2(price-cost),pct:Math.round((price-cost)/cost*1000)/10};
}
/** A $10 más cercanos, como el resto de los precios; los artículos de menos de $100 conservan centavos para que el cambio no se pierda. */
export const roundPrice=(n:number):number=>n>=100?Math.round(n/10)*10:r2(n);
export type PriceRule={tipo:'pct'|'monto'|'ganancia';valor:number};
/** Precio nuevo según la regla, o null si no se puede calcular (sin precio, sin costo o resultado no válido). */
export function priceByRule(rule:PriceRule,price:number,cost:number):number|null{
 if(!Number.isFinite(rule.valor))return null;
 if(rule.tipo==='ganancia'?!(cost>0):!(price>0))return null;
 const next=roundPrice(rule.tipo==='pct'?price*(1+rule.valor/100):rule.tipo==='monto'?price+rule.valor:cost*(1+rule.valor/100));
 return next>0?next:null;
}
