import {ncCanal,ncReintegro,ncVenta} from './returns';
/** Cashbook summaries: openings are funds, never sales; non-cash applications never enter the drawer. */
export const cashRound=(value:number)=>Math.round((value+Number.EPSILON)*100)/100;
const n=(value:any)=>Number.isFinite(Number(value))?Number(value):0;
/* TOBA: lo cobra y lo factura TOBA en su POSNET; no entra a la caja ni a los bancos de Peuser (se informa como no dinerario). */
const nonMoney=new Set(['Cuenta corriente','Saldo a favor','Nota de crédito','TOBA']);
export function cashDay(value:any):string{const text=String(value??''),m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);const iso=m?m[3]+'-'+m[2]+'-'+m[1]:/^\d{4}-\d{2}-\d{2}/.test(text)?text.slice(0,10):'';const stamp=Date.parse(iso+'T00:00:00Z');return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===iso?iso:'';}
const channel=(m:any)=>m.pedidoVentaNumero!=null||m.canal==='pedidos'||m.caja==='pedidos'?'pedidos':'pos';
/** sale (opcional): la venta del movimiento. Si es de consumidor final con nombre cargado, se muestra «Nombre (consumidor final)». */
const person=(state:any,id:any,sale?:any)=>{const cf=sale&&sale.clienteId===id?String(sale.entrega?.nombreCF??'').trim():'';return cf?cf+' (consumidor final)':state.clientes?.find((c:any)=>c.id===id)?.nombre||'';};
function row(values:any):any{
 const medio=values.medio||'Efectivo',base=cashRound(n(values.base)),interes=cashRound(n(values.interes));
 const estado=nonMoney.has(medio)?'No dinerario':values.estado||(['Transferencia','Billetera virtual / QR','E-cheq'].includes(medio)?'Sin dato de acreditación':'Confirmado');
 return {...values,medio,base,interes,estado,monto:cashRound(base+interes),fecha:cashDay(values.fecha),hora:values.hora||'',usuario:values.usuario||'',ref:values.ref||'',cliente:values.cliente||'',descripcion:values.descripcion||'',categoria:values.categoria||'',turno:values.turno||'Sin turno vinculado'};
}
/** Cobros cuya acreditación se registró con el criterio anterior (un movimiento «Acreditación» en el turno en que se
    verificó): siguen contando ese día, para no duplicarlos. */
function legacyAccredited(state:any):Set<string>{
 const ids=new Set<string>();
 for(const store of [state.cajaDiaria,state.cajaPedidos]){
  const records=[...Object.values(store?.sesiones??{}),...Object.values(store?.historialCierres??{}).flat()] as any[];
  for(const record of records)for(const m of record?.movimientos??[])if(m.acreditacionEvento&&m.movimientoId)ids.add(m.movimientoId);
 }
 return ids;
}
function canonicalRows(state:any):any[]{
 const rows:any[]=[],legacy=legacyAccredited(state);
 for(const m of state.movimientosCaja??[]){
  if(!['venta','cobro_pedido','cobro_cc'].includes(m.tipo))continue;
  const tipoCaja=channel(m),p=(tipoCaja==='pedidos'?state.pedidosVenta:state.pedidos)?.find((p:any)=>p.numero===(tipoCaja==='pedidos'?m.pedidoVentaNumero:m.pedidoNumero));
  /* 18/12/2026 · Una transferencia que se acredita (o se rechaza) después impacta en la caja y el día en que se cobró. */
  const original=cashDay(m.fecha),verified=cashDay(m.fechaVerificacion),later=m.acreditacion==='acreditada'&&verified&&verified!==original&&legacy.has(m.id);
  const plan=m.toba??state.configuracion?.tarjetas?.find((p:any)=>p.id===m.planId);
  const estado=m.acreditacion==='pendiente'?'A acreditar':m.acreditacion==='rechazada'?'Rechazado':m.acreditacion==='anulada'?'Anulado':m.acreditacion==='acreditada'?'Confirmado':undefined;
  const ref=tipoCaja==='pedidos'?'PV-'+m.pedidoVentaNumero:m.tipo==='cobro_cc'?'Cuenta corriente':m.pedidoNumero!=null?'#'+m.pedidoNumero:'Acopio';
  const common={source:'cobro',sourceId:m.id,caja:tipoCaja,sucursal:m.sucursal,fecha:original,hora:m.hora,horaRegistro:m.hora,medio:m.medioPago,base:m.monto,interes:m.recargo,usuario:m.usuario,ref,cliente:person(state,m.clienteId||p?.clienteId,p),ordenante:m.ordenante||'',alias:m.alias||'',descripcion:m.detalle||(m.tipo==='cobro_cc'?'Cobro de cuenta corriente':tipoCaja==='pedidos'?'Cobro de pedido':'Cobro de venta'),categoria:m.tipo==='cobro_cc'?'Cuenta corriente':'Cobros de ventas',direccion:'ingreso',referencia:m.referencia||m.cupon||'',plan:plan?.tarjeta||'',cuotas:plan?.cuotas||'',cupon:m.cupon||'',...(m.correcciones?.length?{corregido:true}:{}),...(m.anulada?{anulado:n(m.anulada.monto)}:{})};
  const despues=!later&&!!verified&&verified!==original&&['acreditada','rechazada'].includes(m.acreditacion);
  rows.push(row({...common,id:'cobro:'+m.id,estado:later?'Acreditado otro día':estado,hora:!later&&!despues&&m.acreditacion==='acreditada'?m.horaVerificacion||m.hora:m.hora,...(despues?{resueltoDespues:verified}:{})}));
  if(later)rows.push(row({...common,id:'acreditacion:'+m.id,fecha:verified,hora:m.horaVerificacion||'',estado:'Confirmado',descripcion:'Acreditación de '+ref+' registrado el '+m.fecha,acreditacionEvento:true}));
 }
 for(const m of state.movimientosManuales??[]){
  if(m.caja&&!['pos','pedidos'].includes(m.caja))continue;
  const match=/^Reintegro por cancelación PV-(\d+)$/.exec(m.descripcion??'');
  const p=match?state.pedidosVenta?.find((p:any)=>String(p.numero)===match[1]):null;
  const payments=m.pagosReintegro??(p?.pagos?.length&&Math.abs(p.pagos.reduce((s:number,g:any)=>s+n(g.monto),0)-n(m.monto))<0.01?p.pagos:null);
  const parts=match&&Array.isArray(payments)&&payments.length?payments:[{monto:m.monto,medio:m.medioPago||'Efectivo'}];
  parts.forEach((part:any,index:number)=>rows.push(row({id:'manual:'+m.id+':'+index,source:'manual',sourceId:m.id,parte:index,caja:channel(m),sucursal:m.sucursal,fecha:m.fecha,hora:m.hora,medio:part.medio||m.medioPago||'Efectivo',base:part.monto,usuario:m.usuario,ref:m.comprobante||(match?'PV-'+match[1]:''),cliente:person(state,p?.clienteId),descripcion:m.descripcion,origen:m.origenDetalle||'',categoria:m.categoria||(/Reintegro/.test(m.descripcion??'')?'Reintegros':m.tipo==='egreso'?'Gastos / retiros':'Ingresos manuales'),direccion:m.tipo==='egreso'?'egreso':'ingreso',estado:'Confirmado'})));
 }
 for(const nc of state.notasCredito??[]){
  if(nc.cambioPedido||!nc.medioReintegro||ncReintegro(nc)<=0)continue;
  rows.push(row({id:'devolucion:'+nc.id,source:'devolucion',sourceId:nc.id,caja:ncCanal(nc),sucursal:nc.sucursal,fecha:nc.fecha,hora:nc.hora||'',medio:nc.medioReintegro,base:ncReintegro(nc),usuario:nc.usuario,ref:nc.numero,cliente:person(state,nc.clienteId,ncVenta(state,nc)),descripcion:'Devolución '+nc.numero,categoria:'Devoluciones',direccion:'egreso',estado:'Confirmado'}));
 }
 return rows;
}
function sessionsOf(state:any):any[]{
 const sessions:any[]=[];
 for(const [caja,store]of [['pos',state.cajaDiaria],['pedidos',state.cajaPedidos]] as any){
  for(const [sid,list]of Object.entries(store?.historialCierres??{}))for(const c of list as any[])sessions.push({caja,sucursal:sid,record:c,id:c.id,closed:true});
  for(const [sid,s]of Object.entries(store?.sesiones??{}))if((s as any).abierta)sessions.push({caja,sucursal:sid,record:s,id:(s as any).sesionId||caja+':'+sid+':'+(s as any).fechaApertura+':'+(s as any).horaApertura,closed:false});
 }
 return sessions.sort((a,b)=>(cashDay(a.record.fechaApertura||a.record.fecha)+(a.record.horaApertura||'')).localeCompare(cashDay(b.record.fechaApertura||b.record.fecha)+(b.record.horaApertura||'')));
}
function matchSource(m:any,ctx:any,canonical:any[],used:Set<string>):any{
 const source=m.movimientoId?'cobro':m.manualId?'manual':m.notaCreditoId?'devolucion':null,id=m.movimientoId||m.manualId||m.notaCreditoId;
 const list=canonical.filter(c=>!used.has(c.id)&&c.caja===ctx.caja&&c.sucursal===ctx.sucursal);
 if(id){const found=list.find(c=>c.source===source&&c.sourceId===id&&(m.parte==null||c.parte===m.parte)&&!!c.acreditacionEvento===!!m.acreditacionEvento);if(found)return found;return list.find(c=>c.source===source&&c.sourceId===id&&(m.parte==null||c.parte===m.parte));}
 const date=cashDay(m.fecha||ctx.record.fechaApertura||ctx.record.fecha),direction=m.tipo==='egreso'?'egreso':'ingreso';
 const candidates=list.filter(c=>c.fecha===date&&c.direccion===direction&&c.medio===(m.medioPago||'Efectivo')&&Math.abs(c.base-n(m.monto))<0.01&&(!c.horaRegistro&&!c.hora||m.hora===(c.horaRegistro||c.hora)));
 return candidates.find(c=>c.source==='manual'&&(c.descripcion===m.descripcion||(/^Reintegro por cancelación PV-/.test(c.descripcion)&&String(m.descripcion).startsWith(c.descripcion))))??candidates.find(c=>c.source==='devolucion'&&String(m.descripcion).includes(c.ref))??candidates.find(c=>c.source==='cobro'&&(c.ref==='Cuenta corriente'?String(m.descripcion).startsWith('Cobro cuenta corriente'):String(m.descripcion).includes(c.ref)))??(candidates.length===1?candidates[0]:undefined);
}
function sessionRows(ctx:any,canonical:any[]):any[]{
 const used=new Set<string>(),snapshot=ctx.closed&&ctx.record.detalleCierre?.version===1?ctx.record.detalleCierre.rows:null;
 if(snapshot)return structuredClone(snapshot);
 return (ctx.record.movimientos??[]).map((m:any,index:number)=>{
  const common={caja:ctx.caja,sucursal:ctx.sucursal,turno:ctx.record.turno||'—',sesionId:ctx.id};
  if(m.tipo==='apertura')return row({...common,id:ctx.id+':apertura',source:'apertura',sourceId:ctx.id,fecha:m.fecha||ctx.record.fechaApertura||ctx.record.fecha,hora:m.hora,medio:'Efectivo',base:m.monto,usuario:m.usuario||ctx.record.usuario,descripcion:m.descripcion||'Fondo inicial',categoria:'Fondo inicial',direccion:'apertura',estado:'Fondo'});
  const linked=matchSource(m,ctx,canonical,used);if(linked)used.add(linked.id);
  if(linked)return row({...linked,...common,hora:m.hora||linked.hora,fecha:m.fecha||linked.fecha,descripcion:m.descripcion||linked.descripcion,usuario:m.usuario||linked.usuario});
  return row({...common,id:m.id||ctx.id+':'+index,source:'turno',sourceId:m.id,legacy:!m.fecha,fecha:m.fecha||ctx.record.fechaApertura||ctx.record.fecha,hora:m.hora,medio:m.medioPago,base:m.monto,interes:m.recargo,usuario:m.usuario||ctx.record.usuario,ref:m.comprobante||'',cliente:m.cliente||'',descripcion:m.descripcion,categoria:m.categoria||(m.tipo==='egreso'?'Gastos / retiros':'Cobros / ingresos'),direccion:m.tipo==='egreso'?'egreso':'ingreso',estado:m.acreditacion==='pendiente'?'A acreditar':m.acreditacion==='rechazada'?'Rechazado':m.acreditacion==='acreditada'?'Confirmado':undefined});
 });
}
export function summarizeCash(rows:any[],methods:string[]=[]):any{
 const map=new Map<string,any>();
 for(const medio of [...new Set(['Efectivo',...methods])])map.set(medio,{medio,noDinerario:nonMoney.has(medio),ingresos:0,interes:0,egresos:0,pendiente:0,rechazado:0,aplicaciones:0,apertura:0,operaciones:0});
 for(const r of rows){if(!map.has(r.medio))map.set(r.medio,{medio:r.medio,noDinerario:nonMoney.has(r.medio),ingresos:0,interes:0,egresos:0,pendiente:0,rechazado:0,aplicaciones:0,apertura:0,operaciones:0});const m=map.get(r.medio);m.operaciones++;
  if(r.direccion==='apertura'){m.apertura+=r.base;continue;}
  if(nonMoney.has(r.medio)){m.aplicaciones+=(r.direccion==='egreso'?-1:1)*r.base;continue;}
  if(r.estado==='A acreditar'||r.estado==='Sin dato de acreditación'){m.pendiente+=r.monto;continue;}
  if(r.estado==='Rechazado'){m.rechazado+=r.monto;continue;}
  if(r.estado!=='Confirmado')continue;
  if(r.direccion==='egreso')m.egresos+=r.monto;else{m.ingresos+=r.base;m.interes+=r.interes;}
 }
 const medios=[...map.values()].map(m=>Object.fromEntries(Object.entries(m).map(([k,v])=>[k,typeof v==='number'?cashRound(v):v]))).map((m:any)=>({...m,totalIngresos:cashRound(m.ingresos+m.interes),neto:cashRound(m.ingresos+m.interes-m.egresos)}));
 const sum=(key:string)=>cashRound(medios.reduce((s:any,m:any)=>s+n(m[key]),0)),cash=medios.find((m:any)=>m.medio==='Efectivo');
 return {medios,ingresos:sum('ingresos'),interes:sum('interes'),cobrado:sum('totalIngresos'),egresos:sum('egresos'),neto:sum('neto'),pendiente:sum('pendiente'),rechazado:sum('rechazado'),aplicaciones:sum('aplicaciones'),efectivo:{fondo:n(cash?.apertura),ingresos:n(cash?.ingresos),egresos:n(cash?.egresos),esperado:cashRound(n(cash?.apertura)+n(cash?.neto))}};
}
/** Ventas corregidas después de cerrar el turno (agregaron un artículo o acomodaron el cobro). El corte guardado no se toca:
    las correcciones están en `eventos` del cierre y acá se aplican una por una sobre una copia. */
export const cierreEfectivoCorregido=(record:any):number=>cashRound((record?.eventos??[]).filter((e:any)=>e.tipo==='correccion_venta').reduce((a:number,e:any)=>a+n(e.efectivo),0));
export function withSaleCorrections(state:any,report:any,record:any):any{
 const events=(record?.eventos??[]).filter((e:any)=>e.tipo==='correccion_venta');if(!events.length)return report;
 const rows=[...(report.rows??[])],porAcreditar=(medio:string)=>['Transferencia','Billetera virtual / QR','E-cheq'].includes(medio);
 for(const e of events)for(const c of e.cambios??[]){
  const i=rows.findIndex((r:any)=>r.source==='cobro'&&r.sourceId===c.movimientoId),d=c.despues,valores={medio:d.medio,base:d.monto,interes:d.recargo,corregido:true,...(c.anulado?{anulado:n(c.antes?.monto)}:{})};
  if(i>=0)rows[i]=row({...rows[i],...valores,...(e.transferencia==='cambio'?{ordenante:'',alias:'',referencia:(state.movimientosCaja??[]).find((x:any)=>x.id===c.movimientoId)?.referencia||''}:{}),estado:c.anulado?'Anulado':rows[i].medio===d.medio?rows[i].estado:porAcreditar(d.medio)?'A acreditar':'Confirmado'});
  else{const m=(state.movimientosCaja??[]).find((x:any)=>x.id===c.movimientoId);
   rows.push(row({id:'cobro:'+c.movimientoId,source:'cobro',sourceId:c.movimientoId,caja:report.caja,sucursal:report.sucursal,turno:report.turno,sesionId:record.id,fecha:m?.fecha||report.fecha,hora:c.hora,usuario:c.usuario,ref:'#'+e.pedidoNumero,descripcion:'Cobro de venta',categoria:'Cobros de ventas',direccion:'ingreso',referencia:m?.referencia||'',...valores,estado:porAcreditar(d.medio)?'A acreditar':'Confirmado'}));}
 }
 return {...report,rows,totals:summarizeCash(rows,(report.totals?.medios??[]).map((x:any)=>x.medio)),corteOriginal:report.totals,correcciones:events.length};
}
/** Corte de un turno ya rendido con las transferencias que estaban «A acreditar» y se resolvieron después: la acreditada
    pasa a confirmada y la que no impactó, a rechazada, en esa misma caja. El corte original (detalleCierre) no se toca;
    queda en `corteOriginal`. El efectivo esperado no cambia: las transferencias no son efectivo. */
export function withLaterOutcomes(state:any,report:any):any{
 const legacy=legacyAccredited(state);let changed=0;
 const rows=(report.rows??[]).map((r:any)=>{
  if(r.source!=='cobro'||r.estado!=='A acreditar'||r.acreditacionEvento)return r;
  const m=(state.movimientosCaja??[]).find((x:any)=>x.id===r.sourceId);
  if(!m||legacy.has(m.id))return r;
  if(m.acreditacion==='acreditada'){changed++;const base=m.diferencia&&Number.isFinite(Number(m.diferencia.recibido))?cashRound(n(m.diferencia.recibido)-n(r.interes)):r.base;
   return {...r,estado:'Confirmado',base,monto:cashRound(base+n(r.interes)),resueltoDespues:cashDay(m.fechaVerificacion)||true};}
  if(m.acreditacion==='rechazada'){changed++;return {...r,estado:'Rechazado',resueltoDespues:cashDay(m.fechaVerificacion)||true};}
  return r;
 });
 if(!changed)return report;
 const totals=summarizeCash(rows,(report.totals?.medios??[]).map((x:any)=>x.medio));
 return {...report,rows,totals:{...totals,efectivo:report.totals?.efectivo??totals.efectivo},corteOriginal:report.corteOriginal??report.totals,resueltasDespues:changed};
}
/** El corte que guarda el servidor al cerrar no trae el cliente ni quién transfirió: se completan desde el cobro (o la
    devolución) original, también en los cierres anteriores. Solo agrega nombres; ningún importe ni estado cambia. */
function withPeople(state:any,report:any):any{
 return {...report,rows:(report.rows??[]).map((r:any)=>{
  if(r.source==='devolucion'){
   const nc=r.cliente?null:(state.notasCredito??[]).find((x:any)=>x.id===r.sourceId);
   return nc?{...r,cliente:person(state,nc.clienteId,ncVenta(state,nc))}:r;
  }
  if(r.source!=='cobro')return r;
  const m=(state.movimientosCaja??[]).find((x:any)=>x.id===r.sourceId);if(!m)return r;
  const p=channel(m)==='pedidos'?state.pedidosVenta?.find((x:any)=>x.numero===m.pedidoVentaNumero):state.pedidos?.find((x:any)=>x.numero===m.pedidoNumero);
  return {...r,cliente:r.cliente||person(state,m.clienteId||p?.clienteId,p),ordenante:r.ordenante||m.ordenante||'',alias:r.alias||m.alias||''};
 })};
}
const closedReport=(state:any,record:any)=>withPeople(state,withLaterOutcomes(state,withSaleCorrections(state,structuredClone(record.detalleCierre),record)));
function cashSession(state:any,sucursal:string,caja:string,record:any,closed:boolean,canonical:any[]):any{
 if(closed&&record.detalleCierre?.version===1)return closedReport(state,record);
 const ctx={sucursal,caja,record,closed,id:record.id||record.sesionId||caja+':'+sucursal+':'+record.fechaApertura+':'+record.horaApertura},rows=sessionRows(ctx,canonical);
 // Legacy sessions without their opening movement still have an explicit opening balance.
 if(!rows.some(r=>r.direccion==='apertura'))rows.unshift(row({id:ctx.id+':apertura',source:'apertura',sourceId:ctx.id,caja,sucursal,turno:record.turno||'—',sesionId:ctx.id,fecha:record.fechaApertura||record.fecha,hora:record.horaApertura,medio:'Efectivo',base:record.montoInicial,direccion:'apertura',estado:'Fondo',descripcion:'Fondo inicial'}));
 const warnings:string[]=[];if(rows.some(r=>r.legacy))warnings.push('Hay movimientos anteriores sin fecha individual; se usa la fecha de apertura del turno.');if(rows.some(r=>r.estado==='Sin dato de acreditación'))warnings.push('Hay transferencias anteriores sin dato de acreditación; se muestran por verificar y no se suman a confirmados.');
 return {version:1,scope:'turno',sucursal,caja,fecha:cashDay(record.fechaApertura||record.fecha),turno:record.turno||'—',usuario:record.usuario||'',rows,totals:summarizeCash(rows,state.configuracion?.mediosPago),warnings};
}
export function buildCashSession(state:any,sucursal:string,caja:string,record:any,closed=false):any{
 if(closed&&record.detalleCierre?.version===1)return closedReport(state,record);
 return cashSession(state,sucursal,caja,record,closed,canonicalRows(state));
}
export function buildCashDay(state:any,fecha:string,sucursal:string,caja='todas'):any{
 const date=cashDay(fecha);if(!date)throw new Error('Ingresá una fecha válida.');
 const canonical=canonicalRows(state),contexts=sessionsOf(state).filter(s=>s.sucursal===sucursal&&(caja==='todas'||s.caja===caja));
 const assignments=new Map<string,any>(),extras:any[]=[],turns:any[]=[];
 for(const ctx of contexts){const report=cashSession(state,ctx.sucursal,ctx.caja,ctx.record,ctx.closed,canonical);
  const used=new Set<string>();for(const r of report.rows){if(r.direccion==='apertura')continue;const raw={...r,movimientoId:r.source==='cobro'?r.sourceId:null,manualId:r.source==='manual'?r.sourceId:null,notaCreditoId:r.source==='devolucion'?r.sourceId:null,tipo:r.direccion,medioPago:r.medio,monto:r.base,fecha:r.fecha};const found=matchSource(raw,ctx,canonical,used);if(found){used.add(found.id);assignments.set(found.id,{turno:ctx.record.turno||'—',sesionId:ctx.id});}else if(r.fecha===date)extras.push(r);}
  if(cashDay(ctx.record.fechaApertura||ctx.record.fecha)===date)turns.push({id:ctx.id,caja:ctx.caja,turno:ctx.record.turno||'—',usuario:ctx.record.usuario,closed:ctx.closed,horaApertura:ctx.record.horaApertura||'',horaCierre:ctx.record.horaCierre||'',fondo:report.totals.efectivo.fondo,ingresos:report.totals.efectivo.ingresos,egresos:report.totals.efectivo.egresos,esperado:ctx.closed?cashRound(n(ctx.record.esperado)+cierreEfectivoCorregido(ctx.record)):report.totals.efectivo.esperado,contado:ctx.closed?n(ctx.record.contado):null,diferencia:ctx.closed?cashRound(n(ctx.record.diferencia)-cierreEfectivoCorregido(ctx.record)):null,fondoSiguiente:ctx.closed?n(ctx.record.fondoSiguiente):null,sobre:ctx.closed?cashRound(n(ctx.record.contado)-n(ctx.record.fondoSiguiente)):null});
 }
 const rows=canonical.filter(r=>r.fecha===date&&r.sucursal===sucursal&&(caja==='todas'||r.caja===caja)).map(r=>({...r,...assignments.get(r.id)})).concat(extras).sort((a,b)=>a.hora.localeCompare(b.hora)||a.id.localeCompare(b.id));
 const warnings:string[]=[];if(extras.some(r=>r.legacy))warnings.push('Algunos movimientos anteriores no tienen fecha o referencia individual; se muestran con la fecha del turno y los datos disponibles.');if(rows.some(r=>r.medio==='Efectivo'&&r.direccion==='egreso'&&!r.sesionId))warnings.push('Hay egresos en efectivo sin turno vinculado: se incluyen en el día, pero no se agregan a un arqueo cerrado. Revisá su origen.');
 return {version:1,scope:'dia',sucursal,caja,fecha:date,rows,totals:summarizeCash(rows,state.configuracion?.mediosPago),turns,warnings};
}
export function cashCsv(rows:any[][]):string{return '\uFEFF'+rows.map(r=>r.map(value=>{const s=String(value??'');return '"'+(/^[=+@\-\t\r]/.test(s)?"'"+s:s).replace(/"/g,'""')+'"';}).join(';')).join('\r\n');}
