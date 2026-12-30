// 30/12/2026 · Las fechas de un pedido por encargo y la compra que avisa qué esperan los clientes, lo pide y lo recibe sin cargarlo dos veces.
import test from 'node:test';import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';
const pad=n=>String(n).padStart(2,'0'),dia=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());},ar=iso=>iso.split('-').reverse().join('/');
const hoy=dia(0),ayer=dia(-1),antes=dia(-3);
function base(data){const t=data.tables;
 t.sucursales=[{id:'qa',nombre:'Central',activa:true}];t.categorias=[{id:'Aberturas',nombre:'Aberturas'}];t.unidades=[{id:'Unidad',nombre:'Unidad'}];
 t.clientes=[{id:'cli',nombre:'Cliente Uno',direccion:'Calle 1',localidad:'Villa',telefono:'385',limite_credito:0}];
 t.proveedores=[{id:'prov',nombre:'Maderera Sur',rubros:[],modalidades:['Cuenta corriente']},{id:'otro',nombre:'Aberturas Norte',rubros:[],modalidades:['Cuenta corriente']},{id:'tercero',nombre:'Sin puertas',rubros:[],modalidades:[]}];
 t.productos=[['E','Puerta',true],['V','Ventana',true],['P','Cemento',false]].map(([codigo,nombre,por_encargo])=>({codigo,nombre,categoria:'Aberturas',unidad:'Unidad',costo:50,estado:'activo',por_encargo,metadata:{ivaPct:0}}));
 t.producto_proveedores=[['E','prov',0,true],['E','otro',1,false],['V','prov',0,true],['P','prov',0,true],['P','tercero',1,false]].map(([c,p,orden,principal])=>({id:JSON.stringify([c,orden]),producto_codigo:c,proveedor_id:p,costo:p==='otro'?60:50,principal,orden}));
 t.stock_sucursal=['E','V','P'].map(c=>({id:JSON.stringify([c,'qa']),producto_codigo:c,sucursal:'qa',cantidad:0}));}
/** Pedido señado hace días, con su orden de compra ya generada y sin pedir al proveedor. */
const pedido=(n,lineas=[['E','Puerta',7]],{aviso,etapa='solicitado',oc={}}={})=>data=>{const t=data.tables,total=lineas.reduce((a,l)=>a+l[2]*100,0),id='oc'+n;
 t.pedidos_venta.push({numero:n,cliente_id:'cli',vendedor:'Propietario de prueba',sucursal:'qa',sucursal_entrega:'qa',etapa,subtotal:total,descuento:0,total,flete_monto:0,fecha:antes,fecha_confirmacion:antes,entrega:{tipo:'retiro'},historial:[{etapa:'solicitado',fecha:ar(antes),usuario:'Vende'}],encargo:{ocIds:[id]},metadata:{}});
 t.pedido_venta_items.push(...lineas.map(([c,nombre,cantidad],i)=>({id:JSON.stringify([n,i]),pedido_numero:n,orden:i,codigo:c,nombre,cantidad,precio:100,costo:50})));
 t.pedido_venta_pagos.push({id:`[${n},0]`,pedido_numero:n,orden:0,fecha:ayer,hora:'10:00',monto:total/2,medio:'Efectivo',tipo:'seña',usuario:'Caja',metadata:{}});
 t.movimientos_proveedor.push({id:'fac'+n,proveedor_id:'prov',tipo:'factura',fecha:ayer,comprobante:'OC-'+n,neto:total/2,iva:0,total:total/2,oc_id:id,provisoria:true,metadata:{ivaPct:0}});
 t.ordenes_compra.push({id,numero:n,proveedor_id:'prov',sucursal:'qa',estado:'enviada',pedido_numero:n,fecha:ayer,usuario:'QA',factura_id:'fac'+n,pago:{modalidad:'Cuenta corriente',plazoDias:0,ivaPct:0},metadata:{pedidoCanal:'pedidos',...(aviso?{avisoProveedor:{confirmado:true,canal:'Llamada',contacto:'x',fecha:ar(aviso),hora:'10:00',usuario:'Compras'}}:{})},...oc});
 t.orden_compra_items.push(...lineas.map(([c,nombre,cantidad],i)=>({id:JSON.stringify([id,i]),orden_compra_id:id,orden:i,codigo:c,nombre,cantidad,cantidad_recibida:0,costo_unitario:50,metadata:{ivaPct:0}})));};
const con=(...pasos)=>data=>{base(data);pasos.forEach(p=>p(data));};
const T=h=>h.data.tables,oc=(h,n)=>T(h).ordenes_compra.find(o=>o.numero===n),pv=(h,n)=>T(h).pedidos_venta.find(p=>p.numero===n);
const stock=(h,c)=>Number(T(h).stock_sucursal.find(s=>s.producto_codigo===c).cantidad);
const compra=async(h,prov='prov')=>{await h.close();await h.nav('compras');await h.click('#oc-nueva');await h.change('#oc-proveedor',prov);};
const tildar=async(h,sel,si=true)=>{const e=h.$(sel);e.checked=si;await e.onchange({target:e});};
const panel=()=>document.querySelector('#oc-encargos')?.textContent||'';
const linea=()=>[...document.querySelectorAll('.pv-paso')].map(p=>p.textContent.replace(/\s+/g,' ').trim());
const abrir=async(h,n)=>{await h.close();await h.nav('pedidos');await h.change('#pv-filtro','todos');await h.click('.pv-abrir[data-n="'+n+'"]');};

test('el pedido muestra cuándo se hizo, cuándo se señó, cuándo se pidió al proveedor y cuándo llegó',()=>withSystem(async h=>{
 await abrir(h,5);let l=linea();assert.equal(l.length,5);
 assert.match(l[0],new RegExp('^Pedido'+ar(antes)));assert.match(l[1],new RegExp('^Seña'+ar(ayer)));assert.match(l[2],/falta pedirlo/);assert.match(l[3],/^Llegó al depósitopendiente/);
 await h.close();await h.nav('proveedores');await h.click('[data-pvtab2="pedidos"]');let t=h.$('#content').textContent;assert.match(t,/OC-5 · falta pedirla/);assert.match(t,new RegExp(ar(ayer)));
 await compra(h);await tildar(h,'.oc-enc[data-oc="oc5"]');await h.click('#oc-confirmar');
 await abrir(h,5);l=linea();assert.match(l[2],new RegExp('^Pedido al proveedor'+ar(hoy)));assert.match(l[3],/pendiente/);
 await h.close();await h.nav('proveedores');await h.click('[data-pvtab2="pedidos"]');assert.match(h.$('#content').textContent,new RegExp('OC-5 · pedida el '+ar(hoy)));
},con(pedido(5))));
test('la compra avisa lo que espera un cliente y al tildarlo lo pide en su propia orden, sin duplicar',()=>withSystem(async h=>{
 await compra(h);assert.match(panel(),/Puerta × 7 para PV-5 de Cliente Uno/);assert.match(panel(),/falta pedirla/);
 await h.change('#oc-producto','P');await h.change('#oc-producto','E');assert.match(h.$('#oc-items-list').textContent,/Lo espera PV-5: tildalo arriba/);await h.click('.oc-item-remove[data-idx="1"]');
 await tildar(h,'.oc-enc[data-oc="oc5"]');h.$('#oc-entrega').value=ar(dia(10));h.$('#oc-entrega').oninput({target:h.$('#oc-entrega')});await h.click('#oc-confirmar');
 assert.equal(T(h).ordenes_compra.length,2);assert.equal(T(h).orden_compra_items.filter(i=>i.codigo==='E').length,1);assert.equal(T(h).orden_compra_items.filter(i=>i.codigo==='P').length,1);
 assert.equal(oc(h,5).estado,'enviada');assert.equal(oc(h,5).metadata.avisoProveedor.fecha,ar(hoy));assert.equal(pv(h,5).etapa,'solicitado');assert.ok(!oc(h,6).pedido_numero);
 await compra(h);assert.equal(panel(),'','ya se pidió: no se vuelve a ofrecer');
},con(pedido(5))));
test('si la mercadería ya llegó, lo del cliente completa su pedido y no queda como stock libre',()=>withSystem(async h=>{
 await compra(h);assert.equal(panel(),'');await tildar(h,'#oc-llego');assert.match(panel(),/ya pedida el/);await h.change('#oc-producto','P');await tildar(h,'.oc-enc[data-oc="oc5"]');await h.click('#oc-confirmar');
 assert.equal(pv(h,5).etapa,'recibido');assert.equal(pv(h,5).fecha_recibido,hoy);assert.equal(oc(h,5).estado,'recibida');assert.equal(oc(h,5).metadata.fechaRecepcion,ar(hoy));assert.equal(oc(h,6).estado,'recibida');assert.equal(stock(h,'E'),0);assert.equal(stock(h,'P'),10);
 await abrir(h,5);const l=linea();assert.match(l[2],new RegExp('^Pedido al proveedor'+ar(ayer)));assert.match(l[3],new RegExp('^Llegó al depósito'+ar(hoy)));
},con(pedido(5,undefined,{aviso:ayer}))));
test('solo lo de los clientes: no crea otra orden y respeta la condición que ya tenía',()=>withSystem(async h=>{
 await compra(h);await tildar(h,'.oc-enc[data-oc="oc5"]');assert.equal(document.querySelector('#oc-modalidad'),null);await tildar(h,'#oc-llego');await h.click('#oc-confirmar');
 assert.equal(T(h).ordenes_compra.length,2);assert.equal(pv(h,5).etapa,'recibido');assert.equal(pv(h,8).etapa,'solicitado','el que no se tildó sigue esperando');
},con(pedido(5),pedido(8))));
test('otro proveedor que ofrece el producto: se cancela la orden anterior y el pedido sigue a la nueva',()=>withSystem(async h=>{
 await compra(h,'tercero');assert.equal(panel(),'');await compra(h,'otro');assert.match(panel(),/estaba para Maderera Sur/);await tildar(h,'.oc-enc[data-oc="oc5"]');await h.click('#oc-confirmar');
 const nueva=T(h).ordenes_compra.find(o=>o.proveedor_id==='otro');assert.ok(nueva);assert.equal(oc(h,5).estado,'cancelada');assert.deepEqual(pv(h,5).encargo.ocIds,[nueva.id]);assert.equal(nueva.metadata.avisoProveedor.fecha,ar(hoy));
 assert.equal(Number(T(h).orden_compra_items.find(i=>i.orden_compra_id===nueva.id).costo_unitario),60);assert.equal(T(h).ordenes_compra.length,2);
},con(pedido(5))));
test('«Volver a pedir» una orden cancelada se registra como compra, en pedidos y en ventas de mostrador',async()=>{
 const volver=async(h,id)=>{await h.nav('compras');await h.change('#oc-filtro','cancelada');await h.click('.oc-ver[data-ocid="'+id+'"]');await h.click([...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Volver a pedir'));await h.change('#oc-rep-prov','otro');await h.click('#oc-rep-confirmar');};
 await withSystem(async h=>{await volver(h,'oc5');assert.equal(h.commits.at(-1).operation,'purchase.edit');const n=T(h).ordenes_compra.find(o=>o.proveedor_id==='otro');assert.deepEqual(pv(h,5).encargo.ocIds,[n.id]);assert.equal(oc(h,5).metadata.reemplazadaPor,n.id);},con(pedido(5,undefined,{oc:{estado:'cancelada'}})));
 await withSystem(async h=>{await volver(h,'ocv');assert.equal(h.commits.at(-1).operation,'purchase.edit');assert.equal(T(h).ventas[0].encargo.ocIds.length,1);assert.notEqual(T(h).ventas[0].encargo.ocIds[0],'ocv');},con(d=>{const t=d.tables;
  t.ventas.push({numero:30,cliente_id:'cli',vendedor:'QA',sucursal:'qa',subtotal:200,descuento:0,descuento_pct:0,total:200,estado:'pagado',medio_pago:'Efectivo',condicion:'contado',modalidad:'inmediata',fecha:hoy,hora:'10:00',fecha_cobro:hoy,entrega:{tipo:'retiro'},encargo:{ocIds:['ocv']},metadata:{}});
  t.venta_items.push({id:'[30,0]',venta_numero:30,orden:0,codigo:'E',nombre:'Puerta',cantidad:2,precio:100,costo:50});
  t.ordenes_compra.push({id:'ocv',numero:4,proveedor_id:'prov',sucursal:'qa',estado:'cancelada',pedido_numero:30,fecha:hoy,usuario:'QA',pago:{modalidad:'Cuenta corriente',plazoDias:0,ivaPct:0},metadata:{pedidoCanal:'pos'}});t.orden_compra_items.push({id:'["ocv",0]',orden_compra_id:'ocv',orden:0,codigo:'E',nombre:'Puerta',cantidad:2,cantidad_recibida:0,costo_unitario:50,metadata:{ivaPct:0}});}));
});
test('si el otro proveedor ofrece solo una parte, se muestra pero no se puede tildar',()=>withSystem(async h=>{
 await compra(h,'otro');assert.match(panel(),/no ofrece todo/);assert.equal(h.$('.oc-enc').disabled,true);
},con(pedido(5,[['E','Puerta',2],['V','Ventana',1]]))));
test('un pedido cancelado no se ofrece, y una orden cancelada sin reemplazo sí',()=>withSystem(async h=>{
 await compra(h);assert.doesNotMatch(panel(),/PV-5/);assert.match(panel(),/PV-8/);await tildar(h,'.oc-enc[data-oc="oc8"]');await h.click('#oc-confirmar');
 assert.notDeepEqual(pv(h,8).encargo.ocIds,['oc8']);assert.equal(T(h).ordenes_compra.filter(o=>o.estado==='enviada'&&o.pedido_numero===8).length,1);
},con(pedido(5,undefined,{etapa:'cancelado'}),pedido(8,undefined,{oc:{estado:'cancelada'}}))));
test('al recibir una compra para stock avisa si ese artículo lo espera un cliente en otra orden',()=>withSystem(async h=>{
 await h.nav('compras');await h.click('.oc-ver[data-ocid="st"]');await h.click([...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Registrar recepción'));
 assert.match(h.$('#oc-rec-esperan').textContent,/OC-5 · PV-5 · Puerta × 7/);await h.click('[data-oc-espera="oc5"]');assert.match(h.$('.modal').textContent,/Registrar recepción · OC-5/);
 await h.click('#oc-confirmar-recepcion');assert.equal(pv(h,5).etapa,'recibido');assert.equal(stock(h,'E'),0);
},con(pedido(5),d=>{const t=d.tables;t.ordenes_compra.push({id:'st',numero:9,proveedor_id:'prov',sucursal:'qa',estado:'enviada',fecha:hoy,usuario:'QA',metadata:{}});t.orden_compra_items.push({id:'["st",0]',orden_compra_id:'st',orden:0,codigo:'E',nombre:'Puerta',cantidad:4,cantidad_recibida:0,costo_unitario:50});})));
