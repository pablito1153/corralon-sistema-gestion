/** Owner's commercial performance report. No cash or commission payouts are created. */
import {ncCanal,ncNumeroVenta,ncReintegro} from './returns';
import {accountLabel} from './account-name';
export const sellerRound=(value:number)=>Math.round((value+Number.EPSILON)*100)/100;
const n=(value:any)=>Number.isFinite(Number(value))?Number(value):0;
const cashless=new Set(['Cuenta corriente','Saldo a favor','Nota de crédito']);
const accepted=(p:any,channel:string)=>channel==='pos'?['pagado','pendiente_pago'].includes(p.estado):['solicitado','recibido','entregado'].includes(p.etapa);
export function sellerDay(value:any):string{
 const text=String(value??''),m=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
 const iso=m?m[3]+'-'+m[2]+'-'+m[1]:text.slice(0,10);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return '';
 const stamp=Date.parse(iso+'T00:00:00Z');return Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===iso?iso:'';
}
const addDay=(day:string,offset:number)=>new Date(Date.parse(day+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);
export interface SellerReportOptions {from:string;to:string;branchIds:string[];sellerId?:string;channel?:string}
export function buildSellerReport(state:any,options:SellerReportOptions):any{
 const from=sellerDay(options.from),to=sellerDay(options.to);
 if(!from||!to||from>to)throw new Error('Revisá el rango: la fecha desde debe ser anterior o igual a la fecha hasta.');
 const days=Math.round((Date.parse(to)-Date.parse(from))/86400000)+1;
 const previous={from:addDay(from,-days),to:addDay(from,-1)};
 const profiles:any[]=state.usuarios??[],roles:any[]=state.roles??[],warnings=new Set<string>();
 const sellers=new Map<string,any>();
 for(const u of profiles){const role=roles.find(r=>r.id===u.rol);sellers.set(u.id,{id:u.id,nombre:u.nombre,email:u.email||u.usuario||'',activo:u.activo!==false,rol:role?.nombre??u.rol,preventista:u.rol==='preventista'||/preventista/i.test(role?.nombre??''),rates:{pos:n(u.comision?.pos),pedidos:n(u.comision?.pedidos)}});}
 const byName=(name:string)=>{const list=profiles.filter(u=>u.nombre===name);return list.length===1?list[0].id:null;};
 const author=(p:any)=>{
  if(p.vendedorId&&sellers.has(p.vendedorId))return p.vendedorId;
  if(p.vendedorId){const key='historico:'+p.vendedorId;if(!sellers.has(key))sellers.set(key,{id:key,nombre:p.vendedor||'Vendedor histórico',activo:false,rol:'Histórico',preventista:p.origen==='terreno',rates:{pos:0,pedidos:0}});warnings.add('Hay vendedores históricos sin perfil disponible; su comisión no tiene porcentaje configurado.');return key;}
  const id=byName(p.vendedor);if(id)return id;
  if(p.vendedor){warnings.add('Hay operaciones antiguas sin identificador de vendedor. Los nombres repetidos o sin perfil se muestran sin atribuir, sin mezclar personas.');}
  return null;
 };
 const quoteBySale=new Map((state.presupuestos??[]).filter((q:any)=>q.pedidoNumero!=null).map((q:any)=>[String(q.pedidoNumero),q]));
 const saleMap=new Map<string,any>();
 const allSales:any[]=[];
 for(const [channel,documents] of [['pos',state.pedidos??[]],['pedidos',state.pedidosVenta??[]]] as [string,any[]][]){
  for(const p of documents){
   const quote:any=channel==='pos'?quoteBySale.get(String(p.numero)):null;
   // The original quote author is trusted only when its stable identifier exists.
   const sellerId=quote?.vendedorId?author(quote):author(p);
   if(p.origen==='terreno'&&sellerId)sellers.get(sellerId).preventista=true;
   const sale={p,channel,sellerId,key:channel+':'+p.numero,ref:(channel==='pos'?'#':'PV-')+p.numero,date:sellerDay(channel==='pedidos'?p.fechaConfirmacion||p.fecha:p.fecha),accepted:accepted(p,channel)};
   allSales.push(sale);saleMap.set(sale.key,sale);
  }
 }
 const nameCounts=new Map<string,number>();for(const s of sellers.values())nameCounts.set(s.nombre,(nameCounts.get(s.nombre)||0)+1);
 for(const s of sellers.values())s.label=s.nombre+((nameCounts.get(s.nombre)||0)>1&&s.email?' · '+accountLabel(s.email):'');
 const eligible=[...sellers.values()].filter(s=>s.preventista);
 const selected=new Set(options.sellerId?[options.sellerId]:eligible.map(s=>s.id));
 const matchesChannel=(channel:string)=>!options.channel||options.channel==='todos'||channel===options.channel;
 const inScope=(sale:any)=>sale.sellerId&&selected.has(sale.sellerId)&&matchesChannel(sale.channel)&&options.branchIds.includes(sale.p.sucursal);
 const inRange=(day:string,a=from,b=to)=>!!day&&day>=a&&day<=b;
 const unknownSales=allSales.filter(s=>!s.sellerId&&matchesChannel(s.channel)&&options.branchIds.includes(s.p.sucursal)&&inRange(s.date)).length;
 if(unknownSales)warnings.add(unknownSales+' operación(es) del período sin vendedor atribuible; no se incluyen en el ranking.');
 const unitCost=(item:any):{value:number;estimated:boolean;missing:boolean}=>{
  if(item.costo!=null&&Number.isFinite(Number(item.costo)))return {value:n(item.costo),estimated:false,missing:false};
  if(item.esCombo){const parts=(item.componentes??[]).map((c:any)=>({c,p:(state.productos??[]).find((p:any)=>p.codigo===c.codigo)}));if(parts.length&&parts.every((x:any)=>x.p&&x.p.costo!=null))return {value:parts.reduce((sum:number,x:any)=>sum+n(x.p.costo)*n(x.c.cantidad),0),estimated:true,missing:false};}
  const product=(state.productos??[]).find((p:any)=>p.codigo===item.codigo);
  return {value:n(product?.costo),estimated:!!product,missing:!product};
 };
 const events:any[]=[];
 const makeEvent=(sale:any,items:any[],date:string,ref:string,sign:number,total:number,type:string)=>{
  const sum=items.reduce((s,i)=>s+n(i.cantidad)*n(i.precio),0),revenue=sale.channel==='pos'||sale.channel==='pedidos'?Math.max(0,n(sale.p.subtotal??sum)-n(sale.p.descuento)):0;
  const factor=sum?revenue/sum:1;
  let missing=false,estimated=false,cost=0;
  const details=items.map((i,index)=>{
   const original=sign<0?(i.idx!=null?sale.p.items?.[i.idx]:sale.p.items?.find((x:any)=>x.codigo===i.codigo&&x.comboId===i.comboId)):i;
   const c=unitCost(original??i);missing||=c.missing;estimated||=c.estimated;const rowCost=c.value*n(i.cantidad);cost+=rowCost;
   const rowRevenue=sign<0?n(i.importe??n(i.cantidad)*n(i.precio)):n(i.cantidad)*n(i.precio)*factor;
   return {codigo:i.codigo||i.comboId||'sin-codigo-'+index,nombre:i.nombre||original?.nombre||i.codigo||'Artículo',unidad:(state.productos??[]).find((p:any)=>p.codigo===i.codigo)?.unidad??(i.esCombo?'Combo':''),cantidad:sign*n(i.cantidad),venta:sellerRound(sign*rowRevenue),costo:c.missing?null:sellerRound(sign*rowCost)};
  });
  events.push({sale,sellerId:sale.sellerId,channel:sale.channel,date,ref,type,clienteId:sale.p.clienteId,sucursal:sale.p.sucursal,venta:sellerRound(sign*(sign<0?total:revenue)),costo:missing?null:sellerRound(sign*cost),ganancia:missing?null:sellerRound(sign*((sign<0?total:revenue)-cost)),estimated,missing,items:details});
 };
 for(const sale of allSales)if(sale.accepted)makeEvent(sale,sale.p.items??[],sale.date,sale.ref,1,0,'Venta');
 for(const nc of state.notasCredito??[]){const sale=saleMap.get(ncCanal(nc)+':'+ncNumeroVenta(nc));if(sale)makeEvent(sale,nc.items??[],sellerDay(nc.fecha),nc.numero||nc.id,-1,n(nc.total),'Devolución');}
 const activeEvents=events.filter(e=>inScope(e.sale)&&inRange(e.date));
 if(activeEvents.some(e=>e.estimated))warnings.add('Hay costos anteriores sin captura: se usa el costo actual disponible como estimación y se conserva esta aclaración.');
 if(activeEvents.some(e=>e.missing))warnings.add('Hay artículos sin costo disponible: su ganancia y la comisión del canal correspondiente quedan sin calcular.');
 const payments:any[]=[];
 const linked=new Map<string,any[]>();
 for(const m of state.movimientosCaja??[]){
  if(!['venta','cobro_pedido'].includes(m.tipo))continue;
  const key=m.pedidoVentaNumero!=null?'pedidos:'+m.pedidoVentaNumero:m.pedidoNumero!=null?'pos:'+m.pedidoNumero:'';
  if(!saleMap.has(key))continue;const list=linked.get(key)??[];list.push(m);linked.set(key,list);
 }
 for(const sale of allSales){
  if(!sale.sellerId||!selected.has(sale.sellerId)||!matchesChannel(sale.channel))continue;
  const recorded=linked.get(sale.key);
  let source=recorded??(sale.p.pagos??[]).map((p:any)=>({...p,medioPago:p.medio,sucursal:sale.p.sucursal,fecha:p.fecha||sale.p.fechaCobro||sale.date,legacy:!p.fecha}));
  if(!source.length&&sale.channel==='pos'&&sale.p.estado==='pagado'&&sale.p.medioPago&&!['Mixto','Sin cobro'].includes(sale.p.medioPago))source=[{medioPago:sale.p.medioPago,monto:sale.p.total,fecha:sale.p.fechaCobro||sale.p.fecha,sucursal:sale.p.sucursal,legacy:true}];
  for(const m of source){
   if(m.acreditacion==='anulada'||m.anulado)continue;
   const date=sellerDay(m.fecha),medio=m.medioPago??m.medio??'';
   if(!inRange(date)||!options.branchIds.includes(m.sucursal??sale.p.sucursal))continue;
   const status=cashless.has(medio)?'No dinerario':m.acreditacion==='rechazada'?'Rechazado':m.acreditacion==='pendiente'?'A acreditar':'Confirmado';
   payments.push({sale,sellerId:sale.sellerId,date,ref:sale.ref,clienteId:sale.p.clienteId,sucursal:m.sucursal??sale.p.sucursal,medio,estado:status,monto:n(m.monto),interes:n(m.recargo),legacy:!!m.legacy});
  }
 }
 if(payments.some(p=>p.legacy))warnings.add('Algunos cobros anteriores no tienen movimiento o fecha individual: se muestran desde el pago del documento con su fecha disponible.');
 const genericCc=(state.movimientosCaja??[]).filter((m:any)=>m.tipo==='cobro_cc'&&options.branchIds.includes(m.sucursal)&&inRange(sellerDay(m.fecha)));
 if(genericCc.length)warnings.add('Los cobros generales de cuenta corriente no tienen imputación por venta; no se asignan a un preventista.');
 const refunds:any[]=[];
 for(const nc of state.notasCredito??[]){const sale=saleMap.get(ncCanal(nc)+':'+ncNumeroVenta(nc));if(!sale||ncReintegro(nc)<=0||!inScope(sale)||!inRange(sellerDay(nc.fecha))||cashless.has(nc.medioReintegro)||!nc.medioReintegro||nc.cambioPedido)continue;refunds.push({sale,sellerId:sale.sellerId,date:sellerDay(nc.fecha),ref:nc.numero,clienteId:sale.p.clienteId,medio:nc.medioReintegro,monto:ncReintegro(nc)});}
 for(const m of state.movimientosManuales??[]){if(m.tipo!=='egreso'||!inRange(sellerDay(m.fecha))||!options.branchIds.includes(m.sucursal))continue;const match=/^Reintegro por cancelación PV-(\d+)$/.exec(m.descripcion??'');if(!match)continue;const sale=saleMap.get('pedidos:'+match[1]);if(sale&&inScope(sale))refunds.push({sale,sellerId:sale.sellerId,date:sellerDay(m.fecha),ref:sale.ref,clienteId:sale.p.clienteId,medio:'Reintegro por cancelación',monto:n(m.monto)});}
 const quotes:any[]=[];
 for(const q of state.presupuestos??[]){const id=author(q);if(!selected.has(id)||!matchesChannel('pos')||!options.branchIds.includes(q.sucursal)||!inRange(sellerDay(q.fecha)))continue;const sale=q.pedidoNumero!=null?saleMap.get('pos:'+q.pedidoNumero):null;quotes.push({sellerId:id,date:sellerDay(q.fecha),ref:q.numero,clienteId:q.clienteId,converted:!!sale?.accepted,estado:q.estado,channel:'pos'});}
 for(const sale of allSales){if(sale.channel!=='pedidos'||!inScope(sale)||!inRange(sellerDay(sale.p.fecha)))continue;if(sale.p.etapa==='presupuesto'||(Array.isArray(sale.p.historial)&&sale.p.historial.some((h:any)=>h.etapa==='presupuesto')))quotes.push({sellerId:sale.sellerId,date:sellerDay(sale.p.fecha),ref:sale.ref,clienteId:sale.p.clienteId,converted:sale.accepted,estado:sale.p.etapa,channel:'pedidos'});}
 const periodSales=allSales.filter(s=>inScope(s)&&inRange(s.date));
 const saldo=(sale:any)=>{const p=sale.p,recorded=(p.pagos?.length?p.pagos:linked.get(sale.key)?.map((m:any)=>({medio:m.medioPago,monto:m.monto}))??[]);let registered=recorded.reduce((s:number,p:any)=>s+n(p.monto),0);if(!recorded.length&&sale.channel==='pos'&&p.estado==='pagado'&&p.medioPago)registered=n(p.total);return Math.max(0,sellerRound(n(p.total)-n(p.creditoNC?.monto)-n(p.saldoDevuelto)-registered+recorded.filter((p:any)=>p.medio==='Nota de crédito').reduce((s:number,p:any)=>s+n(p.monto),0)));};
 const summarize=(id:string)=>{
  const own=activeEvents.filter(e=>e.sellerId===id),sales=periodSales.filter(s=>s.sellerId===id&&s.accepted),canceled=periodSales.filter(s=>s.sellerId===id&&['cancelado','cancelada','rechazado'].includes(s.channel==='pos'?s.p.estado:s.p.etapa)),pending=periodSales.filter(s=>s.sellerId===id&&s.channel==='pos'&&s.p.estado==='esperando_cobro');
  const user=sellers.get(id),pay=payments.filter(p=>p.sellerId===id),q=quotes.filter(q=>q.sellerId===id),channels=['pos','pedidos'].map(channel=>{
   const rows=own.filter(e=>e.channel===channel),missing=rows.some(e=>e.ganancia==null),gain=sellerRound(rows.reduce((s,e)=>s+n(e.ganancia),0)),rate=n(user?.rates[channel]);return {channel,venta:sellerRound(rows.reduce((s,e)=>s+e.venta,0)),ganancia:missing?null:gain,pct:rate,comision:missing?null:Math.round(Math.max(0,gain)*rate/100)};
  });
  const gross=sellerRound(own.filter(e=>e.type==='Venta').reduce((s,e)=>s+e.venta,0)),returns=sellerRound(-own.filter(e=>e.type==='Devolución').reduce((s,e)=>s+e.venta,0)),net=sellerRound(gross-returns);
  const prev=events.filter(e=>e.sellerId===id&&inScope(e.sale)&&inRange(e.date,previous.from,previous.to)).reduce((s,e)=>s+e.venta,0);
  return {...user,operaciones:sales.length,ventas:gross,devoluciones:returns,neto:net,costo:channels.some(c=>c.ganancia==null)?null:sellerRound(own.reduce((s,e)=>s+n(e.costo),0)),ganancia:channels.some(c=>c.ganancia==null)?null:sellerRound(channels.reduce((s,c)=>s+n(c.ganancia),0)),comision:channels.some(c=>c.comision==null)?null:channels.reduce((s,c)=>s+n(c.comision),0),channels,clientes:new Set(sales.map(s=>s.p.clienteId).filter(Boolean)).size,diasActivos:new Set(sales.map(s=>s.date)).size,ticket:sales.length?sellerRound(gross/sales.length):0,promedioDiario:sellerRound(net/days),anterior:sellerRound(prev),variacion:prev>0?sellerRound((net-prev)/prev*100):null,pendiente:sellerRound(sales.reduce((s,p)=>s+saldo(p),0)),esperando:pending.length,montoEsperando:sellerRound(pending.reduce((s,p)=>s+n(p.p.total),0)),cancelados:canceled.length,presupuestos:q.length,convertidos:q.filter(q=>q.converted).length,conversion:q.length?sellerRound(q.filter(q=>q.converted).length/q.length*100):null,cobrado:sellerRound(pay.filter(p=>p.estado==='Confirmado').reduce((s,p)=>s+p.monto,0)),acreditar:sellerRound(pay.filter(p=>p.estado==='A acreditar').reduce((s,p)=>s+p.monto,0)),noDinerario:sellerRound(pay.filter(p=>p.estado==='No dinerario').reduce((s,p)=>s+p.monto,0)),interes:sellerRound(pay.filter(p=>p.estado==='Confirmado').reduce((s,p)=>s+p.interes,0)),reintegros:sellerRound(refunds.filter(r=>r.sellerId===id).reduce((s,r)=>s+r.monto,0))};
 };
 const ranking=[...selected].filter(id=>sellers.has(id)).map(summarize).sort((a,b)=>b.neto-a.neto||a.nombre.localeCompare(b.nombre));
 const totals:any={};for(const field of ['operaciones','ventas','devoluciones','neto','pendiente','esperando','montoEsperando','cancelados','presupuestos','convertidos','cobrado','acreditar','noDinerario','interes','reintegros','anterior'])totals[field]=sellerRound(ranking.reduce((s,r)=>s+n(r[field]),0));
 for(const field of ['ganancia','costo','comision'])totals[field]=ranking.some(r=>r[field]==null)?null:sellerRound(ranking.reduce((s,r)=>s+n(r[field]),0));
 const includedSales=periodSales.filter(s=>s.accepted);totals.clientes=new Set(includedSales.map(s=>s.p.clienteId).filter(Boolean)).size;totals.ticket=totals.operaciones?sellerRound(totals.ventas/totals.operaciones):0;totals.margen=totals.neto>0&&totals.ganancia!=null?sellerRound(totals.ganancia/totals.neto*100):null;totals.conversion=totals.presupuestos?sellerRound(totals.convertidos/totals.presupuestos*100):null;totals.variacion=totals.anterior>0?sellerRound((totals.neto-totals.anterior)/totals.anterior*100):null;totals.promedioDiario=sellerRound(totals.neto/days);totals.cobroNeto=sellerRound(totals.cobrado-totals.reintegros);
 const productMap=new Map<string,any>(),clientMap=new Map<string,any>(),dailyMap=new Map<string,any>();
 for(const e of activeEvents){
  const d=dailyMap.get(e.date)??{fecha:e.date,operaciones:0,venta:0,ganancia:0};d.operaciones+=e.type==='Venta'?1:0;d.venta+=e.venta;d.ganancia=d.ganancia==null||e.ganancia==null?null:d.ganancia+e.ganancia;dailyMap.set(e.date,d);
  const c=clientMap.get(e.clienteId)??{id:e.clienteId,nombre:(state.clientes??[]).find((c:any)=>c.id===e.clienteId)?.nombre??'Sin cliente',operaciones:0,venta:0};c.operaciones+=e.type==='Venta'?1:0;c.venta+=e.venta;clientMap.set(e.clienteId,c);
  for(const i of e.items){const p=productMap.get(i.codigo)??{codigo:i.codigo,nombre:i.nombre,unidad:i.unidad,cantidad:0,venta:0};p.cantidad+=i.cantidad;p.venta+=i.venta;productMap.set(i.codigo,p);}
 }
 const details=activeEvents.map(e=>({...e,nombre:sellers.get(e.sellerId)?.label??'Sin atribuir',cliente:(state.clientes??[]).find((c:any)=>c.id===e.clienteId)?.nombre??'Sin cliente',estado:e.sale.channel==='pos'?e.sale.p.estado:e.sale.p.etapa,total:n(e.sale.p.total),pendiente:e.type==='Venta'?saldo(e.sale):0,comision:e.ganancia==null?null:sellerRound(e.ganancia*n(sellers.get(e.sellerId)?.rates[e.channel])/100)})).sort((a,b)=>b.date.localeCompare(a.date)||a.ref.localeCompare(b.ref));
 return {from,to,days,previous,ranking,totals,sellers:[...sellers.values()].sort((a,b)=>a.nombre.localeCompare(b.nombre)),details,payments,refunds,quotes,products:[...productMap.values()].sort((a,b)=>b.venta-a.venta),clients:[...clientMap.values()].sort((a,b)=>b.venta-a.venta),daily:[...dailyMap.values()].sort((a,b)=>a.fecha.localeCompare(b.fecha)),warnings:[...warnings],pending:periodSales.filter(s=>s.channel==='pos'&&s.p.estado==='esperando_cobro').map(s=>({ref:s.ref,date:s.date,sellerId:s.sellerId,clienteId:s.p.clienteId,total:n(s.p.total)}))};
}
export function sellerCsv(rows:any[][]):string{
 const cell=(value:any)=>{const text=String(value??'');return '"'+(/^[=+@\-\t\r]/.test(text)?"'"+text:text).replace(/"/g,'""')+'"';};
 return '\uFEFF'+rows.map(row=>row.map(cell).join(';')).join('\r\n');
}
