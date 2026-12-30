export interface PriceValue {id:string;nombre:string;precio:number|null}
export interface SupplierCost {id:string;nombre:string;costo:number|null}
export interface ProductPrices {codigo:string;nombre:string;categoria:string;costo:number|null;ivaPct?:number;precios:PriceValue[];proveedores:SupplierCost[]}
export interface PriceChange {tipo:'precio'|'costo'|'costoProveedor'|'iva';nombre:string;listaId?:string;proveedorId?:string;ivaAnterior?:number|null;ivaNuevo?:number|null;precioAnterior?:number|null;precioNuevo?:number|null;costoAnterior?:number|null;costoNuevo?:number|null}
export interface ProductPriceChange {codigo:string;nombre:string;categoria:string;cambios:PriceChange[]}
const amount=(value:number|null|undefined)=>value==null?null:Math.round((value+Number.EPSILON)*100)/100;
/** Values use explicit precio/costo keys so the existing server redaction applies recursively. */
export function changedProductPrices(before:ProductPrices[],after:ProductPrices[]):ProductPriceChange[]{
 const previous=new Map(before.map(product=>[product.codigo,product]));
 return after.flatMap(product=>{
  const old=previous.get(product.codigo),cambios:PriceChange[]=[];
  if(old && old.ivaPct!=null && product.ivaPct!=null && old.ivaPct!==product.ivaPct)cambios.push({tipo:'iva',nombre:'IVA del producto',ivaAnterior:old.ivaPct,ivaNuevo:product.ivaPct});
  if(amount(old?.costo)!==amount(product.costo))cambios.push({tipo:'costo',nombre:'Costo del artículo',costoAnterior:amount(old?.costo),costoNuevo:amount(product.costo)});
  const oldPrices=new Map((old?.precios??[]).map(price=>[price.id,price]));
  const newPrices=new Map(product.precios.map(price=>[price.id,price]));
  for(const id of new Set([...oldPrices.keys(),...newPrices.keys()])){
   const was=oldPrices.get(id),next=newPrices.get(id);
   if(amount(was?.precio)!==amount(next?.precio))cambios.push({tipo:'precio',listaId:id,nombre:next?.nombre??was!.nombre,precioAnterior:amount(was?.precio),precioNuevo:amount(next?.precio)});
  }
  const oldSuppliers=new Map((old?.proveedores??[]).map(supplier=>[supplier.id,supplier]));
  const newSuppliers=new Map(product.proveedores.map(supplier=>[supplier.id,supplier]));
  for(const id of new Set([...oldSuppliers.keys(),...newSuppliers.keys()])){
   const was=oldSuppliers.get(id),next=newSuppliers.get(id);
   if(amount(was?.costo)!==amount(next?.costo))cambios.push({tipo:'costoProveedor',proveedorId:id,nombre:'Costo proveedor · '+(next?.nombre??was!.nombre),costoAnterior:amount(was?.costo),costoNuevo:amount(next?.costo)});
  }
  return cambios.length?[{codigo:product.codigo,nombre:product.nombre,categoria:product.categoria,cambios}]:[];
 });
}
export function priceChangeValues(change:PriceChange):[number|null,number|null]{return change.tipo==='iva'?[change.ivaAnterior??null,change.ivaNuevo??null]:change.tipo==='precio'?[change.precioAnterior??null,change.precioNuevo??null]:[change.costoAnterior??null,change.costoNuevo??null];}
export function priceChangePercent(change:PriceChange):number|null{if(change.tipo==='iva')return null;const [old,next]=priceChangeValues(change);return old==null||next==null||old===0?null:Math.round((next-old)/old*10000)/100;}
