import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// 24/12/2026: reporte de IVA de compras completo y próximo vencimiento del proveedor con lo que falta pagar.
const iso=(n=0)=>{const d=new Date();d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');},hoy=iso();
export function base(data){
 const t=data.tables;t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];t.proveedores=[{id:'pv',nombre:'Cementos QA',cuit:'30-11111111-1',rubros:[],metadata:{}}];
 t.clientes=[{id:'cliente',nombre:'Cliente QA',limite_credito:0}];
 const oc=(n,estado)=>({id:'oc'+n,numero:n,proveedor_id:'pv',sucursal:'qa',fecha:hoy,estado,metadata:{pago:{modalidad:'Cuenta corriente',plazo:30}}});t.ordenes_compra=[oc(1,'recibida'),oc(2,'cancelada')];
 const m=(id,x)=>({id,proveedor_id:'pv',fecha:hoy,usuario:'QA',metadata:{},...x});
 t.movimientos_proveedor=[
  m('f1',{tipo:'factura',comprobante:'A 0001-1',neto:1000,iva:155,total:1155,vencimiento:iso(10),oc_id:'oc1',provisoria:false,metadata:{importeIva105:50,importeIva21:105}}),
  m('p1',{tipo:'pago',comprobante:'R1',total:400,medio:'Efectivo',oc_id:'oc1'}),
  m('f2',{tipo:'factura',comprobante:'OC-2',neto:100,iva:21,total:121,vencimiento:iso(5),oc_id:'oc2',provisoria:true,metadata:{importeIva105:0,importeIva21:21}}),
  m('n2',{tipo:'nota_credito',comprobante:'Anulación OC-2',total:121,oc_id:'oc2'}),
  m('f3',{tipo:'factura',comprobante:'A 0001-3',neto:500,iva:0,total:500,vencimiento:iso(-3),provisoria:false}),
  m('ini',{tipo:'factura',comprobante:'Deuda anterior',neto:9000,iva:0,total:9000,vencimiento:iso(60),provisoria:false,metadata:{saldoInicial:true}}),
 ];
 t.ventas=[{numero:1,cliente_id:'cliente',vendedor:'Propietario QA',sucursal:'qa',subtotal:1210,descuento:0,total:1210,descuento_pct:0,estado:'pagado',condicion:'contado',modalidad:'retiro',fecha:hoy,fecha_cobro:hoy,hora:'10:00',entrega:{tipo:'retiro'},medio_pago:'Efectivo',metadata:{}}];
 t.venta_items=[{id:'[1,0]',venta_numero:1,codigo:'P',nombre:'Cemento QA',cantidad:1,precio:1210,costo:100,orden:0,metadata:{ivaPct:21,ventaStock:true}}];
}
export const verIva=async h=>{await h.nav('reportes');const cat=[...document.querySelectorAll('button')].find(b=>/todos los reportes|catálogo/i.test(b.textContent));if(cat)await cat.onclick.call(cat,{target:cat,preventDefault(){}});const n=document.querySelector('[data-rep="c_iva"]');assert.ok(n,'reporte IVA Compras');await n.onclick.call(n,{target:n});};

test('IVA Compras: facturas, notas de crédito restando, totales y resumen contra ventas',()=>withSystem(async h=>{
 await verIva(h);const tabla=[...document.querySelectorAll('table')].find(t=>/CUIT/.test(t.textContent)),filas=[...tabla.querySelectorAll('tbody tr')].map(r=>[...r.cells].map(c=>c.textContent.replace(/\s/g,'')));
 assert.equal(filas.length,4,'la deuda anterior al sistema no es una compra');
 const f=x=>filas.find(r=>r[3].includes(x));assert.deepEqual(f('0001-1').slice(1),['CementosQA','30-11111111-1','A0001-1','$1.000','$50','$105','$1.155']);
 assert.match(f('OC-2·')[3],/Aconfirmar/);assert.match(f('Anulación')[7],/-.*121/);assert.match(f('Anulación')[6],/-.*21/);
 assert.match(tabla.querySelector('tfoot').textContent.replace(/\s/g,''),/Total\$1\.500\$50\$105\$1\.655/);
 const r=document.querySelector('[data-toba-resumen]').textContent.replace(/\s/g,'');assert.match(r,/IVAdeventas\$210/);assert.match(r,/IVAdecompras\$155/);assert.match(r,/Diferencia\$55/);assert.match(document.body.textContent,/no una liquidación/);
},base));

test('proveedor: el próximo vencimiento dice cuánto falta y si hay pago parcial',()=>withSystem(async h=>{
 await h.nav('proveedores');await h.click('.prov-ver');const k=document.querySelector('#pv-totales').lastElementChild.textContent.replace(/\s+/g,' ');
 assert.match(k,/faltan \$\s?755 de \$\s?1\.155/);assert.match(k,/pago parcial/);assert.match(h.$('#pv-facturas').textContent,/Vencida hace 3 días/);
},base));
test('proveedor: factura vencida con una parte paga',()=>withSystem(async h=>{
 await h.nav('proveedores');await h.click('.prov-ver');assert.match(h.$('#pv-facturas').textContent,/Vencida hace 3 días · pago parcial/);
 const k=document.querySelector('#pv-totales').lastElementChild.textContent.replace(/\s+/g,' ');assert.match(k,/faltan \$\s?300 de \$\s?500/);assert.match(k,/Vencida · pago parcial/);
},data=>{base(data);const t=data.tables;t.movimientos_proveedor=t.movimientos_proveedor.filter(x=>x.id==='f3').concat({id:'p3',proveedor_id:'pv',fecha:hoy,tipo:'pago',comprobante:'R3',total:200,medio:'Efectivo',usuario:'QA',metadata:{}});}));
