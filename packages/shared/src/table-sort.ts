/* 21/12/2026 · Ordenar cualquier tabla tocando el encabezado de una columna (pedido del cliente: «en todas las listas»).
   Un solo mecanismo para toda la aplicación: cada <th> con texto de una tabla con <thead> y <tbody> se puede tocar
   (o elegir con Enter/Espacio). El primer toque ordena de menor a mayor, el segundo al revés y el tercero vuelve al
   orden original. Entiende fechas dd/mm/aaaa (con hora), montos ($ 1.234,56 · +$ 405 · -$ 20) y números; el resto
   se ordena alfabéticamente. Las celdas vacías («—», «-», «Sin …») quedan siempre al final.
   El orden elegido se recuerda por tabla (según sus encabezados) y se vuelve a aplicar cuando la pantalla se redibuja.
   Ordena las filas que están en pantalla. Una tabla con class="no-sort" queda afuera, igual que las que tienen filas
   agrupadas (celdas con colspan). */
type Dir='asc'|'desc';
const saved=new Map<string,{col:number;dir:Dir}>();
const EMPTY=/^(—|-|–|sin .*|ninguno|ninguna)?$/i;
const norm=(t:string)=>t.replace(/\s+/g,' ').trim();
const headerText=(th:any)=>norm(th.textContent||'');
function tableKey(table:any):string{
 const section=table.ownerDocument?.getElementById?.('content')?.dataset?.seccion||'';
 return section+'|'+[...table.tHead.rows[0].cells].map(headerText).join('|');
}
/** Valor comparable de una celda: número (fecha, monto o número) o texto. */
export function sortValue(text:string):{n?:number;s?:string;empty?:boolean}{
 const t=norm(text);
 if(EMPTY.test(t))return {empty:true};
 const date=t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\D+(\d{1,2}):(\d{2}))?/);
 if(date)return {n:Date.UTC(+date[3],+date[2]-1,+date[1],+(date[4]||0),+(date[5]||0))};
 const num=t.match(/^([+\-−]?)\s*\$?\s*([+\-−]?)\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?\s*(%|u\.?|kg|km)?$/i);
 if(num){const negative=[num[1],num[2]].some(x=>x==='-'||x==='−');const value=Number(num[3].replace(/\./g,'')+'.'+(num[4]||'0'));return {n:negative?-value:value};}
 return {s:t.toLocaleLowerCase('es-AR')};
}
function compare(a:string,b:string,dir:Dir):number{
 const x=sortValue(a),y=sortValue(b);
 if(x.empty||y.empty)return x.empty&&y.empty?0:x.empty?1:-1;
 const sign=dir==='asc'?1:-1;
 if(x.n!==undefined&&y.n!==undefined)return sign*(x.n-y.n);
 if(x.n!==undefined)return -1*sign;if(y.n!==undefined)return sign;
 return sign*x.s!.localeCompare(y.s!,'es-AR',{numeric:true});
}
function sortable(table:any):boolean{
 if(!table?.tHead?.rows?.length||!table.tBodies?.length||table.classList.contains('no-sort'))return false;
 const width=table.tHead.rows[0].cells.length;
 return [...table.tBodies[0].rows].every((r:any)=>r.cells.length===width||r.cells.length===1);
}
function apply(table:any,col:number,dir:Dir|null):void{
 const body=table.tBodies[0];
 const rows=[...body.rows] as any[];
 rows.forEach((r,i)=>{if(r.dataset.ordenOriginal===undefined)r.dataset.ordenOriginal=String(i);});
 const data=rows.filter(r=>r.cells.length>1),rest=rows.filter(r=>r.cells.length<=1);
 data.sort((a,b)=>dir?compare(a.cells[col]?.textContent||'',b.cells[col]?.textContent||'',dir):Number(a.dataset.ordenOriginal)-Number(b.dataset.ordenOriginal));
 for(const r of [...data,...rest])body.appendChild(r);
 [...table.tHead.rows[0].cells].forEach((th:any,i:number)=>th.setAttribute('aria-sort',i===col&&dir?(dir==='asc'?'ascending':'descending'):'none'));
}
/** Prepara los encabezados de las tablas dentro de root y reaplica el orden guardado. Es idempotente. */
export function markSortableTables(root:any):void{
 if(!root?.querySelectorAll)return;
 const tables:any[]=root.matches?.('table')?[root]:[...root.querySelectorAll('table')];
 if(!tables.length&&root.closest)  {const t=root.closest('table');if(t)tables.push(t);}
 for(const table of tables){
  if(!sortable(table))continue;
  [...table.tHead.rows[0].cells].forEach((th:any)=>{
   if(th.classList.contains('th-sort')||!headerText(th))return;
   th.classList.add('th-sort');th.tabIndex=0;th.setAttribute('aria-sort','none');th.title=th.title||'Tocá para ordenar';
  });
  const state=saved.get(tableKey(table));
  if(state&&table.dataset.ordenAplicado!==state.col+state.dir){table.dataset.ordenAplicado=state.col+state.dir;apply(table,state.col,state.dir);}
 }
}
export function installTableSort(doc:Document):void{
 if((doc as any).__ordenInstalado)return;(doc as any).__ordenInstalado=true;
 const toggle=(th:any)=>{
  const table=th.closest('table');if(!table||!sortable(table))return;
  const col=th.cellIndex,key=tableKey(table),cur=saved.get(key);
  const dir:Dir|null=!cur||cur.col!==col?'asc':cur.dir==='asc'?'desc':null;
  if(dir)saved.set(key,{col,dir});else saved.delete(key);
  table.dataset.ordenAplicado=dir?col+dir:'';
  apply(table,col,dir);
 };
 doc.addEventListener('click',e=>{const th=(e.target as any)?.closest?.('th.th-sort');if(th&&!(e.target as any).closest('button,a,input,select,label'))toggle(th);});
 doc.addEventListener('keydown',e=>{const th=(e.target as any)?.closest?.('th.th-sort');if(th&&((e as KeyboardEvent).key==='Enter'||(e as KeyboardEvent).key===' ')){e.preventDefault();toggle(th);}});
}
