// Copia mínima de business_internal.apply_purchase_costs para los servidores simulados (la regla real se prueba en supabase/tests/costo-compras.sql).
// Modifica `tables` y devuelve {tabla: filas} de lo que cambió, para la sincronización incremental.
const r2=n=>Math.round((n+Number.EPSILON)*100)/100,VACIO={previo:undefined};
const fleteUnidad=(oc,items,neto)=>{const un=items.reduce((a,x)=>a+x.cantidad,0),f=oc.pago?.fleteModo==='pct'?r2(neto*(oc.pago.fletePct||0)/100):r2((oc.pago?.flete||0)/un);return r2(f*(1+(oc.pago?.fleteEn==='boleta'?Number(oc.pago.fleteIvaPct)||0:0)/100));};
export function purchaseCosts(tables,operation,changes,before,actor='Servidor simulado'){
 const out={};const touch=(t,row)=>{const s=out[t]??=new Set();s.add(row);};
 if(!['purchase.edit','purchase.receive','provider.record'].includes(operation))return {};
 const T=n=>tables[n]??=[],antes=(t,id)=>(before[t]??[]).find(r=>r.id===id);
 const price=(p,ch,costo=p.costo)=>{const l=T('listas_precios').find(x=>x.id===ch);return Number(l?.overrides?.[p.codigo])||Math.round(costo*(1+(p.margen_pct??l?.margen_pct??0)/100)/10)*10;};
 const set=(p,prov,costo,rel,detalle)=>{
  const viejo=Number(p.costo)||0,precios=['pos','pedidos'].map(ch=>price(p,ch));
  if(costo!==viejo)['pos','pedidos'].forEach((ch,i)=>{const l=T('listas_precios').find(x=>x.id===ch);if(l&&precios[i]>0&&!Number(l.overrides?.[p.codigo])){l.overrides={...l.overrides,[p.codigo]:precios[i]};touch('listas_precios',l);}});
  p.costo=costo;p.metadata={...p.metadata,...(detalle?{costoDetalle:detalle,costoIvaPct:detalle.ivaPct}:{})};if(!detalle)delete p.metadata.costoDetalle;touch('productos',p);
  const r=T('producto_proveedores').find(x=>x.producto_codigo===p.codigo&&x.proveedor_id===prov);if(r&&rel!=null&&r.costo!==rel){r.costo=rel;touch('producto_proveedores',r);}
  if(costo===viejo)return null;
  const cambios=[{tipo:'costo',nombre:'Costo del artículo',costoAnterior:viejo,costoNuevo:costo}];
  ['pos','pedidos'].forEach((ch,i)=>{const n=price(p,ch);if(n!==precios[i])cambios.push({tipo:'precio',listaId:ch,nombre:ch==='pos'?'Mostrador':'Ventas por pedidos',precioAnterior:precios[i],precioNuevo:n});});
  return {codigo:p.codigo,nombre:p.nombre,categoria:p.categoria,cambios};
 };
 const log=(oc,origen,detalles)=>{detalles=detalles.filter(Boolean);if(!detalles.length)return;const row={id:'hp_'+T('historial_precios').length+'_'+oc.id,fecha:oc.fecha,proveedor_id:oc.proveedor_id,usuario:actor,productos:detalles.length,pct:0,categoria:null,orden:T('historial_precios').length,metadata:{hora:'10:00',registradoEn:new Date().toISOString(),origen:origen+' OC-'+oc.numero,detalles}};T('historial_precios').push(row);touch('historial_precios',row);};
 const prod=c=>T('productos').find(p=>p.codigo===c);
 for(const ch of changes.ordenes_compra?.upsert??[]){
  const oc=T('ordenes_compra').find(o=>o.id===ch.id),old=antes('ordenes_compra',ch.id),items=T('orden_compra_items').filter(i=>i.orden_compra_id===oc.id);
  if(!old&&operation==='purchase.edit'&&oc.estado!=='cancelada')log(oc,'Compra',items.filter(i=>i.costo_unitario>0&&prod(i.codigo)).map(i=>{
   const p=prod(i.codigo),iva=Number(oc.pago?.ivaPct??i.metadata?.ivaPct??0),flete=fleteUnidad(oc,items,i.costo_unitario);
   const final=r2(i.costo_unitario*(1+iva/100)+flete),rel=T('producto_proveedores').find(x=>x.producto_codigo===p.codigo&&x.proveedor_id===oc.proveedor_id),prev=p.metadata?.costoDetalle;
   return set(p,oc.proveedor_id,final,final,{ocId:oc.id,oc:oc.numero,proveedorId:oc.proveedor_id,fecha:String(oc.fecha).split('-').reverse().join('/'),costoNeto:i.costo_unitario,ivaPct:iva,costoFlete:flete,costoFinal:final,costoAnterior:Number(p.costo)||0,costoProvAnterior:rel?.costo??null,en:new Date().toISOString(),...(prev?{previo:{...prev,...VACIO}}:{})});}));
  else if(oc.estado==='cancelada'&&old&&old.estado!=='cancelada')log(oc,'Compra cancelada',items.filter(i=>!i.cantidad_recibida).map(i=>{const p=prod(i.codigo),d=p?.metadata?.costoDetalle;return d?.ocId===oc.id&&p.costo===d.costoFinal?set(p,oc.proveedor_id,d.costoAnterior,d.costoProvAnterior,d.previo):null;}));
 }
 for(const m of changes.movimientos_proveedor?.upsert??[]){
  const old=antes('movimientos_proveedor',m.id),iva=m.metadata?.ivaPct;if(!old||m.tipo!=='factura'||iva==null||(iva===old.metadata?.ivaPct&&JSON.stringify(m.metadata?.flete)===JSON.stringify(old.metadata?.flete)))continue;
  const oc=T('ordenes_compra').find(o=>o.id===m.oc_id);if(!oc||oc.estado==='cancelada')continue;
  log(oc,'IVA corregido en',T('productos').filter(p=>p.metadata?.costoDetalle?.ocId===oc.id&&p.costo===p.metadata.costoDetalle.costoFinal).map(p=>{const d=p.metadata.costoDetalle,costoFlete=fleteUnidad(oc,T('orden_compra_items').filter(i=>i.orden_compra_id===oc.id),d.costoNeto),final=r2(d.costoNeto*(1+iva/100)+costoFlete);return set(p,oc.proveedor_id,final,final,{...d,ivaPct:iva,costoFlete,costoFinal:final});}));
 }
 return Object.fromEntries(Object.entries(out).map(([t,s])=>[t,[...s]]));
}
