/** Imita correct_transfer (corregir_transferencia.sql) para las pruebas de pantalla. Las reglas reales se prueban en supabase/tests/corregir-transferencia.sql. */
export function correctTransfer(data,profile,{payload:p,request_id}){
 const fail=(code,message)=>{throw Object.assign(new Error(message),{code});},t=data.tables,done=data.transfersFixed??={};
 if(!['dueno','admin_general'].includes(profile.rol_id))fail('42501','Solo el Dueño o el Administrador general pueden anular una transferencia o cambiarle el medio de pago.');
 if(done[request_id])return done[request_id];
 if(p.motivo.trim().length<10)fail('22023','Escribí el motivo (mínimo 10 caracteres).');
 const m=t.movimientos_caja.find(x=>x.id===p.movimientoId),monto=Number(m?.monto),anula=p.resultado==='anulada';
 if(m?.acreditacion!=='pendiente'||p.monto!==monto||p.medioActual!==m.medio_pago)fail('PT409','La transferencia cambió mientras la revisabas. Volvé a abrirla.');
 const antes={medio:m.medio_pago,monto,recargo:0},marca={monto,motivo:p.motivo,usuario:profile.nombre,fecha:'24/12/2026',hora:'12:00'},despues={medio:anula?m.medio_pago:p.medio,monto:anula?0:monto,recargo:0},acred=anula?'anulada':p.medio==='Efectivo'?null:'pendiente';
 const datos=anula||p.medio==='Efectivo'?{}:{ordenante:p.ordenante,aliasId:p.aliasId,alias:p.alias},{ordenante:_o,aliasId:_a,alias:_l,...resto}=m.metadata??{};
 Object.assign(m,{medio_pago:despues.medio,monto:despues.monto,acreditacion:acred,metadata:anula?{...m.metadata,anulada:marca}:{...resto,...datos,correcciones:[{...marca,medio:antes.medio}]}});if(!anula)m.referencia=p.referencia??null;
 for(const tabla of ['venta_pagos','pedido_venta_pagos'])for(const x of t[tabla]??[])if(x.metadata?.movimientoId===m.id){Object.assign(x,{medio:despues.medio,monto:despues.monto});if(tabla!=='venta_pagos')x.acreditacion=acred;if(anula)x.metadata={...x.metadata,anulado:marca};}
 const v=m.tipo==='venta'&&t.ventas.find(x=>x.numero===m.pedido_numero);
 if(v){const vivos=t.venta_pagos.filter(x=>x.venta_numero===v.numero&&!x.metadata?.anulado);if(anula)v.estado='pendiente_pago';v.medio_pago=vivos[0]?.medio??'Sin cobro';v.metadata={...v.metadata,correcciones:[...(v.metadata?.correcciones??[]),{transferencia:p.resultado,motivo:p.motivo,usuario:profile.nombre,fecha:'24/12/2026',hora:'12:00',antes:{total:v.total,pagos:[antes]},agregados:[],despues:{total:v.total,pagos:vivos.map(x=>({medio:x.medio,monto:x.monto}))}}]};}
 if(m.tipo==='cobro_cc'&&anula){const c=m.metadata.clienteId,l=t.cuenta_corriente_movimientos,n=l.filter(x=>x.cliente_id===c).length;l.push({id:JSON.stringify([c,n]),cliente_id:c,orden:n,fecha:m.fecha,tipo:'venta',monto,comprobante:'',observacion:'Se anuló una transferencia cargada por error: vuelve a la deuda del cliente',usuario:profile.nombre,metadata:{}});}
 for(const c of t.cierres_caja??[])if(c.metadata?.detalleCierre?.rows.some(r=>r.sourceId===m.id))c.metadata.eventos=[...(c.metadata.eventos??[]),{tipo:'correccion_venta',transferencia:p.resultado,ref:v?'#'+v.numero:'Cuenta corriente',pedidoNumero:v?.numero,cambios:[{movimientoId:m.id,antes,despues,...(anula?{anulado:true}:{})}],efectivo:despues.medio==='Efectivo'?monto:0,motivo:p.motivo,usuario:profile.nombre,fecha:'24/12/2026',hora:'12:00'}];
 data.revision++;return done[request_id]={revision:data.revision,operation:'transfer.correct'};
}
