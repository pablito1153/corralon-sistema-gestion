import {inferBusinessOperation,type BusinessOperation} from './business-operations';
import {renameProductReferences,type ProductCodeChange} from './product-identifiers';
import {getSupabase} from './supabase';
import {diffBusinessCached,flattenCached,rebaseBusinessState,inflateBusiness,stateForStorage,expectRowVersions,mergeRowVersions,applyDelta,type BusinessChanges,type BusinessData,type BusinessDelta} from './domain-data';
import type {EngineState,Snapshot,SyncStatus,Json} from './types';
const STATUS_EVENT='peuser:sync';
const NETWORK_MESSAGE='Sin conexión con el servidor. El cambio quedó pendiente y se reintenta solo cuando vuelva internet.';
let currentStatus:SyncStatus={state:'loading',message:'Cargando datos de la empresa…'};
function status(state:SyncStatus['state'],message:string){currentStatus={state,message};window.dispatchEvent(new CustomEvent(STATUS_EVENT,{detail:currentStatus}));}
export function watchSync(callback:(status:SyncStatus)=>void){callback(currentStatus);const listener=(event:Event)=>callback((event as CustomEvent<SyncStatus>).detail);window.addEventListener(STATUS_EVENT,listener);return()=>window.removeEventListener(STATUS_EVENT,listener);}
export const businessSnapshot=stateForStorage;
interface Batch{target:Record<string,any>;changes:BusinessChanges;requestId:string;codeChange?:ProductCodeChange;operation?:BusinessOperation}

/** The database is authoritative. Only changed rows are sent, in one atomic transaction. */
export class StateRepository{
 private refreshGeneration=0;
 private fetchingNotifications=false;
 private pulling=false;
 /** Filas crudas de la última carga/sincronización: base sobre la que se aplican los deltas. */
 private raw:BusinessData|null=null;
 private syncUnsupported=false;
 private backupTimer:ReturnType<typeof setTimeout>|undefined;
 private lastDiff:{persisted:Record<string,any>;target:Record<string,any>;changes:BusinessChanges}|null=null;
 private revision:number|null=null;
 /** Revisión del negocio con la que trabaja esta pantalla. */
 get currentRevision():number|null{return this.revision;}
 private persisted:Record<string,any>={};
 private rowVersions:NonNullable<Snapshot['rowVersions']>={};
 private pending:Record<string,any>|null=null;
 private failed:Batch|null=null;
 private pendingCodeChange:ProductCodeChange|undefined;
 private pendingOperation:BusinessOperation|undefined;
 /* Contexto adicional de la operación (p. ej. la autorización de un exceso de cuenta corriente). Lo valida el servidor. */
 private pendingContext:Record<string,Json>|undefined;
 private activeCodeChange=false;
 onServerCommit?: (data:BusinessData,base:Record<string,any>)=>void;
 onProductCodeChange?: (change:ProductCodeChange,snapshot:Snapshot)=>void;
 /** Se llama cuando un guardado que había fallado por falta de conexión termina confirmándose. */
 onRecovered?: ()=>void;
 private hadNetworkFailure=false;
 get hasProductCodeChange(){return !!(this.activeCodeChange||this.pendingCodeChange||this.failed?.codeChange); }
 private timer:ReturnType<typeof setTimeout>|undefined;
 private inFlight:Promise<void>|undefined;
 private stopped=false;
 private conflicted=false;
 private retries=0;
 private userId='';
 errorMessage='';
 failureKind:'network'|'conflict'|'validation'|null=null;
 private retry=()=>{if(this.hasUnsavedChanges&&!this.conflicted)void this.flush();};
 private warn=(event:BeforeUnloadEvent)=>{if(this.hasUnsavedChanges){this.writeBackup();event.preventDefault();event.returnValue='';}};
 /** Copia local de lo pendiente: se escribe diferida (no en cada guardado) y siempre antes de cerrar la pestaña. */
 private writeBackup(){clearTimeout(this.backupTimer);const target=this.failed?.target??this.pending;if(!target)return;try{localStorage.setItem('peuser_pending_'+this.userId,JSON.stringify(target));}catch{/* A failed local backup must never block a database write. */}}
 get hasUnsavedChanges(){return !!(this.pending||this.failed||this.inFlight);}
 async load():Promise<Snapshot>{
  const client=getSupabase();if(!client)throw new Error('No está configurada la conexión del sistema.');
  const session=await client.auth.getSession();if(session.error)throw session.error;
  if(!session.data.session)throw new Error('Tu sesión terminó. Volvé a ingresar.');
  this.userId=session.data.session.user.id;status('loading','Cargando datos de la empresa…');
  const result=await client.rpc('load_business_data');if(result.error){status('error',result.error.message);throw result.error;}
  const envelope=result.data as unknown as BusinessData;
  if(!envelope?.tables||!Array.isArray(envelope.profiles)||!Number.isSafeInteger(envelope.revision))throw new Error('La base devolvió una respuesta inválida.');
  const state=inflateBusiness(envelope);this.raw=envelope;this.revision=state.revision;this.persisted=structuredClone(state.data);this.rowVersions=state.rowVersions??{};
  window.addEventListener('online',this.retry);window.addEventListener('peuser:sync-retry',this.retry);window.addEventListener('beforeunload',this.warn);
  status('saved','Datos cargados · conectado');return state;
 }
 schedule(state:EngineState,codeChange?:ProductCodeChange,operation?:BusinessOperation,extraContext?:Record<string,Json>){
  if(this.stopped||this.revision===null||this.conflicted)return;
  this.refreshGeneration++;
  const target=stateForStorage(state);clearTimeout(this.timer);
  const changes=diffBusinessCached(this.persisted,target);
  if(!codeChange&&!this.inFlight&&!this.failed&&!Object.keys(changes).length){this.pending=null;status('saved','Todos los cambios guardados');return;}
  this.lastDiff={persisted:this.persisted,target,changes};
  this.pending=target;this.pendingOperation=operation;if(extraContext)this.pendingContext=extraContext;if(codeChange)this.pendingCodeChange=codeChange;
  clearTimeout(this.backupTimer);this.backupTimer=setTimeout(()=>this.writeBackup(),1500);
  status('saving','Guardando cambios…');this.timer=setTimeout(()=>void this.flush(),150);
 }
 async flush():Promise<void>{
  if(this.inFlight){await this.inFlight;if(this.hasUnsavedChanges&&!this.conflicted&&!this.stopped)await this.flush();return;}
  if(this.stopped||this.conflicted||this.revision===null||(!this.pending&&!this.failed))return;
  this.inFlight=this.savePending();try{await this.inFlight;}finally{this.inFlight=undefined;}
  // Si el servidor rechazó el último envío no se vuelve a intentar solo: reenviarlo en bucle satura la conexión.
  if(this.pending&&!this.failed&&!this.conflicted&&!this.stopped&&this.retries===0)await this.flush();
 }
 private async savePending(){
  const client=getSupabase();if(!client)return;
  let batch=this.failed;
  if(!batch){const target=this.pending!;this.pending=null;const reuse=this.lastDiff&&this.lastDiff.persisted===this.persisted&&this.lastDiff.target===target?this.lastDiff.changes:diffBusinessCached(this.persisted,target);batch={target,changes:expectRowVersions(reuse,this.rowVersions),requestId:crypto.randomUUID(),codeChange:this.pendingCodeChange,operation:this.pendingOperation};this.pendingCodeChange=undefined;this.pendingOperation=undefined;
   batch.operation??=inferBusinessOperation(batch.changes,flattenCached(this.persisted))??undefined;
   if(this.pendingContext){batch.operation={name:batch.operation?.name??'data.edit',context:{...(batch.operation?.context??{}),...this.pendingContext}};this.pendingContext=undefined;}}
  else if(this.pendingContext){batch={...batch,operation:{name:batch.operation?.name??'data.edit',context:{...(batch.operation?.context??{}),...this.pendingContext}}};this.pendingContext=undefined;}
  if(!batch.codeChange&&!Object.keys(batch.changes).length){this.persisted=batch.target;this.failed=null;status('saved','Todos los cambios guardados');
   // Lo que falló por conexión se confirmó en el envío anterior y esta pasada no traía nada: igual hay que avisar.
   if(this.hadNetworkFailure&&!this.pending){this.hadNetworkFailure=false;this.failureKind=null;this.errorMessage='';this.onRecovered?.();}return;}
  this.activeCodeChange=!!batch.codeChange;
  try{
   const args={changes:batch.changes as unknown as Json,expected_revision:this.revision!,request_id:batch.requestId};
   /* Se pide la respuesta incremental (__delta); un servidor anterior la ignora y devuelve el snapshot completo, que se sigue aceptando. */
   const result=batch.codeChange?await client.rpc('commit_product_code_change',{...args,old_code:batch.codeChange.from,new_code:batch.codeChange.to}):await client.rpc('commit_business_operation',{...args,operation:batch.operation?.name??'data.edit',operation_context:{...(batch.operation?.context??{}),__delta:true}});
   if(result.error)throw result.error;
   const reply=result.data as unknown as {revision:number;row_versions?:Snapshot['rowVersions'];snapshot?:BusinessData;delta?:BusinessDelta};if(!Number.isSafeInteger(reply?.revision))throw new Error('No se confirmó el guardado.');
   const confirmed:BusinessData|undefined=reply.snapshot??(reply.delta&&this.raw&&!batch.codeChange?applyDelta(this.raw,reply.delta):undefined);
   if(batch.codeChange){
    if(!confirmed?.tables)throw new Error('No se confirmó el cambio de código.');
    this.raw=confirmed;const snapshot=inflateBusiness(confirmed);this.rowVersions=snapshot.rowVersions??{};this.persisted=structuredClone(snapshot.data);
    if(this.pending)this.pending=renameProductReferences(this.pending,batch.codeChange);
    this.onProductCodeChange?.(batch.codeChange,snapshot);
   }else if(confirmed?.tables){
    this.raw=confirmed;const snapshot=inflateBusiness(confirmed);this.rowVersions=snapshot.rowVersions??{};this.persisted=structuredClone(snapshot.data);
    if(this.pending)this.pending=rebaseBusinessState(batch.target,this.pending,confirmed);
    this.onServerCommit?.(confirmed,batch.target);
   }else{this.rowVersions=mergeRowVersions(this.rowVersions,reply.row_versions);this.persisted=batch.target;}
   this.revision=confirmed?.revision??reply.revision;this.failed=null;this.retries=0;this.errorMessage='';this.failureKind=null;
   if(!this.pending){clearTimeout(this.backupTimer);try{localStorage.removeItem('peuser_pending_'+this.userId);}catch{}status('saved','Todos los cambios guardados');}
   if(this.hadNetworkFailure&&!this.pending){this.hadNetworkFailure=false;this.onRecovered?.();}
  }catch(error){
   this.failed=batch;const message=error instanceof Error?error.message:String((error as {message?:string})?.message??error);this.errorMessage=message;
   const code=(error as {code?:string})?.code;
   if(message.includes('revision_conflict')){this.failureKind='conflict';this.conflicted=true;status('conflict','Otra sesión cambió los datos. Conservamos tu copia pendiente; descargala antes de recargar.');}
   else if(code){this.failureKind='validation';status('error','No se pudo guardar: '+message);}
   else{this.failureKind='network';this.hadNetworkFailure=true;this.errorMessage=NETWORK_MESSAGE;status('error','Sin conexión: cambios pendientes');if(this.failureKind==='network'&&this.retries<3&&!this.stopped)this.timer=setTimeout(this.retry,1000*2**this.retries++);}
  }finally{this.activeCodeChange=false;}
 }
 /** Refresh the notification slice through the existing authenticated API, preserving the baseline for later saves. */
 async refreshNotifications(state:EngineState):Promise<boolean>{
  const client=getSupabase();if(!client||this.stopped||this.revision===null||this.hasUnsavedChanges||this.fetchingNotifications)return false;
  const generation=this.refreshGeneration;this.fetchingNotifications=true;
  try{
   const result=await client.rpc('load_business_data');if(result.error)throw result.error;
   const envelope=result.data as unknown as BusinessData;if(!envelope?.tables||!Array.isArray(envelope.tables.notificaciones))throw new Error('La base devolvió avisos inválidos.');
   const rows=envelope.tables.notificaciones;
   if(this.stopped||this.hasUnsavedChanges||generation!==this.refreshGeneration)return false;
   const unique=[...new Map(rows.map(row=>[row.id,row])).values()],snapshot=inflateBusiness({tables:{notificaciones:unique},profiles:[],revision:this.revision,updated_at:''});
   if(this.raw)this.raw={...this.raw,tables:{...this.raw.tables,notificaciones:unique}};
   state.notificaciones=snapshot.data.notificaciones;this.persisted.notificaciones=structuredClone(state.notificaciones);this.rowVersions.notificaciones=snapshot.rowVersions?.notificaciones??{};this.refreshGeneration++;return true;
  }finally{this.fetchingNotifications=false;}
 }
 /** Sincronización liviana: pregunta qué cambió desde la revisión conocida. Sin cambios cuesta ~100 bytes.
  *  Devuelve null si no corresponde (hay cambios locales, otra consulta en curso, servidor sin soporte), 'unchanged',
  *  'full' (el servidor no puede dar un delta: hay que pedir la carga completa) o el estado nuevo con las tablas tocadas. */
 get canPullChanges(){return !this.syncUnsupported;}
 async pullChanges():Promise<{snapshot:Snapshot;tables:string[]}|'unchanged'|'full'|null>{
  if(this.stopped||this.revision===null||this.hasUnsavedChanges||this.pulling||this.syncUnsupported||!this.raw)return null;
  const client=getSupabase();if(!client)return null;
  const generation=this.refreshGeneration;this.pulling=true;
  try{
   const result=await client.rpc('sync_changes',{since:this.revision});
   if(result.error){if(/sync_changes|PGRST202|42883|404/.test(String(result.error.message)+String((result.error as {code?:string}).code)))this.syncUnsupported=true;return null;}
   const reply=result.data as unknown as (BusinessDelta&{unchanged?:boolean;full?:boolean})|null;
   if(this.stopped||this.hasUnsavedChanges||generation!==this.refreshGeneration||!reply)return null;
   if(reply.unchanged)return 'unchanged';
   if(reply.full||!reply.tables||!Number.isSafeInteger(reply.revision))return 'full';
   const merged=applyDelta(this.raw!,reply),snapshot=inflateBusiness(merged);
   this.raw=merged;this.persisted=structuredClone(snapshot.data);this.rowVersions=snapshot.rowVersions??{};this.revision=snapshot.revision;this.refreshGeneration++;
   return {snapshot,tables:Object.keys(reply.tables)};
  }finally{this.pulling=false;}
 }
 /** An actionable remote notice must open a fresh business document, without discarding local work. */
 async refreshBusiness():Promise<Snapshot|null>{
  if(this.stopped||this.revision===null||this.hasUnsavedChanges)return null;
  const generation=this.refreshGeneration,client=getSupabase();if(!client)return null;
  const result=await client.rpc('load_business_data');if(result.error)throw result.error;
  if(this.stopped||this.hasUnsavedChanges||generation!==this.refreshGeneration)return null;
  const data=result.data as unknown as BusinessData;if(!data?.tables||!Array.isArray(data.profiles)||!Number.isSafeInteger(data.revision))throw new Error('La base devolvió una respuesta inválida.');
  const snapshot=inflateBusiness(data);this.raw=data;this.persisted=structuredClone(snapshot.data);this.rowVersions=snapshot.rowVersions??{};this.revision=snapshot.revision;this.refreshGeneration++;return snapshot;
 }
 async discardFailedAndReload(){this.failed=null;this.pending=null;this.pendingCodeChange=undefined;this.pendingOperation=undefined;this.pendingContext=undefined;this.conflicted=false;this.retries=0;this.errorMessage='';this.failureKind=null;clearTimeout(this.timer);return this.load();}
 dispose(){this.stopped=true;clearTimeout(this.timer);clearTimeout(this.backupTimer);window.removeEventListener('online',this.retry);window.removeEventListener('peuser:sync-retry',this.retry);window.removeEventListener('beforeunload',this.warn);}
}
