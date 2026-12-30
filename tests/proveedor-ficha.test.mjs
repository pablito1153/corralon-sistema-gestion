import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// 23/12/2026: la ficha del proveedor es una página completa; cada factura abre el detalle de lo comprado y pagado.
const iso=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const txt=s=>{const e=document.querySelector(s);assert.ok(e,s);return e.textContent.replace(/\u00a0/g,' ').replace(/\s+/g,' ');};
const abierto=()=>!!document.querySelector('.modal-overlay.open');
const oc=(id,numero,x={})=>({id,numero,proveedor_id:'prov',sucursal:'qa',fecha:iso(-20),estado:'recibida',factura_id:'f-'+id,usuario:'Comprador QA',observaciones:'Entró por portón 2',pago:{modalidad:'Transferencia',plazoDias:30,ivaBoleta:true,ivaPct:21},metadata:{usuarioRecepcion:'Depósito QA'},...x});
const item=(o,n,codigo,cantidad,costo,recibida=cantidad)=>({id:JSON.stringify([o,n]),orden_compra_id:o,orden:n,codigo,nombre:codigo==='CEM'?'Cemento 50 kg':'Hierro del 8',cantidad,cantidad_recibida:recibida,costo_unitario:costo,metadata:{ivaPct:21}});
const mov=(id,tipo,x)=>({id,proveedor_id:'prov',tipo,fecha:iso(-20),usuario:'Administración QA',detalle:'',...x});
function seed(data){const t=data.tables;t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];t.categorias=[{nombre:'Materiales'}];
 t.productos=['CEM','HIE'].map(c=>({codigo:c,nombre:c==='CEM'?'Cemento 50 kg':'Hierro del 8',categoria:'Materiales',unidad:'Unidad',costo:100,estado:'activo',publicado:false,por_encargo:false,metadata:{ivaPct:21}}));
 t.stock_sucursal=t.productos.map(p=>({id:JSON.stringify([p.codigo,'qa']),producto_codigo:p.codigo,sucursal:'qa',cantidad:0}));
 t.proveedores=[{id:'prov',nombre:'Proveedor QA',cuit:'30-1',contacto:'Ana',telefono:'351',email:'',rubros:['Obra'],modalidades:['Transferencia'],plazo_dias:30,activo:true},{id:'otro',nombre:'Otro QA',rubros:[],modalidades:['Efectivo'],plazo_dias:0,activo:true}];
 t.producto_proveedores=[{id:'r',producto_codigo:'CEM',proveedor_id:'prov',costo:100,principal:true}];
 t.ordenes_compra=[oc('a',7,{pago:{modalidad:'Transferencia',plazoDias:30,ivaBoleta:true,ivaPct:21,flete:150}}),oc('b',8,{estado:'enviada',factura_id:null,pago:null})];
 t.orden_compra_items=[item('a',0,'CEM',10,100),item('a',1,'HIE',5,200),item('b',0,'CEM',3,100,0)];
 t.movimientos_proveedor=[mov('f-a','factura',{neto:2000,iva:420,total:2420,vencimiento:iso(10),oc_id:'a',comprobante:'A 0001-7',metadata:{ivaPct:21,importeIva21:420,importeIva105:0}}),
  mov('p-a','pago',{total:1000,medio:'Transferencia',comprobante:'OP-1',oc_id:'a',fecha:iso(-5),detalle:'Primer pago'}),
  mov('v','factura',{neto:500,iva:0,total:500,vencimiento:iso(-3),fecha:iso(-40),comprobante:'Saldo inicial',detalle:'Deuda anterior al sistema',metadata:{saldoInicial:true}}),
  mov('p-s','pago',{total:200,medio:'Transferencia',comprobante:'OP-2',fecha:iso(-2),detalle:'A cuenta'})];}
const abrir=async h=>{await h.nav('proveedores');await h.click('.prov-ver[data-pvid="prov"]');};
const factura=async(h,id)=>h.click('#pv-facturas [data-factura="'+id+'"]');

test('la ficha ocupa toda la página, con totales que cierran y todas las facturas',()=>withSystem(async h=>{
 await abrir(h);assert.equal(abierto(),false);assert.match(txt('#content h1'),/Proveedor QA/);assert.equal(document.getElementById('prov-search'),null);
 assert.match(txt('#pv-totales'),/Total comprado\$ 2\.920.*Pagado\$ 1\.200.*Saldo a pagar\$ 1\.720.*300 vencido/);
 const f=txt('#pv-facturas');assert.match(f,/A 0001-7OC-7.*Cemento 50 kg × 10, Hierro del 8 × 5.*2\.000.*420.*2\.420.*1\.000.*1\.420.*Pago parcial/);assert.match(f,/Saldo inicial.*Vencida hace 3 días/);assert.match(f,/2 facturas.*1\.720/);
 assert.match(txt('#content'),/Compras sin factura registrada.*OC-8/);assert.match(txt('#pv-movimientos'),/Primer pago/);
 await h.click('#pv-volver');assert.ok(document.getElementById('prov-search'));
},seed));
test('tocar el número de factura muestra lo comprado, el IVA, el flete, los pagos y lo que falta',()=>withSystem(async h=>{
 await abrir(h);await factura(h,'f-a');assert.equal(abierto(),false);assert.match(txt('#content h1'),/Factura A 0001-7/);
 const i=txt('#pf-items');assert.match(i,/Cemento 50 kgCEM1010\$ 100\$ 1\.00021%\$ 1\.210\$ 110/);assert.match(i,/Hierro del 8HIE55\$ 200\$ 1\.00021%\$ 1\.210\$ 210/);
 assert.match(txt('#pf-totales'),/Neto\$ 2\.000IVA 21%\$ 420Total de la factura\$ 2\.420Pagado\$ 1\.000Falta pagar\$ 1\.420/);
 assert.match(txt('#pf-pagos'),/OP-1Transferencia.*Primer pagoAdministración QA\$ 1\.000/);assert.match(txt('#pf-pagina'),/Flete de la compra: \$ 150/);assert.match(txt('#pf-pagina'),/Depósito QA/);assert.match(txt('#pf-pagina'),/portón 2/);
 assert.equal(document.getElementById('pf-diferencia'),null);
 // Pagar desde la factura deja a la persona en la misma factura, al día.
 await h.click('#pf-pagar');assert.equal(Number(h.$('#pp-monto').value),1420);await h.click('#pp-ok');assert.equal(abierto(),false);assert.match(txt('#pf-totales'),/Falta pagar\$ 0/);assert.match(txt('#content .h-sub'),/Pagada/);
 await h.click('#pf-volver');assert.match(txt('#content h1'),/Proveedor QA/);
},seed));
test('una deuda sin artículos lo explica y muestra los pagos a cuenta que la cubren',()=>withSystem(async h=>{
 await abrir(h);await factura(h,'v');assert.match(txt('#pf-pagina'),/deuda anterior al sistema/i);assert.match(txt('#pf-pagos'),/Pagos a cuenta.*\$ 200/);assert.match(txt('#pf-totales'),/Sin IVA.*Falta pagar\$ 300/);
},seed));
test('las facturas se filtran y se buscan por artículo, y el menú vuelve a la lista',()=>withSystem(async h=>{
 await abrir(h);await h.click('[data-pvfact="vencida"]');assert.equal(document.querySelectorAll('#pv-facturas tbody tr').length,1);await h.click('[data-pvfact="vencida"]');
 const q=h.$('#pv-fact-buscar');q.value='hierro';q.oninput({target:q});await new Promise(r=>setTimeout(r,250));assert.equal(document.querySelectorAll('#pv-facturas tbody tr').length,1);assert.match(txt('#pv-facturas'),/A 0001-7/);
 await h.nav('proveedores');assert.ok(document.getElementById('prov-search'));
 await h.click('.prov-ver[data-pvid="otro"]');assert.match(txt('#content'),/Todavía no hay facturas/);
},seed));
test('si la compra llega en partes, cada factura muestra solo sus artículos',()=>withSystem(async h=>{
 await h.nav('compras');await h.click('.oc-ver');await h.click([...document.querySelectorAll('.modal button')].find(b=>b.textContent.includes('Registrar recepción')));
 h.$('.oc-recibir[data-idx="0"]').value='4';h.$('.oc-recibir[data-idx="1"]').value='0';h.$('#oc-rec-fac').value='A 1';await h.click('#oc-confirmar-recepcion');
 const [una,resto]=['A 1','OC-7'].map(c=>h.data.tables.movimientos_proveedor.find(m=>m.comprobante===c));
 assert.deepEqual(una.metadata.items.map(i=>[i.codigo,i.cantidad]),[['CEM',4]]);assert.deepEqual(resto.metadata.items.map(i=>[i.codigo,i.cantidad]),[['CEM',6],['HIE',5]]);
 await abrir(h);await factura(h,una.id);assert.equal(document.querySelectorAll('#pf-items tbody tr').length,1);assert.equal(document.getElementById('pf-diferencia'),null);assert.match(txt('#pf-pagina'),/Otras facturas de la misma compra.*OC-7/);
},data=>{seed(data);const t=data.tables;t.ordenes_compra=[oc('a',7,{estado:'enviada',metadata:{}})];t.orden_compra_items=[item('a',0,'CEM',10,100,0),item('a',1,'HIE',5,200,0)];
 t.movimientos_proveedor=[mov('f-a','factura',{neto:2000,iva:420,total:2420,vencimiento:iso(10),oc_id:'a',comprobante:'OC-7',provisoria:true,metadata:{ivaPct:21,importeIva21:420,importeIva105:0}})];}));
test('desde Inventario, «Ver proveedor» abre la página del proveedor',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('.inv-ver[data-codigo="CEM"]');await h.click([...document.querySelectorAll('.modal button')].find(b=>b.textContent.includes('Ver proveedor')));
 await new Promise(r=>setTimeout(r,50));assert.equal(abierto(),false);assert.match(txt('#content h1'),/Proveedor QA/);
},seed));
test('una compra vieja vinculada solo desde la orden igual muestra sus artículos y sus pagos',()=>withSystem(async h=>{
 await abrir(h);await factura(h,'f-a');assert.equal(document.querySelectorAll('#pf-items tbody tr').length,2);assert.match(txt('#pf-totales'),/Pagado\$ 1\.000Falta pagar\$ 1\.420/);
},data=>{seed(data);data.tables.movimientos_proveedor.find(m=>m.id==='f-a').oc_id=null;}));
test('sin permiso para ver importes, la ficha no muestra facturas ni saldos',()=>withSystem(async h=>{
 await abrir(h);assert.match(txt('#content h1'),/Proveedor QA/);assert.equal(document.getElementById('pv-facturas'),null);assert.equal(document.getElementById('pv-totales'),null);assert.equal(document.getElementById('pv-pagar'),null);assert.doesNotMatch(txt('#content'),/2\.420/);
},data=>{seed(data);const r=structuredClone(data.tables.roles.find(x=>x.id==='dueno'));r.id='sin_montos';r.acciones=r.acciones.filter(x=>!['verMontos','proveedoresPagos'].includes(x));data.tables.roles.push(r);data.profiles[0].rol_id=r.id;}));
