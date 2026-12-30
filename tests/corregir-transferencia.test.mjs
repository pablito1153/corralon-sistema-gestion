import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';

// 24/12/2026: «No impactó» pregunta qué pasó: deuda (como siempre), pagó de otra forma, o se cargó por error.
const load=createTsLoader(),{buildCashSession}=load(root+'/packages/shared/src/cash-report.ts'),closedReport=(s,r)=>buildCashSession(s,'qa','pos',r,true);
const {buildProfitSharing}=load(root+'/packages/shared/src/profit-sharing.ts');
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'),hoy=iso(new Date());
export function base(data,{rol,cc=false,cerrado=false,cliente='cliente'}={}){
 const t=data.tables;if(rol){data.profiles[0].rol_id=rol;data.identity={role:'staff',roleId:rol};}
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];t.clientes=[{id:'cliente',nombre:'Cliente QA',limite_credito:0},{id:'consumidor-final',nombre:'Consumidor final',limite_credito:0}];
 t.productos=[{codigo:'P',nombre:'Cemento QA',categoria:'Materiales',unidad:'Bolsa',costo:100,estado:'activo',por_encargo:false,metadata:{ivaPct:0}}];t.stock_sucursal=[{id:'["P","qa"]',producto_codigo:'P',sucursal:'qa',cantidad:10}];
 const mov=(id,x)=>({id,tipo:'venta',canal:'pos',sucursal:'qa',medio_pago:'Transferencia',acreditacion:'pendiente',monto:1000,fecha:hoy,hora:'10:05',usuario:'Cajera QA',metadata:{ordenante:'Quien Transfirió'},...x});
 t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0,usuario:'Cajera QA',turno:'mañana',fecha_apertura:hoy,hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];
 if(cc){t.cuenta_corriente_movimientos=[{id:'["cliente",0]',cliente_id:'cliente',orden:0,fecha:hoy,tipo:'venta',monto:1500,comprobante:'#9',metadata:{}},{id:'["cliente",1]',cliente_id:'cliente',orden:1,fecha:hoy,tipo:'pago',monto:1000,comprobante:'-',metadata:{}}];t.movimientos_caja=[mov('m1',{tipo:'cobro_cc',metadata:{clienteId:'cliente'}})];return;}
 t.ventas=[{numero:1,cliente_id:cliente,vendedor:'Propietario QA',sucursal:'qa',subtotal:1000,descuento:0,total:1000,descuento_pct:0,estado:'pagado',condicion:'contado',modalidad:'retiro',fecha:hoy,hora:'10:00',entrega:{tipo:'retiro'},medio_pago:'Transferencia',metadata:{}}];
 t.venta_items=[{id:'[1,0]',venta_numero:1,codigo:'P',nombre:'Cemento QA',cantidad:2,precio:500,costo:100,orden:0,metadata:{ventaStock:true}}];
 t.venta_pagos=[{id:'[1,0]',venta_numero:1,orden:0,medio:'Transferencia',monto:1000,metadata:{movimientoId:'m1',recibo:1}}];t.movimientos_caja=[mov('m1',{pedido_numero:1})];
 if(cerrado)t.cierres_caja=[{id:'c1',canal:'pos',sucursal:'qa',fecha:hoy,usuario:'Cajera QA',monto_inicial:0,esperado:500,contado:500,diferencia:0,estado:'pendiente_control',metadata:{detalleCierre:{version:1,caja:'pos',sucursal:'qa',fecha:hoy,turno:'mañana',rows:[{id:'cobro:m1',source:'cobro',sourceId:'m1',caja:'pos',sucursal:'qa',fecha:hoy,hora:'10:05',direccion:'ingreso',estado:'A acreditar',medio:'Transferencia',base:1000,interes:0,monto:1000,descripcion:'Cobro de venta',ref:'#1'}],totals:{medios:[]}}}}];
}
export const abrir=async h=>{await h.nav('cajadiaria');await h.click('[data-ctab="transferencias"]');await h.click('.trf-rechazar');};
export const elegir=async(h,v)=>{const e=[...document.querySelectorAll('.trf-que')].find(x=>x.value===v);e.checked=true;await e.onchange.call(e,{target:e});};

test('se cargó por error: sale de la caja, sin deuda, la venta vuelve a Pagos pendientes y se puede cobrar otra vez',()=>withSystem(async h=>{
 await abrir(h);assert.equal(document.querySelectorAll('.trf-que').length,3);await h.click('#trf-que-ok');assert.match(h.$('#trf-err').textContent,/Elegí/);
 await elegir(h,'anulada');assert.ok(h.$('#trf-cambio').hidden);await h.click('#trf-que-ok');assert.match(h.$('#trf-err').textContent,/motivo/);assert.equal(h.data.tables.movimientos_caja[0].monto,1000);
 h.$('#trf-motivo').value='Se cargó dos veces la misma';await h.click('#trf-que-ok');
 const t=h.data.tables;assert.equal(t.movimientos_caja[0].acreditacion,'anulada');assert.equal(t.ventas[0].estado,'pendiente_pago');assert.equal((t.cuenta_corriente_movimientos??[]).length,0);
 await h.change('#trf-filtro','anulada');assert.match(h.$('#main,main,body').textContent,/Anuladapor .*Se cargó dos veces la misma/s);assert.equal(document.querySelector('.trf-rechazar'),null);
 await h.nav('caja');await h.change('#caja-filtro','pendiente_pago');const b=document.querySelector('.caja-ver');assert.ok(b);await b.onclick.call(b,{target:b,preventDefault(){},stopPropagation(){}});
 assert.match(h.$('#modal-body').textContent,/Pago pendiente de esta venta: \$\s?1\.000/);assert.match(h.$('#venta-correcciones').textContent,/Cobro corregido.*se anuló una transferencia.*sin cobros/s);
 const pagar=document.querySelector('#modal-foot .btn-primary');assert.ok(pagar,'botón de cobro');await pagar.onclick.call(pagar,{target:pagar,preventDefault(){}});
 assert.equal(t.ventas[0].estado,'pagado');assert.equal(t.ventas[0].medio_pago,'Efectivo');assert.equal(t.stock_sucursal[0].cantidad,10,'el stock ya había bajado al vender');
 assert.deepEqual(t.venta_pagos.map(x=>[x.id,x.medio,x.monto]),[['[1,0]','Transferencia',0],['[1,1]','Efectivo',1000]]);
},data=>base(data,{cliente:'consumidor-final'})));

test('pagó de otra forma: a efectivo queda cobrada; a otra transferencia pide quién y sigue pendiente',()=>withSystem(async h=>{
 await abrir(h);await elegir(h,'cambio');assert.equal(h.$('#trf-cambio').hidden,false);await h.change('#trf-medio','Transferencia');assert.equal(h.$('#trf-otra').hidden,false);
 h.$('#trf-motivo').value='Transfirió desde otra cuenta';await h.click('#trf-que-ok');assert.match(h.$('#trf-err').textContent,/quién/);h.$('#trf-ord').value='Otra Persona';h.$('#trf-op').value='77';await h.click('#trf-que-ok');
 const m=()=>h.data.tables.movimientos_caja[0];assert.equal(m().acreditacion,'pendiente');assert.equal(m().metadata.ordenante,'Otra Persona');assert.equal(m().referencia,'77');
 await h.click('.trf-rechazar');await elegir(h,'cambio');await h.change('#trf-medio','Efectivo');assert.ok(h.$('#trf-op-wrap').hidden);h.$('#trf-motivo').value='Al final pagó en efectivo';await h.click('#trf-que-ok');
 assert.equal(m().medio_pago,'Efectivo');assert.equal(m().acreditacion,null);assert.equal(h.data.tables.ventas[0].estado,'pagado');assert.equal((h.data.tables.cuenta_corriente_movimientos??[]).length,0);
},data=>base(data)));

test('el cliente todavía debe: sigue el circuito de siempre',()=>withSystem(async h=>{
 await abrir(h);await elegir(h,'deuda');await h.click('#trf-que-ok');h.$('#trf-motivo').value='El banco informó que no llegó';await h.click('#trf-ok');
 assert.equal(h.data.tables.movimientos_caja[0].acreditacion,'rechazada');assert.equal(h.commits.at(-1).operation,'transfer.verify');assert.equal(h.data.tables.cuenta_corriente_movimientos.length,1);
},data=>base(data)));

test('cobro de cuenta corriente anulado: el cliente vuelve a deber lo descontado',()=>withSystem(async h=>{
 await abrir(h);await elegir(h,'anulada');assert.match(h.$('#modal-body').textContent,/vuelve a deber los \$\s?1\.000/);h.$('#trf-motivo').value='Se cargó dos veces la misma';await h.click('#trf-que-ok');
 const l=h.data.tables.cuenta_corriente_movimientos;assert.equal(l.reduce((a,x)=>a+(x.tipo==='venta'?1:-1)*x.monto,0),1500);
},data=>base(data,{cc:true})));

test('Administración verifica pero no anula: ve directamente el formulario de siempre',()=>withSystem(async h=>{
 await abrir(h);assert.equal(document.querySelector('.trf-que'),null);assert.ok(h.$('#trf-ok'));
},data=>{base(data);const r=structuredClone(data.tables.roles.find(x=>x.id==='dueno'));r.id='administrativo';data.tables.roles=data.tables.roles.filter(x=>x.id!=='administrativo').concat(r);data.profiles[0].rol_id='administrativo';}));

test('turno ya cerrado: el detalle la muestra anulada y no la suma; en efectivo suma al esperado',()=>{
 const fila=(id)=>({id:'cobro:'+id,source:'cobro',sourceId:id,direccion:'ingreso',estado:'A acreditar',medio:'Transferencia',base:1000,interes:0,monto:1000,fecha:'2026-12-23',hora:'10:00',ordenante:'Vieja'});
 const ev=(anulado,despues)=>({tipo:'correccion_venta',transferencia:anulado?'anulada':'cambio',ref:'#1',cambios:[{movimientoId:'m1',antes:{medio:'Transferencia',monto:1000,recargo:0},despues,...(anulado?{anulado}:{})}],efectivo:anulado?0:1000});
 const record=e=>({id:'c1',esperado:500,contado:500,eventos:[e],detalleCierre:{version:1,caja:'pos',sucursal:'qa',fecha:'2026-12-23',rows:[fila('m1')],totals:{medios:[]}}});
 const a=closedReport({movimientosCaja:[{id:'m1',acreditacion:'anulada',monto:0,anulada:{monto:1000}}]},record(ev(true,{medio:'Transferencia',monto:0,recargo:0})));
 assert.equal(a.rows[0].estado,'Anulado');assert.equal(a.rows[0].anulado,1000);assert.equal(a.totals.cobrado,0);assert.equal(a.totals.pendiente,0);
 const b=closedReport({movimientosCaja:[{id:'m1',medioPago:'Efectivo',monto:1000}]},record(ev(false,{medio:'Efectivo',monto:1000,recargo:0})));
 assert.equal(b.rows[0].estado,'Confirmado');assert.equal(b.rows[0].medio,'Efectivo');assert.equal(b.rows[0].ordenante,'');assert.equal(b.totals.efectivo.ingresos,1000);
});

test('ganancias: lo anulado no cuenta como cobrado ni como deuda',()=>{
 const venta={numero:1,clienteId:'c',estado:'pendiente_pago',total:1000,subtotal:1000,descuento:0,items:[{codigo:'P',cantidad:1,precio:1000,costo:400}],sucursal:'qa',fecha:'01/12/2026'};
 const mk=movs=>buildProfitSharing({configuracion:{},productos:[{codigo:'P',costo:400}],pedidos:[structuredClone(venta)],pedidosVenta:[],usuarios:[],notasCredito:[],movimientosManuales:[],movimientosCaja:movs},{socios:[],gastos:[],retiros:[],meses:[]},'15/12/2026');
 const m={id:'m1',tipo:'venta',pedidoNumero:1,medioPago:'Transferencia',sucursal:'qa',fecha:'02/12/2026',hora:'10:00',monto:0,acreditacion:'anulada',anulada:{monto:1000}};
 assert.deepEqual(JSON.stringify(mk([m])),JSON.stringify(mk([])));
});
