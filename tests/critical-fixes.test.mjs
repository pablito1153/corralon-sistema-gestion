import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';
const {inferBusinessOperation}=createTsLoader()(root+'/packages/shared/src/business-operations.ts');
const rows=(...r)=>({upsert:r,delete:[]});
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const wait=()=>new Promise(r=>setTimeout(r,20));
const lastChanges=(h,table)=>h.commits.map(c=>c.changes[table]).filter(Boolean).at(-1);

test('rechazar un cheque y volver a cargar la deuda del cliente es una gestión de cheque',()=>{
 const before={cheques:[{id:'ch1',estado:'depositado'}]};
 const changes={cheques:rows({id:'ch1',estado:'rechazado'}),cuenta_corriente_movimientos:rows({id:'["c",0]',cliente_id:'c',tipo:'venta',monto:100})};
 assert.equal(inferBusinessOperation(changes,before).name,'cheque.manage');
 assert.equal(inferBusinessOperation({cuenta_corriente_movimientos:rows({id:'["c",0]',tipo:'compensacion'})},{}).name,'account.compensate');
});

function quoteSeed(data){const t=data.tables;t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];t.clientes=[{id:'cliente',nombre:'Cliente QA',limite_credito:0}];
 t.productos=[{codigo:'QA',nombre:'Material QA',categoria:'Materiales',unidad:'Unidad',costo:10000,estado:'activo',por_encargo:false}];t.stock_sucursal=[{id:'["QA","qa"]',producto_codigo:'QA',sucursal:'qa',cantidad:20}];}
test('emitir la venta de un presupuesto abierto con "Modificar" lo convierte en la misma operación',()=>withSystem(async h=>{
 await h.nav('pos');await h.change('#pos-cliente','cliente');await h.click('.product-pick');await h.click('#pos-presupuesto');
 const numero=h.data.tables.presupuestos[0].numero;
 await h.nav('pos');await h.click([...document.querySelectorAll('#content button')].find(e=>e.textContent.includes('Presupuestos vigentes')));await wait();
 await h.click([...document.querySelectorAll('#modal-body button')].find(e=>e.textContent.includes('Modificar')));await wait();
 await h.click('#pos-submit');await wait();
 const quote=lastChanges(h,'presupuestos').upsert.find(r=>r.numero===numero);
 const sale=lastChanges(h,'ventas').upsert[0];
 assert.equal(quote.estado,'convertido');assert.equal(Number(quote.pedido_numero),Number(sale.numero));assert.equal(sale.metadata.presupuestoNumero,numero);
},quoteSeed));

test('una transferencia de pago a cuenta que no impactó vuelve a cargar la deuda del cliente',()=>withSystem(async h=>{
 await h.nav('cajadiaria');await h.click([...document.querySelectorAll('#content .tab-btn')].find(b=>b.textContent.includes('transferencias')));await wait();
 await h.click('.trf-rechazar');{const q=document.querySelector('.trf-que[value="deuda"]');q.checked=true;await q.onchange.call(q,{target:q});await h.click('#trf-que-ok');}document.getElementById('trf-motivo').value='El banco informó que no llegó';await h.click('#trf-ok');await wait();
 const debt=lastChanges(h,'cuenta_corriente_movimientos').upsert;
 assert.equal(debt.length,1);assert.equal(debt[0].cliente_id,'c');assert.equal(debt[0].tipo,'venta');assert.equal(Number(debt[0].monto),5000);
},data=>{const t=data.tables;t.sucursales=[{id:'a',nombre:'Central',activa:true}];t.clientes=[{id:'c',nombre:'Cliente QA',limite_credito:100000}];
 t.cuenta_corriente_movimientos=[{id:'["c",0]',cliente_id:'c',orden:0,fecha:today(),tipo:'venta',monto:20000,comprobante:'#1'},{id:'["c",1]',cliente_id:'c',orden:1,fecha:today(),tipo:'pago',monto:5000,comprobante:''}];
 t.movimientos_caja=[{id:'mc1',tipo:'cobro_cc',canal:'pos',sucursal:'a',medio_pago:'Transferencia',monto:5000,fecha:today(),hora:'10:00',usuario:'QA',acreditacion:'pendiente',metadata:{clienteId:'c'}}];}));

function purchaseSeed(data){const t=data.tables;t.sucursales=[{id:'a',nombre:'Central',activa:true}];t.proveedores=[{id:'prov',nombre:'Proveedor QA',rubros:[],modalidades:['Cuenta corriente'],plazo_dias:15}];
 t.productos=[{codigo:'P',nombre:'Artículo QA',categoria:'Materiales',unidad:'Unidad',costo:100,estado:'activo'}];t.stock_sucursal=[{id:'["P","a"]',producto_codigo:'P',sucursal:'a',cantidad:0}];
 t.ordenes_compra=[{id:'oc',numero:7,proveedor_id:'prov',sucursal:'a',fecha:today(),estado:'enviada',factura_id:'pm1',pago:{modalidad:'Cuenta corriente',plazoDias:15,ivaPorProducto:true,ivaPct:21}}];
 t.orden_compra_items=[{id:'["oc",0]',orden_compra_id:'oc',codigo:'P',nombre:'Artículo QA',cantidad:2,cantidad_recibida:0,costo_unitario:100}];
 t.movimientos_proveedor=[{id:'pm1',proveedor_id:'prov',tipo:'factura',fecha:today(),neto:200,iva:42,total:242,vencimiento:today(),oc_id:'oc',provisoria:true,detalle:'OC-7'}];}
test('cancelar una orden de compra anula su factura a confirmar con una nota de crédito',()=>withSystem(async h=>{
 await h.nav('compras');await h.click([...document.querySelectorAll('#content button')].find(b=>b.textContent.trim()==='Ver'));await wait();
 await h.click([...document.querySelectorAll('#modal-foot button')].find(b=>b.textContent.includes('Cancelar orden')));await wait();
 const moves=lastChanges(h,'movimientos_proveedor');
 assert.deepEqual(moves.delete,[]);assert.equal(moves.upsert.length,1);
 assert.equal(moves.upsert[0].tipo,'nota_credito');assert.equal(Number(moves.upsert[0].total),242);assert.equal(moves.upsert[0].oc_id,'oc');
 await h.nav('proveedores');await h.click([...document.querySelectorAll('#content .tab-btn')].find(b=>b.textContent.includes('Calendario')));await wait();
 assert.doesNotMatch(document.getElementById('content').textContent,/OC-7/);
},purchaseSeed));

test('los vencimientos de licencia y de documentación de flota completan y validan la fecha',()=>withSystem(async h=>{
 await h.nav('personal');await h.click([...document.querySelectorAll('#content .tab-btn')].find(b=>b.textContent.includes('Empleados')));await wait();
 await h.click([...document.querySelectorAll('#content button')].find(b=>b.textContent.includes('+ Nuevo')));await wait();
 h.enter('#em-lic','15112026');assert.equal(h.raw('#em-lic'),'15/11/2026');
 h.$('#em-nombre').value='Chofer QA';h.$('#em-lic').value='15112026';
 await h.click('#em-ok');assert.equal(h.commits.length,0);assert.match(document.getElementById('toast-wrap').textContent,/vencimientos de licencia/);
},data=>{data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];}));
