// 30/12/2026 · Cierre de la hoja de reparto, devoluciones de lo que no se entregó y cancelación de pedidos por encargo.
import test from 'node:test';import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';
const R=createTsLoader()(root+'/packages/shared/src/returns.ts');
const pad=n=>String(n).padStart(2,'0'),d=new Date(),hoy=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const CLI='cliente';
function base(data){const t=data.tables;t.hojas_reparto??=[];t.hoja_reparto_entregas??=[];
 t.sucursales=[{id:'qa',nombre:'Central',activa:true},{id:'otra',nombre:'Otra',activa:true}];
 t.zonas_entrega=[{id:'z1',nombre:'Centro',rural:false,flete_fijo:0,km_default:0}];
 t.clientes=['cliente','c2','c3'].map((id,i)=>({id,nombre:'Cliente '+(i+1),direccion:'Calle 1',localidad:'Villa',telefono:'385',zona_id:'z1',limite_credito:100000}));
 t.categorias=[{id:'Materiales',nombre:'Materiales'}];
 t.productos=[{codigo:'P',nombre:'Cemento',categoria:'Materiales',unidad:'Bolsa',costo:50,estado:'activo',por_encargo:false,metadata:{ivaPct:21}},{codigo:'E',nombre:'Puerta',categoria:'Materiales',unidad:'Unidad',costo:50,estado:'activo',por_encargo:true,metadata:{ivaPct:21}}];
 t.stock_sucursal=[['P','qa'],['E','qa'],['P','otra'],['E','otra']].map(([c,s])=>({id:JSON.stringify([c,s]),producto_codigo:c,sucursal:s,cantidad:20}));
 t.proveedores=[{id:'prov',nombre:'Proveedor',modalidades:['Cuenta corriente']}];
 t.cajas=['pos','pedidos'].map(c=>({id:JSON.stringify([c,'qa']),canal:c,sucursal:'qa',abierta:true,monto_inicial:5000,usuario:'Caja',turno:'mañana',fecha_apertura:hoy,hora_apertura:'08:00',metadata:{sesionId:'s-'+c}}));}
const items=(tabla,doc,campo,lineas)=>lineas.map(([c,n],i)=>({id:JSON.stringify([doc,i]),[campo]:doc,orden:i,codigo:c,nombre:c==='P'?'Cemento':'Puerta',cantidad:n,precio:100,costo:50}));
const reparto=(id,extra,lineas,estado='pendiente',meta={})=>[{id,pedido_numero:null,pedido_venta_numero:null,cliente_id:CLI,sucursal:'qa',zona_id:'z1',direccion:'Calle 1',localidad:'Villa',telefono:'385',fecha_prevista:hoy,estado,historial:[{estado,fecha:'01/12/2026',usuario:'QA'}],metadata:{tipo:'reparto',despacho:'galpon',...meta},...extra},items('entrega_items',id,'entrega_id',lineas)];
/** Venta de mostrador ya despachada: sin pagos queda pendiente de pago contra reembolso. */
function venta(data,n,{pagado=0,medio='Efectivo',cant=5,estado='pendiente',meta={},cliente=CLI}={}){const t=data.tables,total=cant*100;
 t.ventas.push({numero:n,cliente_id:cliente,vendedor:'Propietario de prueba',sucursal:'qa',subtotal:total,descuento:0,descuento_pct:0,total,estado:pagado>=total?'pagado':'pendiente_pago',medio_pago:pagado?medio:null,condicion:'contado',modalidad:'reparto',fecha:hoy,hora:'10:00',fecha_cobro:pagado?hoy:null,entrega:{tipo:'envio',direccion:'Calle 1',zonaId:'z1',costoEnvio:0,contrarrembolso:pagado<total},metadata:{fechaDespacho:hoy.split('-').reverse().join('/')}});
 t.venta_items.push(...items('venta_items',n,'venta_numero',[['P',cant]]));
 if(pagado)t.venta_pagos.push({id:JSON.stringify([n,0]),venta_numero:n,orden:0,medio,monto:pagado,recargo:0,metadata:{}});
 const debe=total-pagado,[e,l]=reparto('v'+n,{pedido_numero:n,cliente_id:cliente},[['P',cant]],estado,{aCobrar:debe,cobrado:debe<=0,...meta});t.entregas.push(e);t.entrega_items.push(...l);}
/** Pedido por encargo de 10 puertas: 3 apartadas del stock y 7 que llegaron en la orden de compra. */
function pedido(data,{etapa='recibido',medio='Efectivo',estado='pendiente',meta={},pago={},recibida=7}={}){const t=data.tables;
 t.pedidos_venta.push({numero:7,cliente_id:CLI,vendedor:'Propietario de prueba',sucursal:'qa',sucursal_entrega:'otra',etapa,subtotal:1000,descuento:0,total:1000,flete_monto:0,fecha:hoy,entrega:{tipo:'envio',direccion:'Calle 1',zonaId:'z1'},historial:[{etapa,fecha:'01/12/2026'}],encargo:{ocIds:['oc']},metadata:{entregaId:'pv7'}});
 t.pedido_venta_items.push(...items('pedido_venta_items',7,'pedido_numero',[['E',10]]));
 t.pedido_venta_pagos.push({id:'[7,0]',pedido_numero:7,orden:0,fecha:hoy,hora:'10:00',monto:1000,medio,tipo:'total',usuario:'QA',metadata:{},...pago});
 t.ordenes_compra.push({id:'oc',numero:5,proveedor_id:'prov',sucursal:'otra',estado:recibida>=7?'recibida':'enviada',pedido_numero:7,fecha:hoy,usuario:'QA',metadata:{pedidoCanal:'pedidos'}});
 t.orden_compra_items.push({id:'["oc",0]',orden_compra_id:'oc',orden:0,codigo:'E',nombre:'Puerta',cantidad:7,cantidad_recibida:recibida,costo_unitario:50});
 t.movimientos_stock.push({id:'rem',codigo:'E',sucursal:'otra',tipo:'egreso',cantidad:3,usuario:'QA',observacion:'Pedido PV-7 (stock remanente por encargo)',fecha:hoy,hora:'10:00'});
 const [e,l]=reparto('pv7',{pedido_venta_numero:7,sucursal:'otra'},[['E',10]],estado,{aCobrar:0,cobrado:true,...meta});t.entregas.push(e);t.entrega_items.push(...l);}
const con=(...pasos)=>data=>{base(data);pasos.forEach(p=>p(data));};
const stock=(h,c,s='qa')=>h.data.tables.stock_sucursal.find(x=>x.producto_codigo===c&&x.sucursal===s).cantidad;
const ent=(h,id)=>h.data.tables.entregas.find(e=>e.id===id);
const poner=async(h,sel,v)=>{const e=h.$(sel);e.value=String(v);await e.oninput?.({target:e});};
const elegir=async(h,sel,v)=>{const e=h.$(sel);e.value=v;await e.onchange?.({target:e});};
const boton=texto=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===texto);assert.ok(b,texto);return b;};
const vista=async(h,tab)=>{await h.close();await h.nav('entregas');await h.click('[data-rtab="'+tab+'"]');};
const verPedido=async h=>{await h.close();await h.nav('pedidos');await h.change('#pv-filtro','todos');await h.click('.pv-abrir');};
const cobrar=async(h,n)=>{await h.close();await h.nav('caja');await h.change('#caja-filtro','todos');await h.click('.caja-ver[data-numero="'+n+'"]');};
const devolverVenta=async(h,n)=>{await h.close();await h.nav('comprobantes');const f=[...document.querySelectorAll('tr')].find(x=>x.textContent.includes('#'+n)||x.textContent.includes(pad(n)));await h.click([...f.querySelectorAll('button')].find(b=>/Devolución/.test(b.textContent)));};
const armarHoja=async(h,ids)=>{await vista(h,'zonas');for(const c of document.querySelectorAll('.rep-sel')){c.checked=ids.includes(c.dataset.id);}await h.click('.rep-hoja');return h.data.tables.hojas_reparto.at(-1);};

test('cálculo: qué se puede devolver, de dónde sale y qué baja de los faltantes',()=>{
 const it=[{codigo:'P',cantidad:10}],e={id:'a',estado:'listo_despacho',productos:[{codigo:'P',cantidad:10}],retirado:[4],faltantes:{P:2}};
 assert.deepEqual(R.disponibleDevolucion(it,[e],{})[0],{maximo:10,pendiente:6,entregado:4,enCamion:0});
 const p=R.planDevolucion(it,[e],{},[{idx:0,cantidad:6,origen:'pendiente'}]);assert.ok(!p.error);assert.equal(p.bajas[0].estado,'entregado');assert.equal(p.nuncaSalio.P,2);
 assert.deepEqual(R.planDevolucion(it,[e],{},[{idx:0,cantidad:4,origen:'entregado'}]).bajas,[]);
 assert.ok(R.planDevolucion(it,[{...e,estado:'en_reparto'}],{},[{idx:0,cantidad:10}]).error);
 assert.equal(R.lineaPendiente({...e,estado:'cancelado'},0),0);
});

test('pedido por encargo cancelado: la mercadería asignada vuelve al stock y la entrega se cancela',()=>withSystem(async h=>{
 await verPedido(h);await h.click('#pv-cancelar');
 assert.equal(h.data.tables.pedidos_venta[0].etapa,'cancelado');assert.equal(stock(h,'E','otra'),30);assert.equal(stock(h,'E','qa'),20);assert.equal(ent(h,'pv7').estado,'cancelado');
 assert.equal(h.data.tables.caja_movimientos.length,0,'lo pagado no se devuelve');assert.equal(h.data.tables.movimientos_manuales.length,0);assert.equal(h.data.tables.pedido_venta_pagos.length,1);assert.match(JSON.stringify(h.data.tables.pedidos_venta[0].historial),/no se devuelve/);
 assert.deepEqual(Object.keys(h.commits.at(-1).changes).filter(k=>/caja|manual|cheque|cuenta/.test(k)),[]);
 await vista(h,'tablero');assert.equal(document.querySelector('.kanban-card[data-id="pv7"]'),null);
},con(pedido)));
test('cancelar no toca la cuenta corriente: lo que quedó ahí el cliente lo sigue debiendo',()=>withSystem(async h=>{
 await verPedido(h);await h.click('#pv-cancelar');assert.equal(h.data.tables.pedidos_venta[0].etapa,'cancelado');assert.equal(h.data.tables.caja_movimientos.length,0);
 const cc=h.data.tables.cuenta_corriente_movimientos;assert.equal(cc.reduce((a,m)=>a+(m.tipo==='pago'?-1:1)*Number(m.monto),0),1000);
},con(d=>{pedido(d,{medio:'Cuenta corriente'});d.tables.cuenta_corriente_movimientos=[{id:'["cliente",0]',cliente_id:CLI,orden:0,fecha:hoy,tipo:'venta',monto:1000,comprobante:'PV-7',usuario:'QA'}];})));
test('un pedido ya pagado no lo cancela quien no maneja devoluciones',()=>withSystem(async h=>{
 await verPedido(h);await h.click('#pv-cancelar');assert.equal(h.commits.length,0);assert.equal(h.data.tables.pedidos_venta[0].etapa,'recibido');
},con(d=>{pedido(d);d.profiles[0].rol_id='vendedor_pos';})));
test('lo retenido figura en el detalle y en los reportes, sin comisión para el vendedor',()=>withSystem(async h=>{
 await verPedido(h);await h.click('#pv-cancelar');await verPedido(h);assert.match(h.$('.modal').textContent,/Retenido: no se devuelve\$\s?1\.000/);await h.close();
 await h.nav('reportes');await h.click('[data-rtab2="mensual"]');assert.match(h.$('#content').textContent,/Venta del mes\$\s?1\.000/);
 await h.click('[data-rtab2="pedidos"]');assert.match(h.$('#content').textContent,/1\.000 retenidos de pedidos cancelados/);
 await h.click('[data-rtab2="comisiones"]');assert.match(h.$('#content').textContent,/No hay ventas en el período/);
},con(d=>pedido(d))));
const noConseguido=async(h,detalle='El proveedor ya no lo fabrica')=>{await verPedido(h);await h.click('#pv-cancelar');const r=h.$('input[name="pvc-motivo"][value="no_conseguido"]');document.querySelectorAll('input[name="pvc-motivo"]').forEach(x=>{x.checked=x===r;});await r.onchange({target:r});if(detalle)await poner(h,'#pvc-detalle',detalle);};
const pedidoSin=(o={})=>d=>pedido(d,{etapa:'solicitado',recibida:0,...o});
test('si el corralón no consigue el producto se devuelve todo lo pagado, con motivo escrito',()=>withSystem(async h=>{
 await noConseguido(h,'');assert.match(h.$('#pvc-resumen').textContent,/Se le devuelven \$\s?1\.000/);await h.click('#pvc-ok');assert.equal(h.commits.length,0,'sin decir qué pasó no sigue');
 await poner(h,'#pvc-detalle','El proveedor ya no lo fabrica');await h.click('#pvc-ok');
 const pv=h.data.tables.pedidos_venta[0];assert.equal(pv.etapa,'cancelado');assert.equal(pv.metadata.cancelacion.motivo,'no_conseguido');assert.match(pv.metadata.cancelacion.detalle,/ya no lo fabrica/);
 const eg=h.data.tables.caja_movimientos.filter(m=>m.tipo==='egreso');assert.equal(eg.length,1);assert.equal(eg[0].monto,1000);assert.equal(eg[0].caja_id,'["pedidos","qa"]');assert.equal(stock(h,'E','otra'),23,'vuelve lo que se había apartado');
 assert.equal(h.data.tables.ordenes_compra[0].estado,'cancelada');
 await verPedido(h);assert.match(h.$('.modal').textContent,/Devuelto al cliente\$\s?1\.000/);await h.close();
 await h.nav('reportes');await h.click('[data-rtab2="mensual"]');assert.doesNotMatch(h.$('#content').textContent,/Venta del mes\$\s?1\.000/);
 await h.click('[data-rtab2="pedidos"]');assert.doesNotMatch(h.$('#content').textContent,/retenidos/);
},con(pedidoSin())));
test('en el mismo formulario, si desiste el cliente no se devuelve nada',()=>withSystem(async h=>{
 await verPedido(h);await h.click('#pv-cancelar');assert.match(h.$('#pvc-resumen').textContent,/no se devuelve/);assert.equal(h.$('#pvc-que-paso').hidden,true);await h.click('#pvc-ok');
 assert.equal(h.data.tables.pedidos_venta[0].etapa,'cancelado');assert.equal(h.data.tables.pedidos_venta[0].metadata.cancelacion,undefined);assert.equal(h.data.tables.caja_movimientos.length,0);
},con(pedidoSin())));
test('producto no conseguido: cada pago vuelve por donde entró',async()=>{
 await withSystem(async h=>{await noConseguido(h);await h.click('#pvc-ok');assert.equal(h.data.tables.caja_movimientos.length,0);const cc=h.data.tables.cuenta_corriente_movimientos;assert.equal(cc.reduce((a,m)=>a+(m.tipo==='pago'?-1:1)*Number(m.monto),0),0);},
  con(pedidoSin({medio:'Cuenta corriente'}),d=>{d.tables.cuenta_corriente_movimientos=[{id:'["cliente",0]',cliente_id:CLI,orden:0,fecha:hoy,tipo:'venta',monto:1000,comprobante:'PV-7',usuario:'QA'}];}));
 const cheque=estado=>con(pedidoSin({medio:'Cheque',pago:{metadata:{chequeId:'ch'}}}),d=>{d.tables.cheques=[{id:'ch',tipo:'tercero',numero:'123',banco:'Nación',monto:1000,estado,cliente_id:CLI,sucursal:'qa',fecha_recepcion:hoy,fecha_cobro:hoy,historial:[],metadata:{}}];});
 await withSystem(async h=>{await noConseguido(h);assert.match(h.$('#pvc-resumen').textContent,/cheque 123 de Nación/);assert.doesNotMatch(h.$('#pvc-resumen').textContent,/Sale de la caja/);await h.click('#pvc-ok');assert.equal(h.data.tables.cheques[0].estado,'anulado');assert.equal(h.data.tables.pedidos_venta[0].etapa,'cancelado');},cheque('en_cartera'));
 await withSystem(async h=>{await noConseguido(h);assert.match(h.$('#pvc-resumen').textContent,/está depositado/);assert.equal(h.$('#pvc-ok').disabled,true);},cheque('depositado'));
 await withSystem(async h=>{await noConseguido(h);assert.match(h.$('#pvc-resumen').textContent,/está cerrada/);assert.equal(h.$('#pvc-ok').disabled,true);},con(pedidoSin(),d=>{d.tables.cajas.find(c=>c.canal==='pedidos').abierta=false;}));
});
test('la devolución por producto no conseguido no aparece si ya llegó ni para quien no es Dueño o Administrador general',async()=>{
 await withSystem(async h=>{await verPedido(h);await h.click('#pv-cancelar');assert.equal(document.querySelector('#pvc-ok'),null);assert.equal(h.data.tables.pedidos_venta[0].etapa,'cancelado');assert.equal(h.data.tables.caja_movimientos.length,0);},con(d=>pedido(d)));
 await withSystem(async h=>{await verPedido(h);await h.click('#pv-cancelar');assert.equal(document.querySelector('#pvc-ok'),null);assert.equal(h.data.tables.caja_movimientos.length,0);},con(pedidoSin(),d=>{const r=structuredClone(d.tables.roles.find(x=>x.id==='dueno'));r.id='administrativo';d.tables.roles=d.tables.roles.filter(x=>x.id!=='administrativo').concat(r);d.profiles[0].rol_id='administrativo';}));
});
test('no se cancela con el pedido en el camión ni con una transferencia sin verificar',async()=>{for(const o of [{estado:'en_reparto'},{medio:'Transferencia',pago:{acreditacion:'pendiente'}}])await withSystem(async h=>{
 await verPedido(h);await h.click('#pv-cancelar');assert.equal(h.commits.length,0);assert.equal(h.data.tables.pedidos_venta[0].etapa,'recibido');
},con(d=>pedido(d,o)));});
test('el cheque de un pedido cancelado se queda en la cartera',()=>withSystem(async h=>{
 await verPedido(h);await h.click('#pv-cancelar');assert.equal(h.data.tables.pedidos_venta[0].etapa,'cancelado');assert.equal(h.data.tables.cheques[0].estado,'en_cartera');
},con(d=>{pedido(d,{medio:'Cheque',pago:{metadata:{chequeId:'ch'}}});d.tables.cheques=[{id:'ch',tipo:'tercero',numero:'123',banco:'Nación',monto:1000,estado:'en_cartera',cliente_id:CLI,sucursal:'qa',fecha_recepcion:hoy,fecha_cobro:hoy,historial:[],metadata:{}}];})));

test('pedido por encargo entregado: se devuelve una parte a la sucursal que lo entregó y sale de la caja de pedidos',()=>withSystem(async h=>{
 await verPedido(h);await h.click('#pv-devolucion');await poner(h,'.dev-cant',4);assert.match(h.$('#dev-resumen').textContent,/A reintegrar: .*400/);
 h.$('#dev-motivo').value='Sobró';await elegir(h,'#dev-medio','Efectivo');await h.click('#dev-confirmar');
 const nc=h.data.tables.notas_credito[0];assert.equal(nc.metadata.pedidoVentaNumero,7);assert.equal(nc.pedido_numero,null);assert.equal(nc.total,400);assert.equal(stock(h,'E','otra'),24);
 assert.equal(h.data.tables.caja_movimientos[0].caja_id,'["pedidos","qa"]');assert.equal(h.data.tables.pedidos_venta[0].etapa,'entregado');
 await verPedido(h);await h.click('#pv-devolucion');assert.equal(h.$('.dev-cant').max,'6');
},con(d=>pedido(d,{etapa:'entregado',estado:'entregado'}))));

test('devolver una venta pagada que no salió cancela su entrega y no se puede cargar en un camión',()=>withSystem(async h=>{
 await devolverVenta(h,1);await poner(h,'.dev-cant',5);h.$('#dev-motivo').value='Se arrepintió';await elegir(h,'#dev-medio','Efectivo');await h.click('#dev-confirmar');
 assert.equal(ent(h,'v1').estado,'cancelado');assert.equal(stock(h,'P'),25);assert.equal(h.data.tables.caja_movimientos[0].monto,500);
 await vista(h,'zonas');assert.equal(document.querySelector('.rep-sel'),null);
},con(d=>venta(d,1,{pagado:500}))));
test('si se llevó una parte, elige de dónde devuelve y lo que falta entregar baja',()=>withSystem(async h=>{
 await devolverVenta(h,1);h.$('.dev-origen').value='pendiente';await poner(h,'.dev-cant',2);h.$('#dev-motivo').value='Le sobra';await elegir(h,'#dev-medio','Efectivo');await h.click('#dev-confirmar');
 const e=ent(h,'v1');assert.equal(e.estado,'listo_despacho');assert.deepEqual(e.metadata.devuelto,[2]);assert.deepEqual(e.metadata.retirado,[2]);assert.equal(stock(h,'P'),22);
 await vista(h,'zonas');assert.match(h.$('#content').textContent,/Cemento × 1/);
},con(d=>venta(d,1,{pagado:500,estado:'listo_despacho',meta:{retirado:[2]}}))));
test('con deuda, la devolución primero la descuenta y solo reintegra el resto',()=>withSystem(async h=>{
 await cobrar(h,1);await h.click(boton('Devolución'));await poner(h,'.dev-cant',3);assert.match(h.$('#dev-resumen').textContent,/se descuentan .*200.* se reintegran .*100/);
 h.$('#dev-motivo').value='No le sirve';await elegir(h,'#dev-medio','Efectivo');await h.click('#dev-confirmar');
 const nc=h.data.tables.notas_credito[0],v=h.data.tables.ventas[0];assert.equal(nc.metadata.descuentaSaldo,200);assert.equal(v.metadata.saldoDevuelto,200);assert.equal(v.estado,'pagado');assert.equal(h.data.tables.caja_movimientos[0].monto,100);assert.equal(ent(h,'v1').metadata.aCobrar,0);
},con(d=>venta(d,1,{pagado:300}))));

test('contra reembolso que el cliente no quiso: se cancela sin mover plata y vuelve el stock',()=>withSystem(async h=>{
 await cobrar(h,1);await h.click('#cobro-cancelar-despachada');await h.click('#cancel-confirmar');assert.equal(h.commits.length,0);
 h.$('#cancel-motivo').value='No lo quiso recibir';await h.click('#cancel-confirmar');
 assert.equal(h.data.tables.ventas[0].estado,'cancelado');assert.equal(ent(h,'v1').estado,'cancelado');assert.equal(stock(h,'P'),25);assert.equal(h.data.tables.caja_movimientos.length,0);
},con(d=>venta(d,1))));
test('contra reembolso repartido entre mostrador y domicilio: al cobrar, ninguna entrega sigue diciendo Cobrar',()=>withSystem(async h=>{
 await cobrar(h,1);await h.click('#cobro-confirmar');assert.equal(h.data.tables.ventas[0].estado,'pagado');
 for(const e of h.data.tables.entregas){assert.equal(e.metadata.aCobrar,0,e.id);assert.equal(e.metadata.cobrado,true,e.id);}
},con(d=>{venta(d,1,{cant:5});const t=d.tables;t.entrega_items[0].cantidad=3;const [e,l]=reparto('v1b',{pedido_numero:1},[['P',2]],'entregado',{tipo:'inmediata',aCobrar:0,cobrado:false});t.entregas.unshift(e);t.entrega_items.push(...l);})));

test('cierre de la hoja: entregado, en parte y no entregado, con la plata del chofer',()=>withSystem(async h=>{
 const hoja=await armarHoja(h,['v1','v2','v3']);assert.deepEqual(h.data.tables.entregas.map(e=>e.estado),['en_reparto','en_reparto','en_reparto']);
 await vista(h,'hojas');assert.match(h.$('#content').textContent,/En la calle/);await h.click('.hoja-cerrar');
 assert.match(h.$('#res-totales').textContent,/Tenía que traer .*1\.500/);
 await elegir(h,'#res-que-v2','parcial');await poner(h,'.res-cant[data-id="v2"]',2);await elegir(h,'#res-que-v3','no_entregado');
 assert.match(h.$('#res-totales').textContent,/Tenía que traer .*700/);
 await h.click('#res-guardar');assert.equal(h.data.tables.hojas_reparto[0].metadata.cierre,undefined);assert.match(h.$('.res-error[data-id="v2"]').textContent,/motivo/);
 h.$('#res-motivo-v2').value='No alcanzó el lugar';await poner(h,'#res-fecha-v2',hoy.split('-').reverse().join('/'));h.$('#res-motivo-v3').value='No lo quiso recibir';await elegir(h,'#res-destino-v3','devolver');
 await poner(h,'#res-trajo-v1',450);await h.click('#res-guardar');assert.match(h.$('#res-error').textContent,/diferencia/);
 h.$('#res-obs').value='Faltaron 50 de vuelto';await h.click('#res-guardar');
 const m=h.data.tables.hojas_reparto.find(x=>x.id===hoja.id).metadata;assert.equal(m.cierre.aCobrar,700);assert.equal(m.cierre.trajo,650);assert.equal(m.cierre.diferencia,-50);assert.deepEqual(m.resultados.map(r=>r.resultado),['entregado','parcial','no_entregado']);
 assert.equal(ent(h,'v1').estado,'entregado');assert.equal(ent(h,'v1').metadata.rendido.monto,450);
 assert.equal(ent(h,'v2').estado,'listo_despacho');assert.deepEqual(ent(h,'v2').metadata.retirado,[2]);assert.equal(ent(h,'v3').metadata.devolucionPendiente.motivo,'No lo quiso recibir');
 assert.equal(h.data.tables.caja_movimientos.length,0,'cerrar la hoja no cobra las ventas');
 await cobrar(h,1);assert.match(h.$('.modal').textContent,/El chofer trajo .*450/);
 // Lo que quedó pendiente se puede volver a cargar; lo que espera devolución, no.
 await vista(h,'zonas');assert.deepEqual([...document.querySelectorAll('.rep-sel')].map(c=>c.dataset.id),['v2']);
 await vista(h,'tablero');await h.click('.entrega-devolver[data-id="v3"]');h.$('#cancel-motivo').value='No lo quiso recibir';await h.click('#cancel-confirmar');assert.equal(ent(h,'v3').estado,'cancelado');assert.equal(stock(h,'P'),25);
 const h2=await armarHoja(h,['v2']);assert.deepEqual(h2.metadata.cargas,{v2:[3]});assert.equal(h.data.tables.hojas_reparto.length,2);
},con(d=>{venta(d,1);venta(d,2,{cliente:'c2'});venta(d,3,{cliente:'c3'});})));
test('una entrega se saca de la hoja con motivo y queda lista para otra',()=>withSystem(async h=>{
 await armarHoja(h,['v1','v2']);await h.click('.hoja-sacar[data-id="v2"]');await h.click('#hoja-sacar-ok');assert.equal(ent(h,'v2').estado,'en_reparto');
 h.$('#hoja-sacar-motivo').value='No entró en el camión';await h.click('#hoja-sacar-ok');assert.equal(ent(h,'v2').estado,'listo_despacho');
 assert.equal(h.data.tables.hojas_reparto[0].metadata.resultados[0].resultado,'sacada');
 const otra=await armarHoja(h,['v2']);assert.equal(h.data.tables.hojas_reparto.length,2);assert.ok(otra);
},con(d=>{venta(d,1);venta(d,2,{cliente:'c2'});})));
test('desde la tarjeta se registra que no se entregó, sin cerrar la hoja',()=>withSystem(async h=>{
 await armarHoja(h,['v1','v2']);await vista(h,'tablero');await h.click('.entrega-no-entregada[data-id="v1"]');
 h.$('#res-motivo-v1').value='No había nadie';await h.click('#res-guardar');assert.equal(ent(h,'v1').estado,'listo_despacho');
 const m=h.data.tables.hojas_reparto[0].metadata;assert.equal(m.cierre,undefined);assert.equal(m.resultados[0].motivo,'No había nadie');
},con(d=>{venta(d,1);venta(d,2,{cliente:'c2'});})));
test('volver atrás una entrega ya cerrada repone lo pendiente y reabre su pedido',()=>withSystem(async h=>{
 await vista(h,'tablero');await h.change('.entrega-estado-sel[data-id="pv7"]','entregado');assert.equal(h.data.tables.pedidos_venta[0].etapa,'entregado');assert.deepEqual(ent(h,'pv7').metadata.retirado,[10]);
 await h.change('.entrega-estado-sel[data-id="pv7"]','listo_despacho');h.$('#entrega-retroceso-motivo').value='Se marcó por error';await h.click('#entrega-retroceso-confirmar');
 assert.equal(h.data.tables.pedidos_venta[0].etapa,'recibido');assert.deepEqual(ent(h,'pv7').metadata.retirado,[4]);
},con(d=>pedido(d,{estado:'en_reparto',meta:{retirado:[4]}}))));
