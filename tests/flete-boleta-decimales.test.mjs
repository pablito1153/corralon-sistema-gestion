import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';
import {createTsLoader,root} from './helpers/load-ts.mjs';

// 24/12/2026: el flete puede venir en la boleta (con o sin IVA), lo que va por medida lleva decimales y los precios se cambian por categoría.
const txt=e=>e.textContent.replace(/\u00a0/g,' ').replace(/\s+/g,' ');
const hoy=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const seed=(ajuste)=>data=>{const t=data.tables;t.sucursales=[{id:'qa',nombre:'Central',activa:true},{id:'qb',nombre:'Depósito',activa:true}];t.categorias=[{nombre:'Áridos'},{nombre:'Bolsas'}];
 const p=(codigo,nombre,categoria,unidad)=>({codigo,nombre,categoria,unidad,costo:1000,estado:'activo',publicado:false,por_encargo:false,metadata:{ivaPct:0}});
 t.productos=[p('ARENA','Arena','Áridos','Metro cúbico'),p('CEM','Cemento','Bolsas','Bolsa')];t.clientes=[{id:'c',nombre:'Cliente QA',limite_credito:0}];
 t.listas_precios=[{id:'pos',nombre:'Mostrador',margen_pct:50,overrides:{ARENA:2000,CEM:3000}},{id:'pedidos',nombre:'Pedidos',margen_pct:40,overrides:{ARENA:1800,CEM:2800}}];
 t.stock_sucursal=t.productos.flatMap(x=>['qa','qb'].map(s=>({id:JSON.stringify([x.codigo,s]),producto_codigo:x.codigo,sucursal:s,cantidad:s==='qa'?10:0})));
 t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0,usuario:'Cajera QA',turno:'mañana',fecha_apertura:hoy(),hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];
 t.proveedores=[{id:'prov',nombre:'Arenera',rubros:[],modalidades:['Cuenta corriente'],plazo_dias:30,activo:true}];
 t.producto_proveedores=t.productos.map(x=>({id:'rel-'+x.codigo,producto_codigo:x.codigo,proveedor_id:'prov',costo:1000,principal:true}));ajuste?.(data);};
const stock=(h,c='ARENA',s='qa')=>Number(h.data.tables.stock_sucursal.find(r=>r.producto_codigo===c&&r.sucursal===s)?.cantidad||0);
const boton=t=>[...document.querySelectorAll('.modal button')].find(b=>b.textContent.includes(t));
const facturas=h=>h.data.tables.movimientos_proveedor.filter(m=>m.tipo==='factura');
const arena=h=>h.data.tables.productos.find(p=>p.codigo==='ARENA');
// 10 m³ a $ 1.000 con flete de $ 2.000: $ 200 por m³.
const comprar=async(h,en,iva='21')=>{await h.nav('compras');await h.click('#oc-nueva');await h.change('#oc-proveedor','prov');await h.change('#oc-producto','ARENA');await h.change('#oc-iva',iva);
 assert.equal(document.querySelector('#oc-flete-en'),null,'sin flete no se pregunta');await h.change('#oc-flete','2000');if(en!=='')await h.change('#oc-flete-en',en);await h.click('#oc-confirmar');};

test('qué unidades llevan decimales',()=>{
 const {unitAllowsDecimals:f}=createTsLoader()(root+'/packages/shared/src/material-calculator.ts');
 for(const u of ['Metro cúbico','Metro','Metro cuadrado','Metro lineal','Metros lineales','m³','m3','Kilogramo','kg','Litro','Tonelada'])assert.equal(f(u),true,u);
 for(const u of ['Unidad','Bolsa','bolsas de 50 kg','Caja','Rollo','Viaje',''])assert.equal(f(u),false,u);
});
test('flete aparte, como siempre: suma al costo y no a la deuda',()=>withSystem(async h=>{
 await comprar(h,'');const f=facturas(h)[0];assert.equal(f.total,12100);assert.equal(f.metadata?.flete,undefined);assert.equal(arena(h).costo,1410);
 assert.equal(h.data.tables.ordenes_compra[0].pago.fleteEn,undefined);
},seed()));
test('flete en la boleta con IVA: suma a la deuda, al IVA y al costo; se corrige mientras está a confirmar',()=>withSystem(async h=>{
 await comprar(h,'21');const f=()=>facturas(h)[0];
 assert.deepEqual([f().neto,f().iva,f().total],[12000,2520,14520]);assert.equal(f().metadata.importeIva21,2520);assert.deepEqual(f().metadata.flete,{neto:2000,ivaPct:21,iva:420});assert.equal(arena(h).costo,1452);
 await h.nav('compras');await h.click('.oc-ver');assert.match(txt(h.$('#oc-flete-detalle')),/Vino en la boleta del proveedor con IVA 21%/);
 await h.change('#oc-det-flete','0');assert.deepEqual([f().neto,f().iva,f().total],[12000,2100,14100]);assert.equal(arena(h).costo,1410);
 await h.change('#oc-det-flete','10.5');assert.deepEqual([f().metadata.importeIva105,f().metadata.importeIva21,f().total],[210,2100,14310]);
 // Cambiar el IVA de los artículos no toca el del flete.
 await h.change('#oc-det-iva','0');assert.deepEqual([f().metadata.importeIva105,f().metadata.importeIva21,f().total],[210,0,12210]);
 await h.change('#oc-det-flete','');assert.equal(f().total,10000);assert.equal(f().metadata.flete,undefined);assert.equal(arena(h).costo,1200);
},seed()));
test('al recibir se aclara el flete; en una entrega parcial va entero en la primera factura',()=>withSystem(async h=>{
 await comprar(h,'');await h.nav('compras');await h.click('.oc-ver');await h.click(boton('Registrar recepción'));
 h.$('#oc-rec-flete').value='21';const q=[...document.querySelectorAll('.modal input[type="number"]')].find(e=>/rec/.test(e.id+e.className));assert.ok(q,'cantidad recibida');q.value='2.5';
 h.$('#oc-rec-fac').value='A 0001-1';await h.click('.modal [id^="oc-confirmar-"]');
 const [a,b]=[facturas(h).find(x=>!x.provisoria),facturas(h).find(x=>x.provisoria)];
 assert.deepEqual([a.neto,a.iva,a.total],[4500,945,5445]);assert.deepEqual([b.neto,b.iva,b.total],[7500,1575,9075]);assert.equal(b.metadata.flete,undefined);assert.equal(stock(h),12.5);
 await h.nav('compras');await h.click('.oc-ver');assert.equal(document.querySelector('#oc-det-flete'),null,'ya hay una factura confirmada');
 assert.match(txt(h.$('.modal')),/14\.520/);
},seed()));
test('1,5 m³ de arena: se vende y se cobra; el cemento sigue entero',()=>withSystem(async h=>{
 await h.nav('pos');await h.change('#pos-cliente','c');await h.click('.product-pick[data-codigo="ARENA"]');await h.click('.product-pick[data-codigo="CEM"]');
 await h.change('.pos-qty[data-idx="0"]','1.5');await h.change('.pos-qty[data-idx="1"]','1.5');await h.click('#pos-submit');
 const v=h.data.tables.ventas[0],cant=c=>h.data.tables.venta_items.find(i=>i.codigo===c).cantidad;assert.equal(cant('ARENA'),1.5);assert.ok(Number.isInteger(cant('CEM')));assert.equal(v.total,3000+3000*cant('CEM'));
 await h.nav('caja');await h.click('.caja-ver');await h.click('#cobro-confirmar');assert.equal(stock(h),8.5);
 // Lo pendiente de retirar también se entrega en partes.
 await h.nav('entregas');await h.click('.entrega-parcial');h.$('.parcial-cant[data-idx="0"]').value='0.75';await h.click('#parcial-ok');assert.equal(h.data.tables.entregas[0].metadata.retirado[0],0.75);
},seed()));
test('transferir, dar de baja y comprar con decimales; en bolsas se rechaza o se redondea',()=>withSystem(async h=>{
 await h.nav('sucursales');await h.change('#tr-producto','ARENA');await h.change('#tr-origen','qa');h.$('#tr-destino').value='qb';
 h.$('#tr-cantidad').value='1.255';await h.click('#tr-confirmar');assert.equal(stock(h),10);
 h.$('#tr-cantidad').value='1.25';await h.click('#tr-confirmar');assert.equal(stock(h),8.75);assert.equal(stock(h,'ARENA','qb'),1.25);
 await h.change('#tr-producto','CEM');await h.change('#tr-origen','qa');h.$('#tr-destino').value='qb';h.$('#tr-cantidad').value='1.5';await h.click('#tr-confirmar');assert.equal(stock(h,'CEM'),10);
 await h.nav('compras');await h.click('#oc-nueva');await h.change('#oc-proveedor','prov');await h.change('#oc-producto','ARENA');await h.change('#oc-producto','CEM');
 await h.change('.oc-item-qty[data-idx="0"]','2.5');await h.change('.oc-item-qty[data-idx="1"]','2.5');assert.equal(h.$('.oc-item-qty[data-idx="0"]').value,'2.5');assert.ok(Number.isInteger(Number(h.$('.oc-item-qty[data-idx="1"]').value)));
 await h.change('.oc-item-qty[data-idx="0"]','0');assert.equal(h.$('.oc-item-qty[data-idx="0"]').value,'1');
},seed()));
test('Lista de precios: una categoría completa por porcentaje, sin tocar el costo ni las otras categorías',()=>withSystem(async h=>{
 await h.nav('listaprecios');assert.equal(document.querySelector('#lp-aplicar'),null);await h.change('#lp-masa-cat','Áridos');
 await h.change('#lp-valor','10');const a=h.$('#lp-ambas');a.checked=true;await a.onchange({target:a});await h.click('#lp-aplicar');
 assert.match(txt(h.$('#lp-pendientes')),/2 precios cambiados/);await h.click('#lp-revisar');await h.click(boton('Guardar'));
 const o=l=>h.data.tables.listas_precios.find(x=>x.id===l).overrides;assert.deepEqual([o('pos').ARENA,o('pedidos').ARENA,o('pos').CEM,o('pedidos').CEM],[2200,1980,3000,2800]);assert.equal(arena(h).costo,1000);
},seed()));
