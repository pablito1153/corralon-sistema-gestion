import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';

// 28/12/2026: el pago a un proveedor se carga por monto y cubre primero la factura que vence antes; queda guardado qué cubrió.
const {allocatePayment}=createTsLoader()(root+'/packages/shared/src/provider-allocation.ts');
const iso=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const dmy=n=>iso(n).split('-').reverse().join('/');
const plano=s=>s.replace(/\u00a0/g,' ').replace(/\s+/g,' ');
const txt=s=>{const e=document.querySelector(s);assert.ok(e,s);return plano(e.textContent);};
const fila=(facturaId,vencimiento,pendiente,ocId=null)=>({facturaId,ocId,comprobante:facturaId,detalle:'',vencimiento,pendiente});
const mov=(id,tipo,x)=>({id,proveedor_id:'prov',tipo,fecha:iso(-20),usuario:'QA',detalle:'',...x});
const fac=(id,vence,total,x={})=>mov(id,'factura',{neto:total,iva:0,total,vencimiento:vence===null?null:iso(vence),comprobante:id,...x});
const oc=(x={})=>({id:'oc',numero:7,proveedor_id:'prov',sucursal:'qa',fecha:iso(-10),estado:'enviada',factura_id:'OC-7',pago:{modalidad:'Transferencia',plazoDias:30,ivaBoleta:true,ivaPct:0},...x});
const seed=(movs,x={})=>data=>{const t=data.tables;t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];t.categorias=[{nombre:'Materiales'}];
 t.productos=[{codigo:'A',nombre:'Producto A',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',publicado:false,por_encargo:false,metadata:{ivaPct:0}}];
 t.stock_sucursal=[{id:'["A","qa"]',producto_codigo:'A',sucursal:'qa',cantidad:0}];
 t.proveedores=[{id:'prov',nombre:'Proveedor QA',rubros:[],modalidades:['Transferencia'],plazo_dias:30,activo:true}];
 t.producto_proveedores=[{id:'rel-A',producto_codigo:'A',proveedor_id:'prov',costo:1000,principal:true}];
 t.movimientos_proveedor=movs;Object.assign(t,x);};
const compra=(x={},recibida=0)=>({ordenes_compra:[oc(x)],orden_compra_items:[{id:'["oc",0]',orden_compra_id:'oc',orden:0,codigo:'A',nombre:'Producto A',cantidad:10,cantidad_recibida:recibida,costo_unitario:10000,metadata:{ivaPct:0}}]});
const facOc=(vence=5,x={})=>fac('OC-7',vence,100000,{oc_id:'oc',provisoria:true,metadata:{ivaPct:0},...x});
// B se emitió antes que A pero vence después: el orden viejo (por emisión) y el nuevo (por vencimiento) dan distinto.
const dos=()=>[fac('B',20,100000,{fecha:iso(-30)}),fac('A',5,100000)];
const pagos=h=>h.data.tables.movimientos_proveedor.filter(m=>m.tipo==='pago');
const aplica=p=>(p.metadata?.aplicaciones||[]).map(a=>[a.facturaId,a.monto]);
const ficha=async h=>{await h.nav('proveedores');await h.click('.prov-ver[data-pvid="prov"]');};
const monto=(h,v)=>{const e=h.$('#pp-monto');e.value=String(v);e.dispatchEvent(new window.Event('input',{bubbles:true}));};
const tilde=async(h,id,on)=>{const e=h.$('[data-pp-factura="'+id+'"]');e.checked=on;await e.onchange.call(e,{target:e});};
const marcada=id=>document.querySelector('[data-pp-factura="'+id+'"]').checked;
const filaPago=id=>plano(document.querySelector('[data-pp-factura="'+id+'"]').closest('tr').textContent);
const filaFactura=id=>plano(document.querySelector('#pv-facturas [data-factura="'+id+'"]').closest('tr').textContent);
const abierto=()=>!!document.querySelector('.modal-overlay.open');
const boton=t=>[...document.querySelectorAll('.modal button')].find(b=>b.textContent.includes(t));
const anular=async h=>{await h.click('.pp-anular');h.$('#an-motivo').value='Cargado por error';await h.click('#an-ok');
 for(let i=0;i<20&&!h.data.tables.movimientos_proveedor.some(m=>m.tipo==='reverso_pago');i++){const si=document.querySelector('#confirm-ok,.confirm-ok,[data-confirm="ok"]');if(si)await h.click(si);await new Promise(r=>setTimeout(r,20));}};

test('reparte por vencimiento: lo que vence antes se cubre primero y lo que no tiene fecha, al final',()=>{
 const r=allocatePayment([fila('B','20/01/2027',100000),fila('A','05/01/2027',100000)],120000);
 assert.deepEqual(r.rows.map(x=>[x.facturaId,x.cubre,x.queda]),[['A',100000,0],['B',20000,80000]]);assert.equal(r.sobra,0);
 assert.deepEqual(r.aplicaciones,[{facturaId:'A',ocId:null,monto:100000},{facturaId:'B',ocId:null,monto:20000}]);
 assert.deepEqual(allocatePayment([fila('S','',10),fila('C','31/12/2026',10),fila('D','01/01/2027',10)],15).rows.map(x=>[x.facturaId,x.cubre]),[['C',10],['D',5],['S',0]]);
 assert.equal(allocatePayment([fila('A','05/01/2027',100)],150.55).sobra,50.55);
 assert.deepEqual(allocatePayment([fila('A','05/01/2027',0.1),fila('B','06/01/2027',0.2)],0.3).rows.map(x=>x.queda),[0,0]);
});
test('las cuotas entran por su vencimiento y la entrega nunca queda detrás de sus cuotas',()=>{
 const r=allocatePayment([fila('O','',50,'oc'),fila('O','10/01/2027',50,'oc'),fila('O','10/03/2027',50,'oc'),fila('A','01/02/2027',30)],145);
 assert.deepEqual(r.rows.map(x=>[x.facturaId,x.vencimiento,x.cubre]),[['O','',50],['O','10/01/2027',50],['A','01/02/2027',30],['O','10/03/2027',15]]);
 assert.deepEqual(r.aplicaciones,[{facturaId:'O',ocId:'oc',monto:115},{facturaId:'A',ocId:null,monto:30}]);
});
test('se deben dos facturas de $100.000, se pagan $120.000: muestra el reparto antes y lo deja registrado',()=>withSystem(async h=>{
 await ficha(h);await h.click('#pv-pagar');monto(h,120000);
 assert.match(filaPago('A'),/\$ 100\.000.*Queda pagada/);assert.match(filaPago('B'),/\$ 20\.000.*\$ 80\.000/);
 await h.click('#pp-ok');assert.equal(pagos(h).length,1);assert.equal(pagos(h)[0].total,120000);assert.deepEqual(aplica(pagos(h)[0]),[['A',100000],['B',20000]]);
 assert.match(filaFactura('A'),/Pagada/);assert.match(filaFactura('B'),/80\.000.*Pago parcial/);
 assert.match(txt('#pv-movimientos'),/Cubrió A \$ 100\.000 · B \$ 20\.000/);
 await h.click('#pv-facturas [data-factura="B"]');assert.match(txt('#pf-pagos'),/OP-0001.*Parte de un pago de \$ 120\.000.*\$ 20\.000/);assert.match(txt('#pf-totales'),/Pagado\$ 20\.000Falta pagar\$ 80\.000/);
},seed(dos())));
test('cargar después una factura que vence antes no mueve lo ya pagado',()=>withSystem(async h=>{
 await ficha(h);assert.match(filaFactura('A'),/Pagada/);assert.match(filaFactura('B'),/80\.000/);assert.match(filaFactura('N'),/50\.000/);assert.doesNotMatch(filaFactura('N'),/parcial|Pagada/);
},seed([...dos(),fac('N',1,50000,{fecha:iso(-60)}),mov('p','pago',{total:120000,medio:'Transferencia',comprobante:'OP-0001',metadata:{aplicaciones:[{facturaId:'A',ocId:null,monto:100000},{facturaId:'B',ocId:null,monto:20000}]}})])));
test('los pagos generales anteriores conservan su reparto: la más vieja primero',()=>withSystem(async h=>{
 await ficha(h);assert.match(filaFactura('B'),/Pagada/);assert.match(filaFactura('A'),/80\.000/);
},seed([...dos(),mov('p','pago',{total:120000,medio:'Transferencia',comprobante:'OP-0001'})])));
test('se elige entre qué facturas repartir; el monto acompaña lo marcado y no cubre lo que se sacó',()=>withSystem(async h=>{
 await ficha(h);await h.click('#pv-pagar');assert.equal(Number(h.$('#pp-monto').value),200000);assert.ok(marcada('A')&&marcada('B'));
 await tilde(h,'A',false);assert.equal(Number(h.$('#pp-monto').value),100000);
 monto(h,120000);assert.match(txt('#pp-reparto'),/Sobran \$ 20\.000/);await h.click('#pp-ok');assert.equal(pagos(h).length,0);assert.match(txt('#form-error'),/Sobran \$ 20\.000.*marcá otra factura o bajá el monto/i);
 monto(h,30000);await tilde(h,'A',true);assert.equal(Number(h.$('#pp-monto').value),30000);await tilde(h,'A',false);
 await h.click('#pp-ok');assert.deepEqual(aplica(pagos(h)[0]),[['B',30000]]);assert.match(filaFactura('A'),/A pagar|100\.000/);
},seed(dos())));
test('pagar más que toda la deuda pide confirmar y la diferencia queda a favor',()=>withSystem(async h=>{
 await ficha(h);await h.click('#pv-pagar');monto(h,250000);assert.match(txt('#pp-reparto'),/\$ 50\.000.*a favor/);await h.click('#pp-ok');
 assert.equal(h.commits.at(-1).operation_context.sobrepagoConfirmado,true);assert.deepEqual(aplica(pagos(h)[0]),[['A',100000],['B',100000]]);assert.match(txt('#pv-totales'),/Saldo a favor\$ 50\.000/);
},seed(dos())));
test('anular el pago devuelve la deuda a las mismas facturas',()=>withSystem(async h=>{
 await ficha(h);await h.click('#pv-pagar');monto(h,120000);await h.click('#pp-ok');await anular(h);await h.close();await ficha(h);
 assert.doesNotMatch(filaFactura('A'),/Pagada|parcial/);assert.doesNotMatch(filaFactura('B'),/Pagada|parcial/);assert.match(txt('#pv-totales'),/Saldo a pagar\$ 200\.000/);
},seed(dos())));
test('desde una factura puntual se paga esa, aunque otra venza antes; también desde el calendario',()=>withSystem(async h=>{
 await ficha(h);await h.click('#pv-facturas [data-factura="B"]');await h.click('#pf-pagar');assert.equal(marcada('A'),false);assert.equal(Number(h.$('#pp-monto').value),100000);monto(h,40000);await h.click('#pp-ok');
 assert.deepEqual(aplica(pagos(h)[0]),[['B',40000]]);assert.match(txt('#pf-totales'),/Falta pagar\$ 60\.000/);
 await h.nav('proveedores');await h.click('[data-pvtab2="calendario"]');const tr=[...document.querySelectorAll('#content tr')].find(x=>x.textContent.includes('Factura B'));await h.click(tr.querySelector('.btn-primary'));
 assert.equal(Number(h.$('#pp-monto').value),60000);assert.equal(marcada('B'),true);assert.equal(marcada('A'),false);
},seed(dos())));
test('un pago general se ve en la orden de compra, y anulado deja de contar',()=>withSystem(async h=>{
 await ficha(h);await h.click('#pv-pagar');monto(h,60000);assert.match(filaPago('OC-7'),/60\.000/);await h.click('#pp-ok');assert.equal(pagos(h)[0].oc_id,null);
 await h.nav('compras');await h.click('.oc-ver');assert.match(txt('.modal'),/Pagado\$ 60\.000.*Saldo\$ 40\.000/);assert.match(txt('#oc-pagos'),/Transferencia · \$ 60\.000/);
 await h.click(boton('Registrar pago'));assert.equal(Number(h.$('#pp-monto').value),40000);assert.equal(document.getElementById('pp-reparto'),null);await h.close();
 await ficha(h);await anular(h);await h.close();await h.nav('compras');await h.click('.oc-ver');assert.match(txt('.modal'),/Pagado\$ 0.*Saldo\$ 100\.000/);
},seed([facOc()],compra())));
test('si la orden se cancela, lo que se había cubierto queda a cuenta y cubre otra factura',()=>withSystem(async h=>{
 await h.nav('compras');await h.click('.oc-ver');await h.click(boton('Cancelar orden'));
 for(let i=0;i<20&&!h.data.tables.movimientos_proveedor.some(m=>m.tipo==='nota_credito');i++){const si=document.querySelector('#confirm-ok,.confirm-ok,[data-confirm="ok"]');if(si)await h.click(si);await new Promise(r=>setTimeout(r,20));}
 assert.equal(h.data.tables.movimientos_proveedor.find(m=>m.tipo==='nota_credito').total,100000);
 await ficha(h);assert.match(txt('#pv-totales'),/Saldo a pagar\$ 40\.000/);assert.match(filaFactura('A'),/40\.000.*Pago parcial/);
},seed([facOc(),fac('A',30,100000),mov('p','pago',{total:60000,medio:'Transferencia',comprobante:'OP-0001',metadata:{aplicaciones:[{facturaId:'OC-7',ocId:'oc',monto:60000}]}})],compra())));
test('si la compra se recibe en partes, lo cubierto sigue en esa compra',()=>withSystem(async h=>{
 await ficha(h);assert.match(filaFactura('A 1'),/Pagada/);assert.match(filaFactura('OC-7'),/20\.000.*Pago parcial/);assert.doesNotMatch(filaFactura('A'),/parcial|Pagada/);
},seed([{...facOc(),id:'A 1',comprobante:'A 1',neto:40000,total:40000,provisoria:false},{...facOc(),id:'OC-7',neto:60000,total:60000},fac('A',1,100000,{fecha:iso(-60)}),
 mov('p','pago',{total:80000,medio:'Transferencia',comprobante:'OP-0001',metadata:{aplicaciones:[{facturaId:'A 1',ocId:'oc',monto:80000}]}})],compra({factura_id:'OC-7'},4))));
test('avisa si cubre una compra con descuento por pago a tiempo, y después ya no lo ofrece',()=>withSystem(async h=>{
 await ficha(h);await h.click('#pv-pagar');assert.match(txt('#pp-reparto'),/OC-7.*5%.*se pierde/i);await tilde(h,'OC-7',false);assert.doesNotMatch(txt('#pp-reparto'),/se pierde/i);
 await tilde(h,'OC-7',true);monto(h,60000);await h.click('#pp-ok');await h.nav('compras');await h.click('.oc-ver');await h.click(boton('Registrar pago'));
 assert.equal(document.getElementById('pp-descuento'),null);assert.equal(Number(h.$('#pp-monto').value),40000);
},seed([facOc(),fac('A',30,100000)],compra({pago:{modalidad:'Transferencia',plazoDias:30,ivaBoleta:true,ivaPct:0,descuento:{pct:5,dias:10}}}))));
test('un cheque endosado o propio cargado desde Cheques también cubre lo que vence antes',()=>withSystem(async h=>{
 await h.nav('cheques');await h.click('[data-chtab="propios"]');await h.click([...document.querySelectorAll('#content button')].find(b=>/Emitir cheque propio/.test(b.textContent)));
 h.$('#cp-monto-ch').value='120000';h.$('#cp-num').value='555';h.$('#cp-banco').value='Banco QA';await h.click('#cp-ok');
 assert.deepEqual(aplica(pagos(h)[0]),[['A',100000],['B',20000]]);
},seed(dos())));
test('el cheque de terceros reparte su importe entre lo marcado',()=>withSystem(async h=>{
 await ficha(h);await h.click('#pv-pagar');await h.change('#pp-medio','Endosar cheque de terceros');assert.match(filaPago('A'),/\$ 70\.000.*\$ 30\.000/);await tilde(h,'A',false);assert.match(filaPago('B'),/\$ 70\.000/);
 await h.click('#pp-ok');assert.deepEqual(aplica(pagos(h)[0]),[['B',70000]]);assert.equal(pagos(h)[0].total,70000);
},seed(dos(),{cheques:[{id:'ch',tipo:'tercero',numero:'9001',banco:'Banco',librador:'X',monto:70000,estado:'en_cartera',sucursal:'qa',origen:'Venta',fecha_emision:iso(0),fecha_cobro:iso(10),historial:[],metadata:{}}]})));
