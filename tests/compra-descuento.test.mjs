import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// 23/12/2026: descuento por pagar la compra a tiempo (5% a 10 días). Se concede al pagar; vencido el plazo se debe el total.
const iso=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const dmy=n=>iso(n).split('-').reverse().join('/');
const seed=(dias=0,pago={},movs=[],llego=dias)=>data=>{const t=data.tables;t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];t.categorias=[{nombre:'Materiales'}];
 t.productos=[{codigo:'A',nombre:'Producto A',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',publicado:false,por_encargo:false,metadata:{ivaPct:21}}];
 t.stock_sucursal=[{id:'["A","qa"]',producto_codigo:'A',sucursal:'qa',cantidad:0}];
 t.proveedores=[{id:'prov',nombre:'Proveedor QA',rubros:[],modalidades:['Transferencia','Efectivo'],plazo_dias:30,activo:true}];
 t.producto_proveedores=[{id:'rel-A',producto_codigo:'A',proveedor_id:'prov',costo:1000,principal:true}];
 if(dias===null)return;
 t.ordenes_compra=[{id:'oc',numero:7,proveedor_id:'prov',sucursal:'qa',fecha:iso(-dias),estado:llego===null?'enviada':'recibida',factura_id:'f',pago:{modalidad:'Transferencia',plazoDias:30,ivaBoleta:true,ivaPct:0,descuento:{pct:5,dias:10},...pago}}];
 t.orden_compra_items=[{id:'["oc",0]',orden_compra_id:'oc',orden:0,codigo:'A',nombre:'Producto A',cantidad:10,cantidad_recibida:llego===null?0:10,costo_unitario:1000,metadata:{ivaPct:0}}];
 if(llego!==null)t.movimientos_stock=[{id:'ms',codigo:'A',tipo:'ingreso',cantidad:10,sucursal:'qa',usuario:'QA',observacion:'Recepción OC-7',fecha:iso(-llego),hora:'10:00'}];
 t.movimientos_proveedor=[{id:'f',proveedor_id:'prov',tipo:'factura',fecha:iso(-dias),neto:10000,iva:0,total:10000,vencimiento:iso(30-dias),oc_id:'oc',comprobante:'OC-7',provisoria:true,detalle:'OC-7',metadata:{ivaPct:0}},...movs];};
const boton=txt=>[...document.querySelectorAll('.modal button')].find(b=>b.textContent.includes(txt));
const movs=(h,tipo)=>h.data.tables.movimientos_proveedor.filter(m=>m.tipo===tipo);
const txt=e=>e.textContent.replace(/\u00a0/g,' ');
const abrir=async h=>{await h.nav('compras');await h.change('#oc-filtro','recibida');await h.click('.oc-ver');};
const pagar=async h=>{await abrir(h);await h.click(boton('Registrar pago'));};
const saldo=h=>h.data.tables.movimientos_proveedor.reduce((a,m)=>a+(['factura','reverso_pago'].includes(m.tipo)?m.total:-m.total),0);

test('se carga en la compra y muestra hasta cuándo vale y cuánto se pagaría',()=>withSystem(async h=>{
 await h.nav('compras');await h.click('#oc-nueva');await h.change('#oc-proveedor','prov');await h.change('#oc-producto','A');
 await h.change('#plan-desc','5');assert.match(txt(h.$('#plan-desc-ayuda')),/dentro de los 10 días de recibida la mercadería.*9\.500 en lugar de \$ 10\.000/);
 const ll=h.$('#oc-llego');ll.checked=true;await ll.onchange.call(ll,{target:ll});assert.match(txt(h.$('#plan-desc-ayuda')),new RegExp('hasta el '+dmy(10)));
 const l2=h.$('#oc-llego');l2.checked=false;await l2.onchange.call(l2,{target:l2});
 await h.click('#oc-confirmar');assert.deepEqual(h.data.tables.ordenes_compra[0].pago.descuento,{pct:5,dias:10});assert.equal(saldo(h),10000);
},seed(null)));
test('el último día del plazo, pagar todo aplica el descuento y la compra queda saldada',()=>withSystem(async h=>{
 await pagar(h);assert.equal(Number(h.$('#pp-monto').value),9500);await h.click('#pp-ok');
 const p=movs(h,'pago')[0],n=movs(h,'nota_credito')[0];assert.equal(p.total,9500);assert.equal(n.total,500);assert.equal(n.oc_id,'oc');assert.equal(n.metadata.descuentoPagoId,p.id);
 assert.equal(h.commits.at(-1).operation,'provider.pay');assert.equal(saldo(h),0);assert.match(txt(h.$('.modal')),/Pagada/);assert.match(txt(h.$('#oc-descuento')),/Se aplicó/);
 // Anular el pago devuelve la deuda completa y el descuento vuelve a estar disponible.
 await h.close();await h.nav('proveedores');await h.click('.prov-ver');await h.click('.pp-anular');h.$('#an-motivo').value='Cargado por error';await h.click('#an-ok');
 for(let i=0;i<20&&!movs(h,'reverso_pago').length;i++){const si=document.querySelector('#confirm-ok,.confirm-ok,[data-confirm="ok"]');if(si)await h.click(si);await new Promise(r=>setTimeout(r,20));}
 const r=movs(h,'reverso_pago')[0];assert.equal(r.total,10000);assert.equal(r.metadata.descuentoAnulado,500);assert.equal(saldo(h),10000);
 await h.close();await pagar(h);assert.equal(Number(h.$('#pp-monto').value),9500);
},seed(10)));
test('vencido el plazo no hay descuento: se debe el total',()=>withSystem(async h=>{
 await abrir(h);assert.match(txt(h.$('#oc-descuento')),/venció/);
 await h.click(boton('Registrar pago'));assert.equal(document.getElementById('pp-descuento'),null);assert.equal(Number(h.$('#pp-monto').value),10000);
 h.$('#pp-monto').value='9500';await h.click('#pp-ok');assert.equal(movs(h,'nota_credito').length,0);assert.equal(saldo(h),500);
},seed(11)));
test('un pago parcial no toma el descuento, pero completar en término sí',()=>withSystem(async h=>{
 await pagar(h);h.$('#pp-monto').value='4000';await h.click('#pp-ok');assert.equal(movs(h,'nota_credito').length,0);assert.equal(saldo(h),6000);
 await h.click(boton('Registrar pago'));assert.equal(Number(h.$('#pp-monto').value),5500);await h.click('#pp-ok');assert.equal(movs(h,'nota_credito')[0].total,500);assert.equal(saldo(h),0);
},seed(2)));
test('con cuotas se propone la cuota y se puede pagar todo con descuento',()=>withSystem(async h=>{
 await pagar(h);assert.equal(Number(h.$('#pp-monto').value),5000);await h.click('#pp-todo');await h.click('#pp-ok');
 assert.equal(movs(h,'pago')[0].total,9500);assert.equal(saldo(h),0);
},seed(0,{cuotas:[{monto:5000,vencimiento:dmy(30)},{monto:5000,vencimiento:dmy(60)}]})));
test('el calendario avisa el descuento y su botón paga con él',()=>withSystem(async h=>{
 await h.nav('proveedores');await h.click('[data-pvtab2="calendario"]');assert.match(txt(h.$('#content')),new RegExp('5% menos pagando toda la compra hasta el '+dmy(9)));
 await h.click([...document.querySelectorAll('#content button')].find(b=>b.textContent.trim()==='Pagar'));assert.equal(Number(h.$('#pp-monto').value),9500);
},seed(1)));
test('una compra con dos facturas y descuento usado no achica la deuda de otras facturas',()=>withSystem(async h=>{
 await h.nav('proveedores');await h.click('[data-pvtab2="calendario"]');const t=txt(h.$('#content'));assert.match(t,/OTRA/);assert.match(t,/\$ 700/);assert.doesNotMatch(t,/OC-7/);
},seed(1,{},[{id:'f2',proveedor_id:'prov',tipo:'factura',fecha:iso(-1),neto:10000,iva:0,total:10000,vencimiento:iso(29),oc_id:'oc',comprobante:'A 1',detalle:''},
 {id:'p',proveedor_id:'prov',tipo:'pago',fecha:iso(0),total:19000,comprobante:'OP',medio:'Transferencia',oc_id:'oc'},{id:'n',proveedor_id:'prov',tipo:'nota_credito',fecha:iso(0),total:1000,oc_id:'oc',metadata:{descuentoPagoId:'p'}},
 {id:'o',proveedor_id:'prov',tipo:'factura',fecha:iso(-5),neto:700,iva:0,total:700,vencimiento:iso(20),comprobante:'OTRA',detalle:''}])));
// 24/12/2026: el plazo corre desde que llega toda la mercadería, no desde la compra.
test('una compra vieja que todavía no llegó conserva el descuento; el plazo empieza al recibirla',()=>withSystem(async h=>{
 await h.nav('compras');await h.click('.oc-ver');assert.match(txt(h.$('#oc-descuento')),/dentro de los 10 días de recibida la mercadería/);
 await h.click(boton('Registrar pago'));assert.equal(Number(h.$('#pp-monto').value),9500);
},seed(60,{},[],null)));
test('comprada hace 60 días y recibida hace 9: vence mañana; recibida hace 11: venció',async()=>{
 await withSystem(async h=>{await h.nav('compras');await h.change('#oc-filtro','recibida');await h.click('.oc-ver');assert.match(txt(h.$('#oc-descuento')),new RegExp('hasta el '+dmy(1)));},seed(60,{},[],9));
 await withSystem(async h=>{await h.nav('compras');await h.change('#oc-filtro','recibida');await h.click('.oc-ver');assert.match(txt(h.$('#oc-descuento')),/venció/);},seed(60,{},[],11));
});
