/** Imita correct_sale (corregir_venta.sql) para las pruebas de pantalla. Las reglas reales se prueban en supabase/tests/corregir-venta.sql. */
export function correctSale(data,profile,{payload:p,request_id}){
 const fail=(code,message)=>{throw Object.assign(new Error(message),{code});},t=data.tables,done=data.salesFixed??={};
 if(!['dueno','admin_general'].includes(profile.rol_id))fail('42501','Solo el Dueño o el Administrador general pueden corregir una venta cobrada.');
 if(done[request_id])return done[request_id];
 const s=t.ventas.find(v=>v.numero===p.numero),items=t.venta_items.filter(i=>i.venta_numero===p.numero),pays=()=>t.venta_pagos.filter(x=>x.venta_numero===p.numero),sum=()=>pays().reduce((a,x)=>a+Number(x.monto),0);
 if(s?.estado!=='pagado')fail('22023','Solo se corrige una venta ya cobrada por completo.');
 if(p.motivo.trim().length<10)fail('22023','Escribí el motivo de la corrección (mínimo 10 caracteres).');
 if(p.antes.total!==Number(s.total)||p.antes.cobrado!==sum())fail('PT409','La venta cambió mientras la corregías. Volvé a abrirla.');
 const antes={total:Number(s.total),pagos:pays().map(x=>({medio:x.medio,monto:Number(x.monto)}))},agregados=[],cambios=[],stamp=new Date().toISOString();
 for(const i of p.items){
  let line=i.itemId&&items.find(x=>x.id===i.itemId);const codigo=line?line.codigo:i.codigo,st=t.stock_sucursal.find(x=>x.producto_codigo===codigo&&x.sucursal===s.sucursal);
  if(!(st?.cantidad>=i.cantidad))fail('22023','No alcanza el stock.');st.cantidad-=i.cantidad;
  if(line)line.cantidad+=i.cantidad;else{line={id:JSON.stringify([p.numero,items.length]),venta_numero:p.numero,orden:items.length,codigo,nombre:t.productos.find(x=>x.codigo===codigo).nombre,cantidad:i.cantidad,precio:i.precio,costo:0,es_combo:false,componentes:[],metadata:{despacho:i.despacho,ventaStock:true}};t.venta_items.push(line);items.push(line);}
  line.metadata={...line.metadata,agregados:[...(line.metadata?.agregados??[]),{cantidad:i.cantidad,en:stamp}]};agregados.push({codigo,nombre:line.nombre,cantidad:i.cantidad,precio:line.precio});
 }
 for(const x of p.pagos){
  if(x.id){const pay=t.venta_pagos.find(y=>y.id===x.id),m=t.movimientos_caja.find(y=>y.id===pay.metadata.movimientoId),prev={medio:pay.medio,monto:Number(pay.monto),recargo:0};
   if(m.metadata?.diferencia){const {diferencia:_,...md}=m.metadata;m.metadata=md;}
   Object.assign(pay,{medio:x.medio,monto:x.monto});if(m.medio_pago!==x.medio)m.acreditacion=x.medio==='Efectivo'?null:'pendiente';Object.assign(m,{medio_pago:x.medio,monto:x.monto});cambios.push({movimientoId:m.id,nuevo:false,antes:prev,despues:{medio:x.medio,monto:x.monto,recargo:0}});}
  else{const base=t.movimientos_caja.find(y=>y.pedido_numero===p.numero),m={...structuredClone(base),id:'mc_nuevo_'+t.movimientos_caja.length,medio_pago:x.medio,monto:x.monto,acreditacion:x.medio==='Efectivo'?null:'pendiente',referencia:x.referencia,metadata:{ordenante:x.ordenante,aliasId:x.aliasId,alias:x.alias}};
   t.movimientos_caja.push(m);t.venta_pagos.push({id:JSON.stringify([p.numero,pays().length]),venta_numero:p.numero,orden:pays().length,medio:x.medio,monto:x.monto,metadata:{movimientoId:m.id}});cambios.push({movimientoId:m.id,nuevo:true,hora:m.hora,usuario:m.usuario,despues:{medio:x.medio,monto:x.monto,recargo:0}});}
 }
 if(p.items.length){s.subtotal=Math.round(items.reduce((a,i)=>a+i.cantidad*i.precio,0));s.descuento=Math.round(s.subtotal*(s.descuento_pct||0)/100);s.total=s.subtotal-s.descuento;}
 if(sum()!==s.total)fail('22023','Lo vendido y lo cobrado no coinciden.');
 s.metadata={...s.metadata,correcciones:[...(s.metadata?.correcciones??[]),{id:request_id,motivo:p.motivo,usuario:profile.nombre,fecha:'23/12/2026',hora:'12:00',antes,agregados,despues:{total:s.total,pagos:pays().map(x=>({medio:x.medio,monto:x.monto}))}}]};
 const neto=x=>x?.medio==='Efectivo'?x.monto:0;
 for(const c of t.cierres_caja)if(cambios.some(x=>c.metadata?.detalleCierre?.rows.some(r=>r.sourceId===x.movimientoId)))c.metadata.eventos=[...(c.metadata.eventos??[]),{id:request_id,tipo:'correccion_venta',pedidoNumero:p.numero,cambios,efectivo:cambios.reduce((a,x)=>a+neto(x.despues)-neto(x.antes),0),motivo:p.motivo,usuario:profile.nombre,fecha:'23/12/2026',hora:'12:00',instante:stamp}];
 data.revision++;return done[request_id]={revision:data.revision,operation:'sale.correct',total:s.total};
}
