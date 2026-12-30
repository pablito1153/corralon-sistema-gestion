// 30/12/2026 · Pedidos de algo que no está en el inventario: se describe, se cotiza y el artículo nace recién con la seña.
import test from 'node:test';import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';import {withSystem} from './helpers/system-harness.mjs';
const E=createTsLoader()(root+'/packages/shared/src/special-order.ts');
const pad=n=>String(n).padStart(2,'0'),iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()),hoy=iso(new Date());
const enDias=n=>{const d=new Date();d.setDate(d.getDate()+n);return iso(d);};
const seed=(rol='dueno',extra)=>data=>{const t=data.tables;
 t.sucursales=[{id:'qa',nombre:'Central',activa:true}];t.categorias=[{id:'Aberturas',nombre:'Aberturas'}];t.unidades=['Unidad','Metro'].map(n=>({id:n,nombre:n}));
 t.clientes=[{id:'cli',nombre:'Cliente Uno',direccion:'Calle 1',localidad:'Villa',telefono:'385',limite_credito:0}];
 t.proveedores=[{id:'prov',nombre:'Maderera Sur',rubros:[],modalidades:[]}];
 t.listas_precios=[{id:'pos',nombre:'Mostrador',margen_pct:30,overrides:{}},{id:'pedidos',nombre:'Pedidos',margen_pct:50,overrides:{}}];
 t.productos=[{codigo:'00007',nombre:'Ventana aluminio',categoria:'Aberturas',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:true,metadata:{ivaPct:0}},{codigo:'00008',nombre:'Ladrillo hueco',categoria:'Aberturas',unidad:'Unidad',costo:100,estado:'activo',por_encargo:false,metadata:{ivaPct:0}}];
 t.producto_proveedores=[{id:'["00007",0]',producto_codigo:'00007',proveedor_id:'prov',costo:1000,principal:true,orden:0}];
 t.stock_sucursal=[{id:'["00008","qa"]',producto_codigo:'00008',sucursal:'qa',cantidad:50}];
 t.cajas=[{id:'["pedidos","qa"]',canal:'pedidos',sucursal:'qa',abierta:true,monto_inicial:0,usuario:'Caja',turno:'mañana',fecha_apertura:hoy,hora_apertura:'08:00',metadata:{sesionId:'s'}}];
 data.profiles[0].rol_id=rol;extra?.(data);};
const como=async(h,rol)=>{h.data.profiles[0].rol_id=rol;await h.reload();};
const poner=(h,id,v)=>h.enter('#'+id,String(v));
const elegir=async(h,id,v)=>{const e=h.$('#'+id);e.value=v;e.dispatchEvent(new window.Event('change',{bubbles:true}));};
const describir=async(h,datos={})=>{for(const [k,v] of Object.entries({desc:'Puerta placa de cedro',cant:2,medida:'0,80 m',color:'natural',...datos}))poner(h,'esp-'+k,v);};
const cotizar=async(h,base,{prov='prov',costo=10000,precio=16000,demora=20,cat='Aberturas',nuevo}={})=>{await elegir(h,base+'-prov',prov);if(nuevo)poner(h,base+'-prov-nuevo',nuevo);poner(h,base+'-costo',costo);poner(h,base+'-precio',precio);poner(h,base+'-demora',demora);await elegir(h,base+'-cat',cat);};
const nuevoPedido=async h=>{await h.close();await h.nav('pedidos');await h.click('[data-pvtab="nuevo"]');await h.change('#pv-cliente','cli');await h.change('input[name="pv-entrega"][value="retiro"]','retiro');};
const avisos=()=>[...document.querySelectorAll('.toast')].map(x=>x.textContent).join(' | ');
const abrir=async(h,etapa='todos')=>{await h.close();await h.nav('pedidos');if(document.querySelector('[data-pvtab="lista"]'))await h.click('[data-pvtab="lista"]');await h.change('#pv-filtro',etapa);await h.click('.pv-abrir');};
const T=h=>h.data.tables;

test('nombre, estado y seña mínima de lo que no está en el inventario',()=>{
 assert.equal(E.nombreEspecial({descripcion:' Puerta  placa ',medida:'0,80 m',marca:'Oblak',color:'blanca'}),'Puerta placa 0,80 m Oblak blanca');
 assert.equal(E.nombreEspecial({descripcion:'Puerta blanca Oblak',marca:'oblak',color:'Blanca'}),'Puerta blanca Oblak');
 const it={codigo:null,cantidad:2,precio:1000,especial:{id:'a',cotizado:{}}},normal={codigo:'X',cantidad:1,precio:5000};
 assert.equal(E.faltaCotizar(it),false);assert.equal(E.faltaCotizar({...it,especial:{id:'a'}}),true);assert.equal(E.faltaCotizar(normal),false);
 assert.equal(E.senaMinima([it,normal],10,{}),900);assert.equal(E.senaMinima([it],0,{senaMinimaEspecialPct:30}),600);assert.equal(E.senaMinima([it],0,{senaMinimaEspecialPct:0}),0);assert.equal(E.senaMinima([{...it,codigo:'00009'}],0,{}),0);
});

test('el vendedor lo describe, Administración lo cotiza y la seña da de alta el artículo y la compra',()=>withSystem(async h=>{
 await nuevoPedido(h);await describir(h);assert.equal(document.getElementById('esp-costo'),null);await h.click('#esp-agregar');
 assert.match(h.$('#content').textContent,/Puerta placa de cedro 0,80 m natural/);assert.equal(document.getElementById('pv-confirmar'),null);assert.match(h.$('#pv-presupuesto').textContent,/mandar a cotizar/);
 await h.click('#pv-presupuesto');
 let pv=T(h).pedidos_venta[0],it=T(h).pedido_venta_items[0];assert.equal(pv.etapa,'presupuesto');assert.equal(it.codigo,null);assert.equal(it.precio,0);assert.equal(it.metadata.especial.unidad,'Unidad');assert.equal(T(h).productos.length,2);
 assert.match(h.$('.modal').textContent,/Falta cotizar/);assert.equal(document.getElementById('pv-conf-pres'),null);assert.equal(document.getElementById('pv-cotizar'),null);

 await como(h,'administrativo');assert.match(h.$('#content').textContent,/Artículos a cotizar/);
 await h.nav('proveedores');await h.click('[data-pvtab2="cotizar"]');assert.match(h.$('[data-pvtab2="cotizar"]').textContent,/\(1\)/);
 const n=pv.numero,b='cot-'+n+'-0';await h.click('[data-cot-guardar]');assert.equal(T(h).pedido_venta_items[0].precio,0);
 await cotizar(h,b,{precio:9000});await h.click('[data-cot-guardar]');assert.equal(T(h).pedido_venta_items[0].precio,0,'por debajo del costo');
 poner(h,b+'-precio',16000);await h.click('[data-cot-guardar]');
 pv=T(h).pedidos_venta[0];it=T(h).pedido_venta_items[0];assert.equal(it.precio,16000);assert.equal(it.costo,10000);assert.equal(it.metadata.especial.cotizado.proveedorId,'prov');assert.equal(pv.total,32000);assert.equal(pv.fecha_llegada_estimada,enDias(20));assert.equal(T(h).productos.length,2,'cotizar no crea el artículo');
 assert.match(h.$('#content').textContent,/No hay artículos esperando precio/);

 await como(h,'vendedor_pos');await h.nav('pedidos');assert.match(h.$('#content').textContent,/Cotizado: avisar al cliente/);
 await h.click('.pv-abrir');await h.click('#pv-conf-pres');await h.click('#cf-ok');assert.equal(T(h).pedidos_venta[0].etapa,'solicitado');assert.equal(T(h).productos.length,2);assert.equal(T(h).ordenes_compra.length,0);
 await h.click('#pv-recibido');assert.equal(T(h).pedidos_venta[0].etapa,'solicitado','sin seña no se marca recibido');

 await como(h,'administrativo');await h.nav('caja');await h.click('[data-cajatab="pedidos"]');await h.click('.caja-pv-ver');await h.click('#pv-cobrar-sena');
 assert.match(h.$('.modal').textContent,/seña mínima es de \$\s?16\.000/);const monto=[...document.querySelectorAll('#pg-editor input')].find(x=>h.raw(x)==='16.000'||x.value==='16000');assert.ok(monto,'sugiere la mínima');
 monto.value='15000';await monto.oninput?.({target:monto});await monto.onchange?.({target:monto});await h.click('#pg-ok');assert.equal(T(h).pedido_venta_pagos.length,0,'menos de la mínima no entra');
 const m2=[...document.querySelectorAll('#pg-editor input')].find(x=>x.value==='15000');m2.value='16000';await m2.oninput?.({target:m2});await m2.onchange?.({target:m2});await h.click('#pg-ok');
 assert.equal(T(h).pedido_venta_pagos.length,1);
 const p=T(h).productos.find(x=>x.codigo==='00009');assert.ok(p,'el artículo nace con la seña');assert.equal(p.nombre,'Puerta placa de cedro 0,80 m natural');assert.equal(p.por_encargo,true);assert.equal(p.publicado,false);assert.equal(p.categoria,'Aberturas');
 assert.equal(T(h).pedido_venta_items[0].codigo,'00009');assert.deepEqual(T(h).producto_proveedores.filter(x=>x.producto_codigo==='00009').map(x=>[x.proveedor_id,x.principal]),[['prov',true]]);
 assert.equal(T(h).ordenes_compra.length,1);assert.deepEqual(T(h).orden_compra_items.map(x=>[x.codigo,x.cantidad]),[['00009',2]]);
 const c=h.commits.at(-1);assert.equal(c.operation,'order.collect');assert.ok(c.changes.productos&&c.changes.ordenes_compra&&c.changes.pedido_venta_pagos,'todo en la misma operación');assert.equal(c.changes.stock_sucursal,undefined);
},seed('vendedor_pos')));

test('quien maneja costos lo cotiza en el momento, con proveedor nuevo, y cobra la seña',()=>withSystem(async h=>{
 await nuevoPedido(h);await describir(h,{cant:1});await cotizar(h,'esp',{prov:'__nuevo__',nuevo:'Aberturas del Norte'});
 h.$('#esp-costo').oninput();assert.match(h.$('#esp-sugerido').textContent,/15\.000/);await h.click('#esp-agregar');
 const prov=T(h).proveedores.find(x=>x.nombre==='Aberturas del Norte');assert.ok(prov);
 assert.match(h.$('#content').textContent,/Mínimo \$\s?8\.000/);const s=h.$('[data-pvk="senaMonto"]');assert.equal(s.value,'8000');await h.change('[data-pvk="senaMonto"]',5000);await h.click('#pv-confirmar');assert.equal(T(h).pedidos_venta.length,0,'no se guarda con menos de la mínima');
 await h.change('[data-pvk="senaMonto"]',8000);const antes=h.commits.length;await h.click('#pv-confirmar');
 assert.deepEqual(h.commits.slice(antes).map(c=>c.operation),['order.prepare','order.confirm']);assert.equal(T(h).pedidos_venta.length,1);assert.equal(T(h).pedidos_venta[0].etapa,'solicitado');
 const p=T(h).productos.find(x=>x.codigo==='00009');assert.equal(p.costo,10000);assert.equal(p.margen_pct,60);assert.equal(T(h).ordenes_compra[0].proveedor_id,prov.id);assert.equal(T(h).orden_compra_items[0].costo_unitario,10000);
 // Se puede volver a pedir desde la lista, al mismo precio.
 await nuevoPedido(h);assert.match(h.$('.pv-pick[data-codigo="00009"]').textContent,/16\.000/);
 // Cancelar avisa que se trajo especialmente.
 await h.nav('pedidos');await h.click('[data-pvtab="lista"]');await h.click('.pv-abrir');
 await h.click('#pv-cancelar');const texto=h.$('#pvc-resumen').textContent;assert.match(texto,/se trajo especialmente para este cliente/);assert.match(texto,/Lo que pagó el cliente \(\$\s?8\.000\) no se devuelve/);await h.click('#pvc-ok');assert.equal(T(h).pedidos_venta[0].etapa,'cancelado');
},seed()));

test('un presupuesto que el cliente no acepta no deja artículos en el inventario',()=>withSystem(async h=>{
 await nuevoPedido(h);await describir(h);await cotizar(h,'esp');await h.click('#esp-agregar');await h.click('#pv-presupuesto');
 assert.ok(document.getElementById('pv-conf-pres'));await h.click('#pv-rechazar');assert.equal(T(h).pedidos_venta[0].etapa,'rechazado');assert.equal(T(h).productos.length,2);
},seed()));

test('presupuesto vencido: hay que volver a consultar el precio, con lo anterior a mano',()=>withSystem(async h=>{
 await nuevoPedido(h);await describir(h);await cotizar(h,'esp');await h.click('#esp-agregar');await h.click('#pv-presupuesto');await h.close();
 const pv=T(h).pedidos_venta[0];pv.metadata.validezPrecio.venceEn='2026-01-01T00:00:00Z';await h.reload();await abrir(h);
 assert.equal(document.getElementById('pv-conf-pres'),null);await h.click('#pv-renovar');assert.equal(T(h).pedido_venta_items[0].precio,0);assert.equal(T(h).pedido_venta_items[0].metadata.especial.cotizado,undefined);
 await h.click('#pv-cotizar');const b='cot-'+pv.numero+'-0';assert.equal(h.$('#'+b+'-precio').value,'16000');assert.equal(h.$('#'+b+'-prov').value,'prov');
 poner(h,b+'-costo',12000);poner(h,b+'-precio',19000);await h.click('[data-cot-guardar]');assert.equal(T(h).pedidos_venta[0].total,38000);assert.ok(new Date(T(h).pedidos_venta[0].metadata.validezPrecio.venceEn)>new Date());
},seed()));

test('esperar la cotización más de un día no vence; lo demás pasa al precio actual y modificar conserva lo cotizado',()=>withSystem(async h=>{
 await nuevoPedido(h);await h.click('.pv-pick[data-codigo="00007"]');await describir(h);await h.click('#esp-agregar');await h.click('#pv-presupuesto');await h.close();
 const n=T(h).pedidos_venta[0].numero;assert.equal(T(h).pedidos_venta[0].total,1500);T(h).pedidos_venta[0].metadata.validezPrecio.venceEn='2026-01-01T00:00:00Z';T(h).productos[0].costo=2000;await h.reload();
 await abrir(h,'acotizar');assert.doesNotMatch(h.$('.modal').textContent,/vencido/);await h.click('#pv-cotizar');await cotizar(h,'cot-'+n+'-1');await h.click('[data-cot-guardar]');
 assert.equal(T(h).pedidos_venta[0].total,3000+32000);
 await abrir(h);await h.click('#pv-modificar');await h.change('.pv-qty[data-idx="1"]',3);await h.click('#pv-presupuesto');assert.equal(T(h).pedidos_venta[0].total,3000+48000);assert.ok(T(h).pedido_venta_items[1].metadata.especial.cotizado);
},seed()));

test('si ya está en el inventario se ofrece usarlo, y el mismo artículo no se da de alta dos veces',()=>withSystem(async h=>{
 await nuevoPedido(h);poner(h,'esp-desc','ventana');h.$('#esp-desc').oninput();await h.click('[data-esp-usar="00007"]');assert.match(h.$('.cart-row').textContent,/Ventana aluminio/);
 await h.click('#pv-vaciar');poner(h,'esp-desc','ladrillo');h.$('#esp-desc').oninput();assert.match(h.$('#esp-parecidos').textContent,/se vende por Punto de venta/);assert.equal(document.querySelector('[data-esp-usar]'),null);
 for(let i=0;i<2;i++){await nuevoPedido(h);await describir(h);await cotizar(h,'esp');await h.click('#esp-agregar');await h.click('#pv-confirmar');}
 assert.equal(T(h).productos.length,3);assert.deepEqual(T(h).pedido_venta_items.map(x=>x.codigo),['00009','00009']);assert.equal(T(h).ordenes_compra.length,2);
},seed()));

test('la seña mínima se configura y lo que se escribe no se pierde al redibujar',()=>withSystem(async h=>{
 await h.nav('configuracion');assert.equal(h.$('#cfg-sena-esp').value,'50');h.$('#cfg-sena-esp').value='30';await h.click('#cfg-flete-guardar');assert.equal(T(h).configuracion_empresa[0].metadata.senaMinimaEspecialPct,30);
 await nuevoPedido(h);await describir(h);await cotizar(h,'esp');await h.change('#pv-cat','Aberturas');assert.equal(h.$('#esp-desc').value,'Puerta placa de cedro');assert.equal(h.$('#esp-costo').value,'10000');assert.equal(h.$('#esp-prov').value,'prov');
 await h.click('#esp-agregar');assert.equal(h.$('#esp-desc').value,'');assert.match(h.$('#content').textContent,/Mínimo \$\s?9\.600/);
},seed()));
