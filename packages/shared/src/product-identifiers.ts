/** Product identifiers are text: never parse or format them as money/numbers. */
export interface ProductCodeChange {from:string;to:string}
const identifier=/^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/;
export function productIdentifierError(products:any[],code:string,barcode:string,currentCode?:string):string|null{
 if(!identifier.test(code))return 'El código interno debe tener hasta 80 caracteres: letras, números, guiones, puntos, / o _.';
 if(barcode&&!identifier.test(barcode))return 'Revisá el código de barras: usá hasta 80 letras, números, guiones, puntos, / o _.';
 const own=(value:string)=>value.toLowerCase();
 const others=products.filter(p=>p.codigo!==currentCode);
 if(others.some(p=>own(String(p.codigo))===own(code)||p.codigoBarras&&own(String(p.codigoBarras))===own(code)))return 'Ese código interno ya está usado por otro artículo.';
 if(barcode&&others.some(p=>own(String(p.codigo))===own(barcode)||p.codigoBarras&&own(String(p.codigoBarras))===own(barcode)))return 'Ese código de barras ya está usado por otro artículo.';
 return null;
}
/** Código interno que asigna el sistema: cinco dígitos, el siguiente al mayor numérico en uso. */
export function nextProductCode(products:{codigo:string}[]):string{
 const max=products.reduce((m,p)=>{const n=/^[0-9]+$/.test(p.codigo)?Number(p.codigo):0;return n<Number.MAX_SAFE_INTEGER?Math.max(m,n):m;},0);
 return String(max+1).padStart(5,'0');
}
const plain=(value:unknown)=>String(value??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
/** Every word typed must appear somewhere in the name, code, barcode or supplier catalog number, in any order and ignoring accents. */
export function matchesProduct(product:any,query:string):boolean{
 const words=plain(query).split(/\s+/).filter(Boolean);if(!words.length)return true;
 const fields=[product.nombre,product.codigo,product.codigoBarras,product.codigoCatalogo].map(plain);
 return words.every(word=>fields.some(field=>field.includes(word)));
}
/** "10*cemento" loads 10 units of what follows; plain text is a search with quantity 1. Only "*" so sizes like "2x4" still search. */
export function parseQuickQuantity(query:string):{quantity:number;text:string}{
 const match=/^\s*(\d+(?:[.,]\d+)?)\s*\*\s*(.*)$/.exec(query);
 if(!match)return {quantity:1,text:query};
 const quantity=Number(match[1].replace(',','.'));return {quantity:quantity>0?quantity:1,text:match[2]};
}
export function exactProduct(products:any[],query:string):any|undefined{
 const text=query.trim().toLowerCase();if(!text)return undefined;
 return products.find(p=>[p.codigo,p.codigoBarras].some(value=>value&&String(value).toLowerCase()===text));
}
/** Only typed references and price overrides change; free text and amounts stay intact. */
export function renameProductReferences<T>(value:T,change:ProductCodeChange,key=''):T{
 if(Array.isArray(value))return value.map(item=>renameProductReferences(item,change)) as T;
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([name,item])=>[
  key==='overrides'&&name===change.from?change.to:name,
  ['codigo','productoCodigo','producto_codigo'].includes(name)&&item===change.from?change.to:renameProductReferences(item,change,name)
 ])) as T;
 return value;
}
