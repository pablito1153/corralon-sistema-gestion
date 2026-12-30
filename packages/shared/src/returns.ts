/** 30/12/2026 · Cuentas de lo que falta entregar, lo que se devuelve y lo que trae el chofer.
 * Una entrega guarda por renglón lo que el cliente ya se llevó (`retirado`) y lo que se dio de baja por una devolución (`devuelto`). */
const n=(v:unknown):number=>Number(v)||0;
export const r2=(v:number):number=>Math.round((v+Number.EPSILON)*100)/100;
export type Canal='pos'|'pedidos';

/** Entregado y cancelado son los dos finales de una entrega. */
export const entregaAbierta=(e:any):boolean=>!['entregado','cancelado'].includes(e?.estado);
export const lineaRetirada=(e:any,i:number):number=>n(e.retirado?.[i]);
export const lineaDevuelta=(e:any,i:number):number=>n(e.devuelto?.[i]);
export const lineaPendiente=(e:any,i:number):number=>entregaAbierta(e)?Math.max(0,r2(n(e.productos[i].cantidad)-lineaRetirada(e,i)-lineaDevuelta(e,i))):0;
/** Sigue completa en el depósito: ni salió ni se llevaron nada. */
export const entregaIntacta=(e:any):boolean=>['pendiente','en_preparacion','listo_despacho'].includes(e.estado)&&!(e.retirado??[]).some((q:any)=>n(q)>0);

/** Una nota de crédito es de una venta de mostrador o de un pedido por encargo (los números se pueden repetir entre ambos). */
export const ncCanal=(nc:any):Canal=>nc.pedidoVentaNumero!=null?'pedidos':'pos';
export const ncNumeroVenta=(nc:any):any=>nc.pedidoVentaNumero??nc.pedidoNumero;
export const ncEsDe=(nc:any,canal:Canal,numero:any):boolean=>ncCanal(nc)===canal&&ncNumeroVenta(nc)===numero;
export const ncVenta=(state:any,nc:any):any=>(ncCanal(nc)==='pedidos'?state.pedidosVenta:state.pedidos)?.find((v:any)=>v.numero===ncNumeroVenta(nc));
export const ncRef=(nc:any):string=>ncCanal(nc)==='pedidos'?'PV-'+nc.pedidoVentaNumero:'#'+nc.pedidoNumero;
/** Lo que se le reintegró al cliente: el resto de la nota solo achicó lo que todavía debía de esa venta. */
export const ncReintegro=(nc:any):number=>Math.max(0,r2(n(nc.total)-n(nc.descuentaSaldo)));

/** Pagos que nunca entraron a la caja (o rebotaron) y ya figuran como deuda en la cuenta corriente: si se devuelve el dinero, vuelven ahí. */
export function pagoVuelveACuenta(state:any,pago:any):boolean{
 return pago.medio==='Cuenta corriente'||pago.medio==='Saldo a favor'||pago.acreditacion==='rechazada'
  ||!!pago.chequeId&&(state.cheques??[]).some((c:any)=>c.id===pago.chequeId&&c.estado==='rechazado');
}
/** El corralón no consiguió el producto: es el único caso en que cancelar un pedido devuelve lo pagado. */
export const pedidoDevuelto=(pv:any):boolean=>pv?.etapa==='cancelado'&&pv.cancelacion?.motivo==='no_conseguido';

const clave=(i:any):string=>i.esCombo?'combo:'+(i.comboId||i.nombre):String(i.codigo);
/** Cantidad por artículo (los combos cuentan por sus componentes). */
export function materiales(items:any[],cantidades:number[]):Record<string,number>{
 const out:Record<string,number>={};
 items.forEach((p,i)=>{const q=n(cantidades[i]);if(q<=0)return;
  if(p.esCombo)for(const c of p.componentes??[])out[c.codigo]=r2((out[c.codigo]??0)+n(c.cantidad)*q);else out[p.codigo]=r2((out[p.codigo]??0)+q);});
 return out;
}
/** Por renglón vendido: cuánto se puede devolver, cuánto de eso todavía no se entregó y cuánto está en el camión. */
export function disponibleDevolucion(items:any[],entregas:any[],devuelto:Record<number,number>):{maximo:number;pendiente:number;entregado:number;enCamion:number}[]{
 return items.map((it,idx)=>{
  const k=clave(it);let vendido=0,pendiente=0,enCamion=0;
  items.forEach((x,j)=>{if(clave(x)===k)vendido+=n(x.cantidad)-n(devuelto[j]);});
  for(const e of entregas)e.productos.forEach((p:any,j:number)=>{if(clave(p)===k){if(e.estado==='en_reparto')enCamion+=lineaPendiente(e,j);else pendiente+=lineaPendiente(e,j);}});
  const maximo=Math.max(0,r2(n(it.cantidad)-n(devuelto[idx]))),entregado=Math.max(0,r2(vendido-pendiente-enCamion));
  return {maximo,pendiente:Math.min(maximo,r2(pendiente)),entregado:Math.min(maximo,entregado),enCamion:r2(enCamion)};
 });
}
export interface BajaEntrega {id:string;devuelto:number[];estado:string|null;faltantes?:Record<string,number>}
/** Reparte una devolución: primero baja lo que no se entregó (salvo que se pida lo ya entregado) y calcula qué parte nunca había salido del stock. */
export function planDevolucion(items:any[],entregas:any[],devuelto:Record<number,number>,pedido:{idx:number;cantidad:number;origen?:'pendiente'|'entregado'}[]):{bajas:BajaEntrega[];nuncaSalio:Record<string,number>;error:string|null}{
 const bajas=new Map<string,number[]>(),disponible=disponibleDevolucion(items,entregas,devuelto),libre=new Map<string,number>();
 items.forEach((it,i)=>{const k=clave(it);if(!libre.has(k)){const pend=entregas.reduce((a,e)=>a+e.productos.reduce((b:number,p:any,j:number)=>b+(clave(p)===k?lineaPendiente(e,j):0),0),0),vend=items.reduce((a,x,j)=>a+(clave(x)===k?n(x.cantidad)-n(devuelto[j]):0),0);libre.set(k,Math.max(0,r2(vend-pend)));}});
 let error:string|null=null;
 for(const p of pedido){
  const it=items[p.idx],k=clave(it);let resta=r2(p.cantidad);
  if(resta>disponible[p.idx].maximo)return {bajas:[],nuncaSalio:{},error:'No podés devolver más de '+disponible[p.idx].maximo+' de '+it.nombre};
  const deEntregado=()=>{const x=Math.min(resta,libre.get(k)!);libre.set(k,r2(libre.get(k)!-x));resta=r2(resta-x);};
  if(p.origen==='entregado')deEntregado();
  for(const e of entregas){if(!entregaAbierta(e)||e.estado==='en_reparto')continue;
   e.productos.forEach((x:any,j:number)=>{if(resta<=0||clave(x)!==k)return;
    const fila=bajas.get(e.id)??e.productos.map(()=>0),q=Math.min(resta,r2(lineaPendiente(e,j)-fila[j]));if(q<=0)return;
    fila[j]=r2(fila[j]+q);bajas.set(e.id,fila);resta=r2(resta-q);});}
  if(resta>0)deEntregado();
  if(resta>0)error='Parte de '+it.nombre+' está en el camión: registrá primero en Despacho qué pasó con esa entrega.';
 }
 if(error)return {bajas:[],nuncaSalio:{},error};
 const total:Record<string,number>={},nuncaSalio:Record<string,number>={},salida:BajaEntrega[]=[];
 for(const e of entregas){const fila=bajas.get(e.id);if(!fila)continue;
  for(const [c,q] of Object.entries(materiales(e.productos,fila)))total[c]=r2((total[c]??0)+q);}
 for(const e of entregas){const fila=bajas.get(e.id);if(!fila)continue;
  const nuevo=e.productos.map((_:any,j:number)=>r2(lineaDevuelta(e,j)+fila[j])),despues={...e,devuelto:nuevo},cerrada=e.productos.every((_:any,j:number)=>lineaPendiente(despues,j)<=0);
  const baja:BajaEntrega={id:e.id,devuelto:nuevo,estado:cerrada?((e.retirado??[]).some((q:any)=>n(q)>0)?'entregado':'cancelado'):null};
  if(e.faltantes){const falta:Record<string,number>=baja.faltantes={...e.faltantes};
   for(const [c,q] of Object.entries(e.faltantes)){const x=Math.min(n(q),total[c]??0);if(x>0){falta[c]=r2(n(q)-x);total[c]=r2(total[c]-x);nuncaSalio[c]=r2((nuncaSalio[c]??0)+x);}}}
  salida.push(baja);}
 return {bajas:salida,nuncaSalio,error:null};
}

/** Hoja abierta que todavía lleva esta entrega (sin resultado registrado). */
export function hojaAbiertaDe(hojas:any[],entregaId:string):any{
 return [...(hojas??[])].reverse().find(h=>!h.cierre&&(h.entregaIds??[]).includes(entregaId)&&!(h.resultados??[]).some((r:any)=>r.entregaId===entregaId))??null;
}
/** Lo que el chofer tenía que traer de una entrega: todo si se entregó, nada si volvió, y lo cobrable menos lo que volvió si fue en parte. */
export function cobroEsperado(e:any,resultado:string,cantidades:number[]=[],factor=1):number{
 const total=e.cobrado?0:n(e.aCobrar);if(!total||resultado==='no_entregado')return 0;if(resultado==='entregado')return total;
 const vuelve=e.productos.reduce((a:number,p:any,i:number)=>a+Math.max(0,lineaPendiente(e,i)-n(cantidades[i]))*n(p.precio)*factor,0);
 return Math.max(0,r2(total-Math.round(vuelve)));
}
