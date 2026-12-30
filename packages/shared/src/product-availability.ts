/** Stock on hand is sold over the counter; a zero balance alone never means made-to-order. */
export function productHasFreeStock(state:any,product:any):boolean{
 const active=new Set((state.sucursales||[]).filter((b:any)=>b.activa!==false).map((b:any)=>b.id));
 return Object.entries(product?.stock||{}).some(([branch,quantity])=>{
  if(state.sucursales?.length&&!active.has(branch))return false;
  const reserved=(state.acopios||[]).filter((a:any)=>a.sucursal===branch).reduce((sum:number,a:any)=>{
   return sum+(a.materiales||[]).filter((m:any)=>m.codigo===product.codigo).reduce((n:number,m:any)=>n+Math.max(0,(Number(m.comprado)||0)-(Number(m.retirado)||0)),0);
  },0);
  const available=Number(quantity)-reserved;
  return Number.isFinite(available)&&Math.round(available*100)/100>0;
 });
}
export function productOrderOnly(state:any,product:any):boolean{
 return product?.porEncargo===true&&!productHasFreeStock(state,product);
}
