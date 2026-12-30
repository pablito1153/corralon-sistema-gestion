export const VAT_RATES=[0,10.5,21] as const;
export type VatRate=typeof VAT_RATES[number];
/** 21/12/2026 · R11 activado: 0% (decisión del cliente), 10,5% o 21%. Sin dato, 21% (lectura de operaciones anteriores). */
export function vatRate(value:unknown=21):VatRate{const rate=value==null||value===''?21:Number(value);if(rate!==0&&rate!==10.5&&rate!==21)throw new Error('El IVA del producto debe ser 0%, 10,5% o 21%.');return rate as VatRate;}
export function vatLabel(value:unknown):string{const rate=vatRate(value);return rate===10.5?'10,5%':rate===0?'0%':'21%';}
const cents=(value:number)=>Math.round((value+Number.EPSILON)*100);
const money=(value:number)=>cents(value)/100;
export interface VatDistribution{ivaPct:VatRate;proporcion:number}
export function itemVatDistribution(item:any):VatDistribution[]{
 if(Array.isArray(item.ivaDistribucion)&&item.ivaDistribucion.length){
  const rows=item.ivaDistribucion.map((r:any)=>({ivaPct:vatRate(r.ivaPct),proporcion:Number(r.proporcion)}));
  if(rows.some((r:VatDistribution)=>!Number.isFinite(r.proporcion)||r.proporcion<0)||Math.abs(rows.reduce((n:number,r:VatDistribution)=>n+r.proporcion,0)-1)>0.000001)throw new Error('La distribución de IVA del combo no es válida.');
  return rows;
 }
 return [{ivaPct:vatRate(item.ivaPct),proporcion:1}];
}
export function itemVatLabel(item:any):string{return [...new Set(itemVatDistribution(item).filter(r=>r.proporcion>0).map(r=>vatLabel(r.ivaPct)))].join(' / ');}
export function snapshotItemVat(item:any,products:any[],price:(product:any)=>number):any{
 if(item.ivaDistribucionPendiente)return item;
 if(item.ivaPct!=null||item.ivaDistribucion){itemVatDistribution(item);return item;}
 if(!item.esCombo){const product=products.find(p=>p.codigo===item.codigo);return {...item,ivaPct:vatRate(product?.ivaPct)};}
 const parts=(item.componentes||[]).map((c:any)=>{const product=products.find(p=>p.codigo===c.codigo);return {ivaPct:vatRate(product?.ivaPct),peso:Math.max(0,Number(c.cantidad)||0)*Math.max(0,Number(product?price(product):0)||0)};});
 const total=parts.reduce((n:number,p:any)=>n+p.peso,0);
 if(!total && new Set(parts.map((p:any)=>p.ivaPct)).size>1)return {...item,ivaDistribucionPendiente:true};
 if(!total)return {...item,ivaPct:parts[0]?.ivaPct??21};
 const share=(rate:number)=>parts.filter((p:any)=>p.ivaPct===rate).reduce((n:number,p:any)=>n+p.peso,0)/total;
 const zero=share(0),low=share(10.5);
 return {...item,ivaDistribucion:[{ivaPct:0,proporcion:zero},{ivaPct:10.5,proporcion:low},{ivaPct:21,proporcion:1-zero-low}].filter(p=>p.proporcion>0)};
}
export interface VatBreakdown{neto:number;iva105:number;iva21:number;total:number;base105:number;base21:number}
/** Prices include VAT. Allocate discounts proportionally, freight at 21%, and preserve cents. */
export function inclusiveVat(items:any[],total:number,shipping=0):VatBreakdown{
 const sign=total<0?-1:1,all=Math.abs(cents(total)),freight=Math.min(all,Math.abs(cents(shipping))),goods=all-freight;
 let weight=0,lowWeight=0,zeroWeight=0;
 for(const item of items){const value=Math.max(0,Number(item.importe??(item.cantidad*item.precio))||0);const dist=itemVatDistribution(item);weight+=value;lowWeight+=value*dist.filter(r=>r.ivaPct===10.5).reduce((n,r)=>n+r.proporcion,0);zeroWeight+=value*dist.filter(r=>r.ivaPct===0).reduce((n,r)=>n+r.proporcion,0);}
 /* La parte al 0% no discrimina IVA: va íntegra al neto. El flete sigue al 21%. */
 const zero=weight?Math.round(goods*zeroWeight/weight):0,low=weight?Math.round(goods*lowWeight/weight):0,high=all-low-zero;
 const lowNet=Math.round(low/1.105),highNet=Math.round(high/1.21);
 return {neto:sign*(zero+lowNet+highNet)/100,iva105:sign*(low-lowNet)/100,iva21:sign*(high-highNet)/100,total:sign*all/100,base105:sign*lowNet/100,base21:sign*highNet/100};
}
/** Costs in purchase orders are net. Missing historical line rates use the saved order rate. */
export function purchaseVat(items:any[],legacyRate=21):VatBreakdown{
 let base105=0,base21=0,other=0;
 for(const item of items){const net=money(Number(item.cantidad)*Number(item.costoUnitario));const rate=item.ivaPct==null&&legacyRate===0?0:vatRate(item.ivaPct??legacyRate);if(rate===10.5)base105+=net;else if(rate===21)base21+=net;else other+=net;}
 base105=money(base105);base21=money(base21);const iva105=money(base105*.105),iva21=money(base21*.21),neto=money(base105+base21+other);
 return {base105,base21,neto,iva105,iva21,total:money(neto+iva105+iva21)};
}
export function subtractVat(after:VatBreakdown,before:VatBreakdown):VatBreakdown{return Object.fromEntries(Object.keys(after).map(key=>[key,money(after[key as keyof VatBreakdown]-before[key as keyof VatBreakdown])])) as unknown as VatBreakdown;}

/* R11 · IVA 0% ACTIVADO el 21/12/2026 por decisión del cliente (alícuota 0%; el criterio «exento» del contador queda pendiente y, si llega,
   se marca con ivaTipo). El 0% es una alícuota más de vatRate(): inclusiveVat ya manda esa parte íntegra al neto. */
export const ZERO_RATED_VAT_ENABLED=true;
export type VatKind='gravado'|'cero'|'exento';
/** Línea con IVA 0% o exenta (solo si la bandera está activa; mientras tanto nunca se considera exenta). */
export function isZeroVatItem(item:any):boolean{return ZERO_RATED_VAT_ENABLED&&(item?.ivaTipo==='cero'||item?.ivaTipo==='exento'||(!item?.ivaDistribucion&&item?.ivaPct!=null&&Number(item.ivaPct)===0));}
export interface VatBreakdownWithZero extends VatBreakdown{base0:number}
/** inclusiveVat con la base al 0% discriminada (base0). Las líneas marcadas exentas también van a esa base. */
export function inclusiveVatWithZero(items:any[],total:number,shipping=0):VatBreakdownWithZero{
 const r=inclusiveVat(items.map(i=>isZeroVatItem(i)&&!i.ivaDistribucion?{...i,ivaPct:0}:i),total,shipping);
 return {...r,base0:money(r.neto-r.base105-r.base21)};
}
