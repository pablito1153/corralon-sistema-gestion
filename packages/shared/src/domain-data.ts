import {DOMAIN_MODELS} from './domain-schema';
import {accountLabel} from './account-name';
import type {EngineState,Json,Snapshot} from './types';
export interface DomainModel{table:string;path:string;kind:string;key:string;columns:Record<string,{column:string;type:string;nullable?:boolean}>;omit:readonly string[];parent?:string;parentPath?:string;childProp?:string;valueProp?:string}
export type DomainTables=Record<string,Array<Record<string,any>>>;
export interface BusinessData{tables:DomainTables;profiles:Array<Record<string,any>>;revision:number;updated_at:string;sequences?:Record<string,number>}
export interface TableChange{upsert:Array<Record<string,Json>>;delete:Json[];expected?:Record<string,number|null>}
export type BusinessChanges=Record<string,TableChange>;
const models=DOMAIN_MODELS as unknown as readonly DomainModel[];
const at=(value:any,path:string):any=>path.split('.').reduce((current,key)=>current?.[key],value);
function put(value:any,path:string,next:any){const keys=path.split('.');const last=keys.pop()!;const parent=keys.reduce((current,key)=>current[key]??=( {}),value);parent[last]=next;}
// Forma canónica (claves ordenadas) para comparar filas. Solo se compara contra otra forma canónica, así que alcanza
// con un orden de claves estable (comparación de texto simple: localeCompare era lo más caro de cada guardado).
const byKey=([a]:[string,any],[b]:[string,any])=>a<b?-1:a>b?1:0;
function canonical(value:any):string{return JSON.stringify(value,(_key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(byKey)):item);}
// Las filas aplanadas no se modifican después de crearse (ver flattenCached): su forma canónica se calcula una vez.
// Así la copia confirmada (persisted) no se vuelve a serializar en cada guardado.
const canonicalCache=new WeakMap<object,string>();
function canonicalRow(row:any):string{if(!row||typeof row!=='object')return canonical(row);let text=canonicalCache.get(row);if(text===undefined){text=canonical(row);canonicalCache.set(row,text);}return text;}
function isoDate(value:any){if(!value)return null;const text=String(value);const match=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);return match?`${match[3]}-${match[2]}-${match[1]}`:text.slice(0,10);}
function displayDate(value:any){if(!value)return '';const match=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));return match?`${match[3]}/${match[2]}/${match[1]}`:String(value);}
function encode(model:DomainModel,document:Record<string,any>,position:number):Record<string,Json>{
 const row:Record<string,Json>={};const known=new Set([...Object.keys(model.columns),...model.omit]);
 row.metadata=Object.fromEntries(Object.entries(document).filter(([key])=>!known.has(key)&&!key.startsWith('_')&&!['clave','password','email_password'].includes(key))) as Json;
 row.orden=position;
 for(const [key,{column,type,nullable}]of Object.entries(model.columns)){
  const value=document[key];
  row[column]=nullable&&(value===undefined||value===null||value==='')?null:type==='date'?isoDate(value):type==='boolean'?!!value:type==='numeric'||type==='integer'||type==='bigint'?Number(value??0):type==='text[]'?(Array.isArray(value)?value:[]):type==='jsonb'?(value??null):(value===undefined||value===null||value===''?null:String(value));
 }
 return row;
}
function decode(model:DomainModel,row:Record<string,any>):Record<string,any>{
 const document={...(row.metadata??{})};
 for(const [key,{column,type,nullable}]of Object.entries(model.columns)){if(key.startsWith('__'))continue;const value=row[column];document[key]=nullable&&(value===null||value===undefined)?null:type==='date'?displayDate(value):type==='numeric'||type==='integer'||type==='bigint'?Number(value??0):value;}
 if(model.table==='productos'){document._precioPos=row.precio_pos??0;document._precioPedidos=row.precio_pedidos??0;document._tramos=row.precios_cantidad??[];}
 return document;
}
export function flattenBusiness(state:Record<string,any>):DomainTables{
 const result:DomainTables={},documents=new Map<string,Record<string,any>[]>();
 for(const model of models){
  let rows:Record<string,any>[]=[];
  if(model.kind==='child'){
   const parent=models.find(candidate=>candidate.table===model.parent)!;
   rows=(documents.get(parent.table)??[]).flatMap(document=>(document[model.childProp!]??[]).map((child:any,index:number)=>({...model.valueProp?{[model.valueProp]:child}:child,__key:JSON.stringify([document[parent.key],index]),__parent:document[parent.key],__position:index})));
  }else if(model.kind==='stock')rows=(state.productos??[]).flatMap((product:any)=>Object.entries(product.stock??{}).map(([sucursal,cantidad])=>({__key:JSON.stringify([product.codigo,sucursal]),productoCodigo:product.codigo,sucursal,cantidad})));
  else if(model.kind==='settings')rows=[{...state.configuracion,id:'empresa',descuentosActivos:!!state.descuentosCantidad?.activo}];
  else if(model.kind==='strings')rows=(at(state,model.path)??[]).map((nombre:string)=>({nombre}));
  else if(model.kind==='accounts')rows=Object.entries(state.cuentasCorrientes??{}).flatMap(([clienteId,account]:[string,any])=>(account.movimientos??[]).map((movement:any,index:number)=>({...movement,__key:JSON.stringify([clienteId,index]),clienteId,__position:index})));
  else if(model.kind==='cash')rows=['pos','pedidos'].flatMap(canal=>Object.entries((canal==='pos'?state.cajaDiaria:state.cajaPedidos)?.sesiones??{}).map(([sucursal,session]:[string,any])=>({...session,__key:JSON.stringify([canal,sucursal]),canal,sucursal})));
  else if(model.kind==='closings')rows=['pos','pedidos'].flatMap(canal=>Object.entries((canal==='pos'?state.cajaDiaria:state.cajaPedidos)?.historialCierres??{}).flatMap(([sucursal,closings]:[string,any])=>closings.map((closing:any,index:number)=>({...closing,canal,sucursal,__position:index}))));
  else rows=at(state,model.path)??[];
  documents.set(model.table,rows);result[model.table]=rows.map((document,index)=>encode(model,document,document.__position??index));
 }
 return result;
}
export function inflateBusiness(data:BusinessData):Snapshot{
 const state:Record<string,any>={cuentasCorrientes:{},cajaDiaria:{sesiones:{},historialCierres:{}},cajaPedidos:{sesiones:{},historialCierres:{}},descuentosCantidad:{activo:false,tramos:[]},transporte:{},sesion:{usuarioId:null},ui:{sucursal:'todas',seccion:'inicio'},migVerMontos:true,migCajaAdmin:true,migRonda3:true};
 const documents=new Map<string,Map<string,Record<string,any>>>();
 for(const model of models){
  const raw=(data.tables[model.table]??[]).slice().sort((a,b)=>(a.orden??0)-(b.orden??0));const decoded=raw.map(row=>decode(model,row));
  documents.set(model.table,new Map(raw.map((row,index)=>[String(row[model.columns[model.key].column]),decoded[index]])));
  if(model.kind==='child'){
   const parent=documents.get(model.parent!)!;for(const document of parent.values())document[model.childProp!]=[];
   raw.forEach((row,index)=>parent.get(String(row[model.columns.__parent.column]))?.[model.childProp!].push(model.valueProp?decoded[index][model.valueProp]:decoded[index]));
  }else if(model.kind==='stock'){
   const products=documents.get('productos')!;for(const product of products.values())product.stock={};
   decoded.forEach(row=>{const product=products.get(row.productoCodigo);if(product)product.stock[row.sucursal]=row.cantidad;});
  }else if(model.kind==='settings'){
   const settings=decoded[0]??{};state.descuentosCantidad.activo=!!settings.descuentosActivos;delete settings.descuentosActivos;delete settings.id;state.configuracion=settings;
  }else if(model.kind==='strings')put(state,model.path,decoded.map(row=>row.nombre));
  else if(model.kind==='accounts')decoded.forEach(row=>{const {clienteId,...movement}=row;const account=state.cuentasCorrientes[clienteId]??={movimientos:[]};account.movimientos.push(movement);});
  else if(model.kind==='cash')decoded.forEach(row=>{const {canal,sucursal,...session}=row;(canal==='pos'?state.cajaDiaria:state.cajaPedidos).sesiones[sucursal]=session;});
  else if(model.kind==='closings')decoded.forEach(row=>{const {canal,sucursal,...closing}=row;const store=canal==='pos'?state.cajaDiaria:state.cajaPedidos;(store.historialCierres[sucursal]??=[]).push(closing);});
  else put(state,model.path,decoded);
 }
 // Child collections are attached after their parent objects have entered the state.
 // Cash sessions use a shallow projection, so attach their movements explicitly.
 for(const row of data.tables.caja_movimientos??[]){const raw=(data.tables.cajas??[]).find(caja=>caja.id===row.caja_id);if(!raw)continue;const store=raw.canal==='pos'?state.cajaDiaria:state.cajaPedidos;const session=store.sesiones[raw.sucursal];if(session)session.movimientos=documents.get('cajas')?.get(String(raw.id))?.movimientos??[];}
 for(const store of [state.cajaDiaria,state.cajaPedidos])for(const session of Object.values(store.sesiones) as any[])session.movimientos??=[];
 state.usuarios=data.profiles.map(profile=>({id:profile.id,nombre:profile.nombre,usuario:accountLabel(profile.email),email:profile.email,rol:profile.rol_id,choferId:profile.chofer_id||null,sucursales:profile.todas_sucursales?'todas':profile.sucursales??[],activo:profile.activo,comision:{pos:Number(profile.comision_pos),pedidos:Number(profile.comision_pedidos)}}));
 for(const client of state.clientes??[])if(client.limiteCredito>0)state.cuentasCorrientes[client.id]??={movimientos:[]};
 const next=(rows:any[],key:string)=>Math.max(0,...(rows??[]).map(row=>Number(row[key])||0))+1;
 state.numeroSeq=next(state.pedidos,'numero');state.pvSeq=next(state.pedidosVenta,'numero');state.numeroOCSeq=next(state.ordenesCompra,'numero');state.intercambioSeq=next(state.intercambios,'numero');state.hojaSeq=next(state.hojasReparto,'numero');state.transporte.ordenSeq=next(state.transporte.fletes,'numero');
 for(const key of ['numeroSeq','pvSeq','numeroOCSeq','intercambioSeq','hojaSeq'])if(Number.isSafeInteger(data.sequences?.[key]))state[key]=data.sequences![key];
 if(Number.isSafeInteger(data.sequences?.ordenTransporte))state.transporte.ordenSeq=data.sequences!.ordenTransporte;
 const rowVersions=Object.fromEntries(models.map(model=>[model.table,Object.fromEntries((data.tables[model.table]??[]).map(row=>[String(row[model.columns[model.key].column]),Number(row.row_revision??1)]))]));
 return {data:state as Record<string,Json>,revision:data.revision,updated_at:data.updated_at,rowVersions};
}
/** flattenBusiness con memoria por objeto: SOLO para copias inmutables por convención (persisted / target de un guardado). */
const flatCache=new WeakMap<object,DomainTables>();
export function flattenCached(state:Record<string,any>):DomainTables{let flat=flatCache.get(state);if(!flat){flat=flattenBusiness(state);flatCache.set(state,flat);}return flat;}
export function diffBusiness(previous:Record<string,any>,next:Record<string,any>):BusinessChanges{return diffTables(flattenBusiness(previous),flattenBusiness(next));}
/** Igual que diffBusiness pero reutilizando el aplanado de copias inmutables. */
export function diffBusinessCached(previous:Record<string,any>,next:Record<string,any>):BusinessChanges{return diffTables(flattenCached(previous),flattenCached(next));}
function diffTables(before:DomainTables,after:DomainTables):BusinessChanges{
 const changes:BusinessChanges={};
 for(const model of models){const key=model.columns[model.key].column;const old=new Map(before[model.table].map(row=>[String(row[key]),row]));const current=new Map(after[model.table].map(row=>[String(row[key]),row]));
  const upsert=after[model.table].filter(row=>canonicalRow(old.get(String(row[key])))!==canonicalRow(row));
  const removed=before[model.table].filter(row=>!current.has(String(row[key]))).map(row=>row[key]) as Json[];
  if(upsert.length||removed.length)changes[model.table]={upsert:upsert as Record<string,Json>[],delete:removed};
 }
 // Reserving or retiring an acopio changes the stock available for another
 // operator even when its physical quantity stays unchanged. Lock that balance
 // through the same row revision used by sales and stock movements.
 if(changes.acopio_materiales){
  const ids=new Set([...changes.acopio_materiales.upsert.map(row=>String(row.id)),...changes.acopio_materiales.delete.map(String)]);
  for(const row of [...before.acopio_materiales,...after.acopio_materiales].filter(row=>ids.has(String(row.id)))){
   const acopio=[...after.acopios,...before.acopios].find(parent=>parent.id===row.acopio_id);if(!acopio)continue;
   const stock=after.stock_sucursal.find(balance=>balance.producto_codigo===row.codigo&&balance.sucursal===acopio.sucursal);if(!stock)continue;
   const change=changes.stock_sucursal??={upsert:[],delete:[]};if(!change.upsert.some(balance=>balance.id===stock.id))change.upsert.push(stock);
  }
 }
 return changes;
}
/** Respuesta incremental del servidor: solo las filas que cambiaron desde una revisión. */
export interface BusinessDelta{revision:number;since?:number;tables:Record<string,{rows:Array<Record<string,any>>;gone:string[]}>;profiles:Array<Record<string,any>>;sequences?:Record<string,number>;updated_at?:string}
/** Aplica un delta sobre las filas crudas del servidor y devuelve el equivalente a una carga completa (solo copia las tablas tocadas). */
export function applyDelta(raw:BusinessData,delta:BusinessDelta):BusinessData{
 const tables:DomainTables={...raw.tables};
 for(const [table,change] of Object.entries(delta.tables??{})){
  const model=models.find(candidate=>candidate.table===table);if(!model)throw new Error('Tabla desconocida en la sincronización: '+table);
  const key=model.columns[model.key].column;
  const replaced=new Set([...change.rows.map(row=>String(row[key])),...change.gone.map(String)]);
  tables[table]=[...(raw.tables[table]??[]).filter(row=>!replaced.has(String(row[key]))),...change.rows];
 }
 return {tables,profiles:delta.profiles??raw.profiles,revision:delta.revision,updated_at:delta.updated_at??raw.updated_at,sequences:delta.sequences??raw.sequences};
}
export function stateForStorage(state:EngineState):Record<string,any>{const {sesion:_session,ui:_ui,usuarios,...data}=structuredClone(state);return {...data,usuarios:usuarios.map(({clave:_clave,password:_password,...profile})=>profile)};}
export function expectRowVersions(changes:BusinessChanges,versions:NonNullable<Snapshot['rowVersions']>):BusinessChanges{
 return Object.fromEntries(Object.entries(changes).map(([table,change])=>{const model=models.find(model=>model.table===table)!;const key=model.columns[model.key].column;const keys=[...change.upsert.map(row=>String(row[key])),...change.delete.map(String)];return [table,{...change,expected:Object.fromEntries(keys.map(id=>[id,versions[table]?.[id]??null]))}];}));
}
export function mergeRowVersions(previous:NonNullable<Snapshot['rowVersions']>,updated:NonNullable<Snapshot['rowVersions']>={}){const next=structuredClone(previous);for(const [table,rows]of Object.entries(updated))next[table]={...next[table],...rows};return next;}

/** Keep edits made while a request was in flight, taking all unchanged fields from SQL. */
export function rebaseBusinessState(base:Record<string,any>,local:Record<string,any>,confirmed:BusinessData):Record<string,any>{
 const before=flattenBusiness(base),after=flattenBusiness(local),tables:DomainTables={};
 const equal=(a:any,b:any)=>canonical(a)===canonical(b);
 const merge=(a:any,b:any,c:any):any=>{
  if(equal(a,b))return structuredClone(c);
  if(a&&b&&c&&typeof a==='object'&&typeof b==='object'&&typeof c==='object'&&!Array.isArray(a)&&!Array.isArray(b)&&!Array.isArray(c)){
   const out={...c};for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
    if(equal(a[k],b[k]))continue;if(!(k in b))delete out[k];else out[k]=merge(a[k],b[k],c[k]);
   }return out;
  }return structuredClone(b);
 };
 for(const model of models){
  const key=model.columns[model.key].column;
  const old=new Map(before[model.table].map(r=>[String(r[key]),r]));
  const edited=new Map(after[model.table].map(r=>[String(r[key]),r]));
  const remote=new Map((confirmed.tables[model.table]??[]).map(r=>[String(r[key]),r]));
  for(const [id,r]of old)if(!edited.has(id))remote.delete(id);
  for(const [id,r]of edited)if(!equal(old.get(id),r))remote.set(id,merge(old.get(id),r,remote.get(id)));
  tables[model.table]=[...remote.values()];
 }
 return inflateBusiness({...confirmed,tables}).data;
}
