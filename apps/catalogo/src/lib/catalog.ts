import type {CatalogProduct,CatalogCategory} from '@peuser/shared/types';
export const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export interface ProductFilters{query:string;category:string;availability:'all'|'stock'|'encargo';sort:'featured'|'asc'|'desc'}
export function filterProducts(products:CatalogProduct[],categories:CatalogCategory[],filters:ProductFilters){
 const words=normalize(filters.query).split(/\s+/).filter(Boolean);
 return products.filter(p=>p.visible&&(!filters.category||p.categoria===filters.category)&&(filters.availability==='all'||(p.disponibilidad??'stock')===filters.availability)&&words.every(word=>normalize([p.codigo,p.nombre,p.descripcion,categories.find(c=>c.id===p.categoria)?.nombre??''].join(' ')).includes(word))).sort((a,b)=>filters.sort==='featured'?(Number(b.destacado)-Number(a.destacado)||a.nombre.localeCompare(b.nombre,'es')):filters.sort==='asc'?a.nombre.localeCompare(b.nombre,'es'):b.nombre.localeCompare(a.nombre,'es'));
}
export interface QuoteItem{codigo:string;cantidad:number}
export const QUOTE_KEY='peuser_catalog_quote_v2';
export function parseQuote(raw:string|null):QuoteItem[]{
 try{const data:unknown=JSON.parse(raw??'[]');if(!Array.isArray(data))return [];const result=new Map<string,QuoteItem>();for(const item of data){if(item&&typeof item==='object'&&typeof item.codigo==='string'&&item.codigo.length<=80&&typeof item.cantidad==='number'&&Number.isFinite(item.cantidad)&&item.cantidad>0&&item.cantidad<=100000)result.set(item.codigo,{codigo:item.codigo,cantidad:item.cantidad});}return [...result.values()].slice(0,100);}catch{return [];}
}
export function quoteText(items:QuoteItem[],products:CatalogProduct[]){return items.map(item=>{const p=products.find(p=>p.codigo===item.codigo);return item.cantidad+' × '+(p?.nombre??item.codigo)+(p?' · '+p.unidad:'');}).join('\n');}
export function whatsappUrl(message:string,phone=''){const digits=phone.replace(/\D/g,'');return digits?'https://wa.me/'+(digits.startsWith('54')?digits:'54'+digits)+'?text='+encodeURIComponent(message):'/#contacto';}
