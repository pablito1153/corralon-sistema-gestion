/** Renglones de un pedido por encargo que todavía no son un artículo del inventario: se cotizan y recién con la seña se da de alta el artículo. */
export const SENA_MINIMA_ESPECIAL=50;
const texto=(v:unknown)=>String(v??'').replace(/\s+/g,' ').trim();
const clave=(v:unknown)=>texto(v).toLowerCase();
/** Nombre con el que se presupuesta y después se da de alta: descripción, medida, marca y color. Un dato ya escrito en la descripción no se repite. */
export function nombreEspecial(e:any):string{
 return [e?.medida,e?.marca,e?.color].reduce((nombre:string,dato:unknown)=>texto(dato)&&!(' '+clave(nombre)+' ').includes(' '+clave(dato)+' ')?nombre+' '+texto(dato):nombre,texto(e?.descripcion));
}
export const esEspecial=(item:any):boolean=>!!item?.especial;
/** Todavía no existe como artículo. */
export const sinArticulo=(item:any):boolean=>esEspecial(item)&&!item.codigo;
export const faltaCotizar=(item:any):boolean=>sinArticulo(item)&&!item.especial.cotizado;
export const pedidoACotizar=(pv:any):boolean=>pv?.etapa==='presupuesto'&&(pv.items??[]).some(faltaCotizar);
export const pedidoCotizado=(pv:any):boolean=>pv?.etapa==='presupuesto'&&(pv.items??[]).some(sinArticulo)&&!pedidoACotizar(pv);
export function pctSenaEspecial(configuracion:any):number{
 const v=configuracion?.senaMinimaEspecialPct,n=v==null||v===''?SENA_MINIMA_ESPECIAL:Number(v);
 return Number.isFinite(n)?Math.max(0,Math.min(100,n)):SENA_MINIMA_ESPECIAL;
}
/** Seña mínima: porcentaje de lo que valen, con el descuento del pedido, los artículos que se traen especialmente. */
export function senaMinima(items:any[],descuentoPct:unknown,configuracion:any):number{
 const valor=(items??[]).filter(sinArticulo).reduce((a:number,i:any)=>a+(Number(i.cantidad)||0)*(Number(i.precio)||0),0);
 return Math.round(valor*(1-(Number(descuentoPct)||0)/100)*pctSenaEspecial(configuracion)/100);
}
