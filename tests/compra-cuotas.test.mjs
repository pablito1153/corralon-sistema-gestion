import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';

// 23/12/2026: una compra se puede pagar con una entrega al recibir y el resto en cuotas, cada una con su importe y vencimiento.
const {splitInstallments,planSchedule}=createTsLoader()(root+'/packages/shared/src/purchase-plan.ts');
const iso=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const dmy=n=>iso(n).split('-').reverse().join('/');
const seed=data=>{const t=data.tables;t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];t.categorias=[{nombre:'Materiales'}];
 t.productos=[{codigo:'A',nombre:'Producto A',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',publicado:false,por_encargo:false,metadata:{ivaPct:21}}];
 t.stock_sucursal=[{id:'["A","qa"]',producto_codigo:'A',sucursal:'qa',cantidad:0}];
 t.proveedores=[{id:'prov',nombre:'Proveedor QA',rubros:[],modalidades:['Transferencia','Efectivo'],plazo_dias:30,activo:true}];
 t.producto_proveedores=[{id:'rel-A',producto_codigo:'A',proveedor_id:'prov',costo:1000,principal:true}];};
const boton=txt=>[...document.querySelectorAll('.modal button')].find(b=>b.textContent.includes(txt));
const filas=()=>[...document.querySelectorAll('#oc-plan tbody tr')].map(r=>[...r.children].map(c=>c.textContent.trim().replace(/\u00a0/g,' ')));
async function nueva(h){await h.nav('compras');await h.click('#oc-nueva');await h.change('#oc-proveedor','prov');await h.change('#oc-producto','A');}

test('cuotas iguales: la última absorbe la diferencia y suman el total',()=>{
 assert.deepEqual(splitInstallments(10000,3),[3333,3333,3334]);assert.deepEqual(splitInstallments(100.5,2),[50,50.5]);assert.deepEqual(splitInstallments(7,1),[7]);
 const p=splitInstallments(0.05,3);assert.equal(Math.round(p.reduce((a,b)=>a+b,0)*100),5);
});
test('lo pagado cubre primero la entrega y después las cuotas; un cambio de total va a la última',()=>{
 const plan={entrega:300,cuotas:[{monto:350,vencimiento:'a'},{monto:350,vencimiento:'b'}]};
 const v=(t,p)=>planSchedule(plan,t,p).map(r=>[r.monto,r.pendiente]);
 assert.deepEqual(v(1000,1000),[[300,300],[350,350],[350,350]]);assert.deepEqual(v(1000,600),[[300,0],[350,250],[350,350]]);
 assert.deepEqual(v(1210,1210).at(-1),[560,560]);assert.deepEqual(v(500,500),[[300,300],[200,200]]);assert.deepEqual(v(1000,0).map(r=>r[1]),[0,0,0]);
});
test('compra con entrega y dos cuotas: guarda el plan, ofrece la entrega al recibir y deja las cuotas en el calendario',()=>withSystem(async h=>{
 await nueva(h);await h.change('#plan-modo','cuotas');await h.change('#plan-entrega','4000');await h.change('#plan-n','2');
 assert.deepEqual([h.$('#plan-m-0').value,h.$('#plan-m-1').value].map(Number),[3000,3000]);
 await h.change('#plan-m-0','1000');assert.match(h.$('#plan-falta').textContent,/Faltan repartir \$\s*2\.000/);
 const antes=h.commits.length;await h.click('#oc-confirmar');assert.equal(h.commits.length,antes);assert.match(h.$('#form-error').textContent,/Faltan repartir/);
 await h.change('#plan-m-1','5000');await h.change('#plan-v-1',iso(75));await h.click('#oc-confirmar');
 const o=h.data.tables.ordenes_compra[0];assert.equal(o.pago.entrega,4000);assert.deepEqual(o.pago.cuotas,[{monto:1000,vencimiento:dmy(30)},{monto:5000,vencimiento:dmy(75)}]);
 assert.equal(h.data.tables.movimientos_proveedor.length,1);assert.equal(h.data.tables.movimientos_proveedor[0].total,10000);
 await h.click('.oc-ver');assert.deepEqual(filas().map(f=>f[1]),['Al recibir',dmy(30),dmy(75)]);
 await h.click(boton('Registrar recepción'));await h.click('#oc-confirmar-recepcion');
 assert.equal(Number(h.$('#pp-monto').value),4000);await h.click('#pp-ok');
 const pago=h.data.tables.movimientos_proveedor.find(m=>m.tipo==='pago');assert.equal(pago.total,4000);assert.equal(pago.oc_id,o.id);
 assert.match(filas()[0][3],/Pagada/);assert.match(filas()[1][3],/1\.000/);
 await h.close();await h.nav('proveedores');await h.click('[data-pvtab2="calendario"]');
 const cal=h.$('#content').textContent;assert.match(cal,/cuota 1 de 2/);assert.match(cal,/cuota 2 de 2/);assert.doesNotMatch(cal,/entrega al recibir/);
 await h.click([...document.querySelectorAll('#content button')].find(b=>b.textContent.trim()==='Pagar'));assert.equal(Number(h.$('#pp-monto').value),1000);
},seed));
test('la entrega no puede cubrir toda la compra y las cuotas van en orden de fecha',()=>withSystem(async h=>{
 await nueva(h);await h.change('#plan-modo','cuotas');await h.change('#plan-entrega','10000');await h.click('#oc-confirmar');assert.match(h.$('#form-error').textContent,/menor al total/);
 await h.change('#plan-entrega','1000');await h.change('#plan-n','2');await h.change('#plan-v-1',iso(5));await h.click('#oc-confirmar');assert.match(h.$('#form-error').textContent,/vence antes/);
 assert.equal(h.data.tables.ordenes_compra.length,0);
},seed));
test('a una compra ya cargada se le pueden poner cuotas, y volver a pagarla toda junta',()=>withSystem(async h=>{
 await nueva(h);await h.click('#oc-confirmar');assert.equal(h.data.tables.ordenes_compra[0].pago.cuotas,undefined);
 await h.click('.oc-ver');await h.click('#oc-plan-editar');await h.change('#plan-modo','cuotas');await h.change('#plan-n','4');await h.click('#plan-ok');
 assert.deepEqual(h.data.tables.ordenes_compra[0].pago.cuotas.map(c=>c.monto),[2500,2500,2500,2500]);assert.equal(h.commits.at(-1).operation,'purchase.edit');assert.equal(filas().length,4);
 await h.change('#oc-det-iva','21');assert.match(filas()[3][2],/4\.600/);
 await h.click('#oc-plan-editar');await h.change('#plan-modo','');await h.click('#plan-ok');assert.equal(h.data.tables.ordenes_compra[0].pago.cuotas,undefined);assert.equal(document.getElementById('oc-plan'),null);
},seed));
test('pagar una compra cancela esa compra en el calendario, aunque haya otra factura más vieja del proveedor',()=>withSystem(async h=>{
 await h.nav('proveedores');await h.click('[data-pvtab2="calendario"]');const t=h.$('#content').textContent;assert.match(t,/VIEJA/);assert.doesNotMatch(t,/NUEVA/);
},data=>{seed(data);const m=(id,x)=>({id,proveedor_id:'prov',fecha:iso(-1),neto:500,iva:0,total:500,vencimiento:iso(10),detalle:'',...x});
 data.tables.ordenes_compra=[{id:'oc',numero:7,proveedor_id:'prov',sucursal:'qa',fecha:iso(-1),estado:'enviada',factura_id:'n',pago:{modalidad:'Transferencia',plazoDias:10,ivaBoleta:true,ivaPct:0}}];
 data.tables.movimientos_proveedor=[m('v',{tipo:'factura',comprobante:'VIEJA',fecha:iso(-40)}),m('n',{tipo:'factura',comprobante:'NUEVA',oc_id:'oc'}),m('p',{tipo:'pago',comprobante:'OP-1',oc_id:'oc',medio:'Transferencia'})];}));
