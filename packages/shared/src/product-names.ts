/** Nombres de artículos: reconoce el mismo artículo escrito distinto («CEMENTO 50kg» y «Cemento 50 kg»). */
const tokens=(value:unknown):string[]=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().match(/\d+|[a-z]+/g)??[];
type Named={nombre?:string};
/** Artículo con el mismo nombre, sin contar mayúsculas, tildes, espacios ni signos. */
export function sameProductName<T extends Named>(products:T[],name:string):T|undefined{
 const key=tokens(name).join(' ');
 return key?products.find(p=>tokens(p.nombre).join(' ')===key):undefined;
}
/** Artículos que contienen todas las palabras escritas (la última puede estar a medio escribir). Primero el igual y los nombres más cortos. */
export function similarProducts<T extends Named>(products:T[],name:string,limit=4):T[]{
 const words=tokens(name);if(words.join('').length<3)return [];
 const matches=products.map(p=>({p,own:tokens(p.nombre)})).filter(({own})=>words.every((word,i)=>own.some(o=>o===word||i===words.length-1&&o.startsWith(word))));
 return matches.sort((a,b)=>a.own.length-b.own.length||String(a.p.nombre).localeCompare(String(b.p.nombre),'es')).slice(0,limit).map(m=>m.p);
}
