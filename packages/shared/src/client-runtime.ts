type Dispose=()=>void|Promise<void>;
type RuntimeSlot={queue:Promise<void>;dispose?:Dispose};
const registry=globalThis as typeof globalThis & {__peuserRuntimes?:Map<string,RuntimeSlot>};
/** Serialize async mounts and defer cleanup outside React's commit phase, including HMR. */
export function startClientRuntime(key:string,mount:()=>Promise<Dispose>,onError:(error:unknown)=>void){
 const slots=registry.__peuserRuntimes??=new Map();
 let slot=slots.get(key);if(!slot){slot={queue:Promise.resolve()};slots.set(key,slot);}
 const current=slot;let cancelled=false;let owned:Dispose|undefined;
 current.queue=current.queue.then(async()=>{
  if(cancelled)return;
  await current.dispose?.();current.dispose=undefined;
  if(cancelled)return;
  owned=await mount();
  if(cancelled){await owned();owned=undefined;}else current.dispose=owned;
 }).catch((error:unknown)=>{if(!cancelled)onError(error);});
 return ()=>{cancelled=true;current.queue=current.queue.then(async()=>{if(owned&&current.dispose===owned){await owned();current.dispose=undefined;}owned=undefined;}).catch(onError);};
}
