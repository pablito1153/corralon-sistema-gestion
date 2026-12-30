import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const wait=()=>new Promise(r=>setTimeout(r,20));
const lastChanges=(h,table)=>h.commits.map(c=>c.changes[table]).filter(Boolean).at(-1);
const byText=(selector,text)=>[...document.querySelectorAll(selector)].find(e=>e.textContent.includes(text));

function comboSale(data){const t=data.tables;t.sucursales=[{id:'a',nombre:'Central',activa:true}];t.clientes=[{id:'c',nombre:'Cliente QA',limite_credito:0}];
 t.productos=[{codigo:'CEM',nombre:'Cemento QA',categoria:'Materiales',unidad:'Bolsa',costo:100,estado:'activo'},{codigo:'LAD',nombre:'Ladrillo QA',categoria:'Materiales',unidad:'Unidad',costo:10,estado:'activo'}];
 t.ventas=[{numero:5,cliente_id:'c',sucursal:'a',subtotal:1000,descuento:0,total:1000,entrega:{tipo:'retiro'},fecha:today(),fecha_cobro:today(),estado:'pagado',modalidad:'retiro'}];
 t.venta_items=[{id:'[5,0]',venta_numero:5,orden:0,codigo:'',nombre:'Kit QA',cantidad:2,precio:500,es_combo:true,componentes:[{codigo:'CEM',cantidad:1},{codigo:'LAD',cantidad:50}]}];
 t.entregas=[{id:'e1',pedido_numero:5,cliente_id:'c',sucursal:'a',estado:'listo_despacho',fecha_prevista:today(),historial:[],metadata:{tipo:'inmediata'}}];
 t.entrega_items=[{id:'["e1",0]',entrega_id:'e1',orden:0,codigo:'',nombre:'Kit QA',cantidad:2,metadata:{esCombo:true,componentes:[{codigo:'CEM',cantidad:1},{codigo:'LAD',cantidad:50}]}}];}
test('el remito y Despacho detallan los materiales de cada combo',()=>withSystem(async h=>{
 await h.nav('comprobantes');await h.click(byText('#content .tab-btn','Remitos'));await wait();
 await h.click(byText('#content button','Ver / imprimir'));await wait();
 assert.match(h.$('.print-doc').textContent,/Incluye: 2 × Cemento QA, 100 × Ladrillo QA/);
 await h.nav('mostrador');await wait();
 assert.match(document.getElementById('content').textContent,/Kit QA \(2 × Cemento QA, 100 × Ladrillo QA\)/);
},comboSale));

function purchase(data){const t=data.tables;t.sucursales=[{id:'a',nombre:'Central',activa:true}];t.proveedores=[{id:'prov',nombre:'Proveedor QA',rubros:[],modalidades:['Cuenta corriente'],plazo_dias:15}];
 t.productos=[{codigo:'P',nombre:'Artículo QA',categoria:'Materiales',unidad:'Unidad',costo:100,estado:'activo',metadata:{ivaPct:21}}];t.stock_sucursal=[{id:'["P","a"]',producto_codigo:'P',sucursal:'a',cantidad:0}];
 t.ordenes_compra=[{id:'oc',numero:7,proveedor_id:'prov',sucursal:'a',fecha:today(),estado:'enviada',factura_id:'pm1',pago:{modalidad:'Cuenta corriente',plazoDias:15,ivaPorProducto:true,ivaPct:21,flete:40}}];
 t.orden_compra_items=[{id:'["oc",0]',orden_compra_id:'oc',codigo:'P',nombre:'Artículo QA',cantidad:20,cantidad_recibida:0,costo_unitario:100,metadata:{ivaPct:21}}];
 t.movimientos_proveedor=[{id:'pm1',proveedor_id:'prov',tipo:'factura',fecha:today(),neto:2000,iva:420,total:2420,vencimiento:today(),oc_id:'oc',provisoria:true,detalle:'OC-7',metadata:{importeIva21:420,importeIva105:0}}];}
test('una recepción parcial con factura confirma solo lo recibido y registra el costo en el stock',()=>withSystem(async h=>{
 await h.nav('compras');await h.click(byText('#content button','Ver'));await wait();
 await h.click(byText('#modal-foot button','Registrar recepción'));await wait();
 h.$('#oc-rec-fac').value='A 0001-00000123';h.$('.oc-recibir').value='15';
 await h.click('#oc-confirmar-recepcion');await wait();
 const facturas=lastChanges(h,'movimientos_proveedor').upsert;
 const confirmada=facturas.find(f=>f.id==='pm1'),resto=facturas.find(f=>f.id!=='pm1');
 assert.equal(confirmada.provisoria,false);assert.equal(Number(confirmada.total),1815);assert.equal(confirmada.comprobante,'A 0001-00000123');
 assert.equal(resto.provisoria,true);assert.equal(Number(resto.total),605);assert.equal(resto.oc_id,'oc');
 const ingreso=lastChanges(h,'movimientos_stock').upsert.find(m=>m.tipo==='ingreso');
 assert.equal(Number(ingreso.costo_unit),102);
},purchase));

test('si la transferencia de una venta no impactó, el importe pasa a la cuenta del cliente',()=>withSystem(async h=>{
 await h.nav('cajadiaria');await h.click('[data-ctab="transferencias"]');await wait();
 await h.click('.trf-rechazar');{const q=document.querySelector('.trf-que[value="deuda"]');q.checked=true;await q.onchange.call(q,{target:q});await h.click('#trf-que-ok');}document.getElementById('trf-motivo').value='El banco informó que no llegó';await h.click('#trf-ok');await wait();
 const debt=lastChanges(h,'cuenta_corriente_movimientos').upsert;
 assert.equal(debt.length,1);assert.equal(debt[0].cliente_id,'c');assert.equal(debt[0].tipo,'venta');assert.equal(Number(debt[0].monto),1000);assert.equal(debt[0].comprobante,'#5');
 await h.nav('cuentascorrientes');await wait();
 assert.match(document.getElementById('content').textContent,/Cliente QA/);
},data=>{comboSale(data);data.tables.movimientos_caja=[{id:'mc1',pedido_numero:5,tipo:'venta',canal:'pos',sucursal:'a',medio_pago:'Transferencia',monto:1000,fecha:today(),hora:'10:00',usuario:'QA',acreditacion:'pendiente'}];}));

test('cuentas corrientes informan deuda y saldo a favor por separado',()=>withSystem(async h=>{
 await h.nav('cuentascorrientes');await wait();
 const text=document.getElementById('content').textContent.replace(/\s+/g,' ');
 assert.match(text,/Deuda de clientes ?\$ 5\.000/);assert.match(text,/Saldo a favor de clientes ?\$ 3\.000/);
},data=>{const t=data.tables;t.clientes=[{id:'d',nombre:'Deudor',limite_credito:10000},{id:'f',nombre:'A favor',limite_credito:10000}];
 t.cuenta_corriente_movimientos=[{id:'["d",0]',cliente_id:'d',orden:0,fecha:today(),tipo:'venta',monto:5000},{id:'["f",0]',cliente_id:'f',orden:0,fecha:today(),tipo:'pago',monto:3000}];}));

test('estadísticas valoran cada artículo con el descuento de su venta',()=>withSystem(async h=>{
 await h.nav('estadisticas');await wait();
 const text=document.getElementById('content').textContent.replace(/\s+/g,' ');
 assert.match(text,/Ticket promedio ?\$ 900/);assert.match(text,/Cemento QA ?\$ 900/);
},data=>{const t=data.tables;t.sucursales=[{id:'a',nombre:'Central',activa:true}];t.clientes=[{id:'c',nombre:'Cliente QA',limite_credito:0}];
 t.productos=[{codigo:'CEM',nombre:'Cemento QA',categoria:'Materiales',unidad:'Bolsa',costo:100,estado:'activo'}];
 t.ventas=[{numero:5,cliente_id:'c',sucursal:'a',subtotal:1000,descuento:100,total:900,entrega:{tipo:'retiro'},fecha:today(),fecha_cobro:today(),estado:'pagado',modalidad:'retiro'}];
 t.venta_items=[{id:'[5,0]',venta_numero:5,orden:0,codigo:'CEM',nombre:'Cemento QA',cantidad:10,precio:100}];}));

test('la documentación del vehículo se carga libre: nombre y vencimiento, agregando y quitando filas',()=>withSystem(async h=>{
 await h.nav('transporte');await h.click(byText('#content .tab-btn','Flota'));await wait();
 await h.click(byText('#content button','Agregar vehículo'));await wait();
 assert.equal(document.querySelectorAll('.ve-doc').length,1);assert.equal(h.raw('.vd-t'),'');
 h.$('#ve-n').value='Camión QA';h.$('#ve-dom').value='AA000AA';h.$('#ve-ma').value='Iveco';
 h.$('.vd-t').value='Habilitación municipal';h.enter('.vd-v','15112026');assert.equal(h.raw('.vd-v'),'15/11/2026');
 await h.click('#ve-doc-add');await wait();
 assert.equal(document.querySelectorAll('.ve-doc').length,2);assert.equal(h.$('#ve-ma').value,'Iveco');assert.equal(document.querySelectorAll('.vd-t')[0].value,'Habilitación municipal');
 document.querySelectorAll('.vd-t')[1].value='Borrar';await h.click(document.querySelectorAll('.vd-del')[1]);await wait();
 assert.equal(document.querySelectorAll('.ve-doc').length,1);
 await h.click('#ve-ok');await wait();
 const vehiculo=lastChanges(h,'vehiculos').upsert[0];
 assert.equal(vehiculo.nombre,'Camión QA');assert.equal(vehiculo.marca,'Iveco');assert.deepEqual(vehiculo.documentos,[{tipo:'Habilitación municipal',vencimiento:'15/11/2026'}]);
},data=>{data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];}));
