export const DELIVERY_STATES=['pendiente','en_preparacion','listo_despacho','en_reparto','entregado'] as const;
const DELIVERY_LABELS:Record<string,string>={pendiente:'Pendiente',en_preparacion:'En preparación',listo_despacho:'Listo para despacho',en_reparto:'En reparto',entregado:'Entregado'};
/** Going back to any earlier stage requires a reason; no-op changes never create history. */
export function isDeliveryReversal(previous:string,next:string):boolean{
 return DELIVERY_STATES.indexOf(next as any)<DELIVERY_STATES.indexOf(previous as any);
}
export function deliveryStateChange(previous:string,next:string,actor:{usuario:string;usuarioId:string;fecha:string;hora:string;registradoEn:string},input:unknown=''):Record<string,any>|null{
 if(!DELIVERY_STATES.includes(previous as any)||!DELIVERY_STATES.includes(next as any))throw new Error('Estado de entrega inválido.');
 if(previous===next)return null;
 const motivo=String(input??'').replace(/​/g,'').trim();
 const reversal=isDeliveryReversal(previous,next);
 if(reversal&&(!motivo||motivo.length>1000))throw new Error('Explicá por qué la entrega vuelve a una etapa anterior (hasta 1.000 caracteres).');
 return {estado:next,estadoAnterior:previous,...actor,...reversal?{motivo,detalle:'Retroceso desde '+DELIVERY_LABELS[previous]+': '+motivo}:{}};
}
