/** 28/12/2026 · Pago a proveedores por monto: cubre primero lo que vence antes. */
export interface DueRow{facturaId:string;ocId:string|null;comprobante:string;detalle:string;vencimiento:string;pendiente:number}
export interface Application{facturaId:string;ocId:string|null;monto:number}
export interface AllocatedRow extends DueRow{cubre:number;queda:number}
const round=(value:number)=>Math.round((value+Number.EPSILON)*100)/100;
/** DD/MM/AAAA como número comparable; sin fecha («al recibir») va al final. */
const dueKey=(value:string):number=>{const m=/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value||'');return m?Number(m[3])*10000+Number(m[2])*100+Number(m[1]):Infinity;};

/** Ordena por vencimiento. Una compra en cuotas se paga siempre en su orden (entrega y después cada cuota): ninguna fila queda detrás de
 *  otra posterior de la misma compra. */
export function sortByDue(rows:DueRow[]):DueRow[]{
 const next=new Map<string,number>(),keys=new Array<number>(rows.length);
 for(let i=rows.length-1;i>=0;i--){const id=rows[i].facturaId,key=Math.min(dueKey(rows[i].vencimiento),next.get(id)??Infinity);next.set(id,key);keys[i]=key;}
 return rows.map((row,i)=>({row,i,key:keys[i]})).sort((a,b)=>a.key===b.key?a.i-b.i:a.key<b.key?-1:1).map(x=>x.row);
}
/** Reparte el importe. `aplicaciones` junta las cuotas de una misma factura; `sobra` es lo que no entró en ninguna fila. */
export function allocatePayment(rows:DueRow[],amount:number):{rows:AllocatedRow[];aplicaciones:Application[];sobra:number}{
 let left=Math.max(0,round(Number(amount)||0));const byInvoice=new Map<string,Application>();
 const allocated=sortByDue(rows).map(row=>{
  const cubre=round(Math.min(left,Math.max(0,row.pendiente)));left=round(left-cubre);
  if(cubre>0){const a=byInvoice.get(row.facturaId);if(a)a.monto=round(a.monto+cubre);else byInvoice.set(row.facturaId,{facturaId:row.facturaId,ocId:row.ocId,monto:cubre});}
  return {...row,cubre,queda:round(row.pendiente-cubre)};
 });
 return {rows:allocated,aplicaciones:[...byInvoice.values()],sobra:left};
}
