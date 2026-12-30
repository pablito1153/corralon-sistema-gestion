import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';
const {buildTobaReport,tobaSuggestedTotal,tobaSnapshot}=createTsLoader()(root+'/packages/shared/src/toba.ts');
function state(){return {sucursales:[{id:'a'},{id:'b'}],proveedores:[{id:'t',nombre:'TOBA'},{id:'other',nombre:'Otro proveedor'}],listasPrecio:[{id:'toba',proveedorId:'t',overrides:{P:62500},criterioGanancia:'interes'}],productos:[{codigo:'P',proveedores:[{proveedorId:'t',costo:30000}]}],configuracion:{tarjetas:[{id:'plan',tarjeta:'Toba',tipo:'Crédito',cuotas:3,recargoPct:25}]},clientes:[{id:'c',nombre:'Cliente'}],pedidos:[{numero:1,clienteId:'c',total:100000,descuento:0,items:[{codigo:'P',nombre:'Material',cantidad:2,precio:50000}]}],pedidosVenta:[],movimientosCaja:[],provMovimientos:[],ordenesCompra:[],cheques:[]};}
const range={branchIds:['a'],from:'01/10/2026',to:'31/10/2026',global:false};
test('TOBA mantiene separados bruto del posnet, pagos reales e interés; no usa compras como pagos',()=>{
 const s=state();const snap=tobaSnapshot(s,s.pedidos[0],{planId:'plan'});
 s.movimientosCaja=[{id:'m',sucursal:'a',fecha:'15/10/2026',medioPago:'Tarjeta',planId:'plan',pedidoNumero:1,monto:40000,recargo:10000,toba:snap},
 {id:'cash',sucursal:'a',fecha:'15/10/2026',medioPago:'Efectivo',pedidoNumero:1,monto:60000},
 {id:'b',sucursal:'b',fecha:'15/10/2026',medioPago:'Tarjeta',planId:'plan',monto:90000,recargo:10000},
 {id:'old',sucursal:'a',fecha:'30/09/2026',medioPago:'Tarjeta',planId:'plan',monto:90000,recargo:10000}];
 s.provMovimientos=[{id:'p',proveedorId:'t',tipo:'pago',fecha:'16/10/2026',total:20000,ocId:'oc'},
 {id:'invoice',proveedorId:'t',tipo:'factura',fecha:'16/10/2026',total:999999},
 {id:'other',proveedorId:'other',tipo:'pago',fecha:'16/10/2026',total:888888}];
 s.ordenesCompra=[{id:'oc',sucursal:'a',numero:1}];
 const r=buildTobaReport(s,range);assert.equal(r.collected,50000);assert.equal(r.paid,20000);assert.equal(r.profit,10000);assert.equal(r.sales.length,1);assert.equal(r.sales[0].productos[0].cantidad,2);
});
test('TOBA conserva plan y listas históricos aunque cambien después del cobro',()=>{
 const s=state(),snapshot=tobaSnapshot(s,s.pedidos[0],{planId:'plan'});
 s.movimientosCaja=[{id:'m',sucursal:'a',fecha:'2026-10-15',medioPago:'Tarjeta',planId:'plan',pedidoNumero:1,monto:100000,recargo:25000,toba:snapshot}];
 s.configuracion.tarjetas[0]={id:'plan',tarjeta:'Visa',tipo:'Débito',cuotas:1};s.listasPrecio[0].overrides.P=90000;s.productos[0].proveedores[0].costo=80000;
 const r=buildTobaReport(s,range);assert.equal(r.collected,125000);assert.equal(r.sales[0].cuotas,3);assert.equal(r.sales[0].productos[0].costoUnitario,30000);assert.equal(r.sales[0].productos[0].precioConInteres,62500);assert.deepEqual(r.warnings,[]);
});
test('pagos sin sucursal no se atribuyen arbitrariamente; Global los incluye una vez',()=>{
 const s=state();s.provMovimientos=[{id:'p',proveedorId:'t',tipo:'pago',fecha:'15/10/2026',total:45000}];
 assert.equal(buildTobaReport(s,range).paid,0);assert.match(buildTobaReport(s,range).warnings[0],/sin sucursal/);
 const global=buildTobaReport(s,{...range,global:true,branchIds:['a','b']});assert.equal(global.paid,45000);assert.equal(global.payments.length,1);
});
test('sin criterio de ganancia se muestra pendiente; cobros anteriores no se confunden con histórico congelado',()=>{
 const s=state();delete s.listasPrecio[0].criterioGanancia;
 s.movimientosCaja=[{id:'m',sucursal:'a',fecha:'15/10/2026',medioPago:'Tarjeta',planId:'plan',monto:100000,recargo:25000,pedidoNumero:1}];
 const r=buildTobaReport(s,range);assert.equal(r.profit,null);assert.match(r.warnings[0],/referencia actual/);assert.equal(r.sales[0].historico,false);
});
test('lista manual propone el precio proporcional sin duplicar interés en pagos parciales y con flete',()=>{
 const s=state(),sale=s.pedidos[0];assert.equal(tobaSuggestedTotal(s,sale,40000),50000);
 sale.total=110000;assert.equal(tobaSuggestedTotal(s,sale,55000),67500);
 delete s.listasPrecio[0].overrides.P;assert.equal(tobaSuggestedTotal(s,sale,55000),null);
});
function localDate(offset=0){const d=new Date();d.setDate(d.getDate()+offset);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function seed(data){
 data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 data.tables.clientes=[{id:'cliente',nombre:'Cliente QA',limite_credito:0}];
 data.tables.proveedores=[{id:'toba',nombre:'TOBA'}];
 data.tables.productos=[{codigo:'QA',nombre:'Material TOBA QA',categoria:'Materiales',unidad:'Unidad',costo:30000,estado:'activo',por_encargo:false}];
 data.tables.producto_proveedores=[{id:'["QA",0]',producto_codigo:'QA',proveedor_id:'toba',costo:30000,principal:true,orden:0}];
 data.tables.stock_sucursal=[{id:'["QA","qa"]',producto_codigo:'QA',sucursal:'qa',cantidad:20}];
 data.tables.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0}];
 data.tables.ventas=[{numero:1,cliente_id:'cliente',vendedor:'Propietario QA',sucursal:'qa',subtotal:100000,descuento:0,total:100000,descuento_pct:0,estado:'esperando_cobro',condicion:'contado',modalidad:'retiro',fecha:localDate(),hora:'10:00',entrega:{tipo:'retiro',costoEnvio:0}}];
 data.tables.venta_items=[{id:'[1,0]',venta_numero:1,codigo:'QA',nombre:'Material TOBA QA',cantidad:2,precio:50000,costo:30000,orden:0}];
 data.tables.configuracion_empresa[0].tarjetas=[{id:'toba-plan',tarjeta:'Toba',tipo:'Crédito',cuotas:3,recargoPct:10}];
 data.tables.configuracion_empresa[0].medios_pago=['Efectivo','Tarjeta'];
 data.tables.movimientos_proveedor=[{id:'pay',proveedor_id:'toba',tipo:'pago',fecha:localDate(),total:20000,medio:'Transferencia',comprobante:'OP-1',detalle:'Pago real mercadería'}];
}
const tobaCfg=[{id:'visa',nombre:'Visa crédito',activa:true,planes:[{id:'v3',cuotas:3,recargoPct:15,nombre:'',activo:true},{id:'v1',cuotas:1,recargoPct:0,nombre:'',activo:false}]},
 {id:'nar',nombre:'Naranja',activa:false,planes:[{id:'n6',cuotas:6,recargoPct:30,nombre:'',activo:true}]}];
function seedToba(data){seed(data);data.tables.configuracion_empresa[0].metadata={...(data.tables.configuracion_empresa[0].metadata||{}),tobaTarjetas:structuredClone(tobaCfg)};}
test('Configuración › POSNET TOBA: alta de tarjeta y plan, con el recargo obligatorio y sin porcentajes inventados',()=>withSystem(async({$,click,nav,enter,data})=>{
 await nav('configuracion');assert.match($('#cfg-toba').textContent,/Todavía no hay tarjetas TOBA/);
 await click('#cfg-toba-nueva');enter($('#tt-nombre'),'Visa crédito');await click('#tt-guardar');
 assert.equal($('#tp-recargo').value,'','el recargo no viene precargado');
 enter($('#tp-cuotas'),'3');await click('#tp-guardar');assert.match(document.body.textContent,/porcentaje de recargo confirmado/);
 enter($('#tp-recargo'),'15');await click('#tp-guardar');
 const cfg=data.tables.configuracion_empresa[0].metadata.tobaTarjetas;assert.equal(cfg.length,1);assert.equal(cfg[0].nombre,'Visa crédito');assert.deepEqual([cfg[0].planes[0].cuotas,cfg[0].planes[0].recargoPct,cfg[0].planes[0].activo],[3,15,true]);
 assert.equal(data.tables.configuracion_empresa[0].tarjetas.length,1,'las tarjetas del POSNET propio no cambian');
},seed));
test('Caja cobra con el medio TOBA: solo tarjetas y planes habilitados, recargo automático, cupón obligatorio y ficha histórica',()=>withSystem(async({$,click,change,nav,enter,data})=>{
 await nav('caja');await change('#caja-filtro','todos');await click('.caja-ver[data-numero="1"]');
 assert.ok([...$('.ep-medio').options].some(o=>o.value==='TOBA'),'TOBA es un medio aparte');
 await change('.ep-medio','TOBA');
 assert.deepEqual([...$('.ep-toba-tarjeta').options].map(o=>o.textContent),['Visa crédito']);
 assert.equal($('.ep-toba-plan').options.length,1);
 const desglose=$('[data-toba-desglose]').textContent;assert.match(desglose,/100\.000/);assert.match(desglose,/15\.000/);assert.match(desglose,/115\.000/);assert.match(desglose,/3 cuotas de/);
 /* 22/12/2026 · El total del cobro muestra lo que paga el cliente con el recargo de TOBA. */
 assert.equal($('#cobro-total-etq').textContent,'Total sin recargo');
 assert.match($('#cobro-recargo-totales').textContent,/Recargo financiero TOBA\+ \$ 15\.000Total a cobrar al cliente\$ 115\.000/);
 /* 22/12/2026 · El número de cupón es opcional. */
 assert.match($('.ep-cupon').closest('.field').textContent,/opcional/);
 enter($('.ep-cupon'),'000123');await click('#cobro-confirmar');
 const m=data.tables.movimientos_caja[0];assert.equal(m.medio_pago,'TOBA');assert.equal(m.monto,100000);assert.equal(m.recargo,15000);assert.equal(m.cupon,'000123');
 assert.deepEqual([m.metadata.toba.version,m.metadata.toba.tarjeta,m.metadata.toba.cuotas,m.metadata.toba.recargoPct,m.metadata.toba.total,m.metadata.toba.facturadoPor,m.metadata.toba.liquidacion.estado],[2,'Visa crédito',3,15,115000,'TOBA','pendiente']);
 assert.equal(data.tables.ventas[0].estado,'pagado');
 /* Cambiar el % después no toca la operación ya cobrada. */
 data.tables.configuracion_empresa[0].metadata.tobaTarjetas[0].planes[0].recargoPct=40;
 await nav('reportes');await click('[data-rtab2="toba"]');
 const resumen=$('[data-toba-resumen]').textContent;assert.match(resumen,/Total procesado por TOBA\$ 115\.000/);assert.match(resumen,/no ingresó a la caja/);assert.match(resumen,/Pendiente de liquidación\$ 115\.000/);
 assert.match($('#content').textContent,/000123/);assert.match($('#content').textContent,/Pendiente de liquidación/);
 await change('#toba-f-estado','anulada');assert.match($('#content').textContent,/No hay datos en el período/);
},seedToba));
test('ventas por pedidos cobra con TOBA y guarda la ficha con la referencia PV',()=>withSystem(async({$,click,change,nav,enter,data})=>{
 await nav('caja');await click('[data-cajatab="pedidos"]');await click('.caja-pv-cobrar[data-n="7"]');await change('.ep-medio','TOBA');enter($('.ep-cupon'),'777');await click('#pg-ok');
 const m=data.tables.movimientos_caja[0];assert.ok(m,document.body.textContent);assert.equal(m.pedido_venta_numero,7);assert.equal(m.medio_pago,'TOBA');assert.equal(m.recargo,Math.round(m.monto*0.15));assert.equal(m.metadata.toba.cupon,'777');
 await nav('reportes');await click('[data-rtab2="toba"]');assert.match($('#content').textContent,/PV-7/);
},data=>{seedToba(data);data.tables.cajas.push({id:'["pedidos","qa"]',canal:'pedidos',sucursal:'qa',abierta:true,monto_inicial:0});data.tables.pedidos_venta=[{numero:7,cliente_id:'cliente',vendedor:'Propietario QA',sucursal:'qa',sucursal_entrega:'qa',etapa:'recibido',total:100000,subtotal:100000,descuento:0,fecha:localDate(),fecha_vencimiento:localDate(7),entrega:{tipo:'retiro'},flete:{modo:'sin'},historial:[]}];data.tables.pedido_venta_items=[{id:'[7,0]',pedido_numero:7,codigo:'QA',nombre:'Material TOBA QA',cantidad:2,precio:50000,costo:30000,orden:0}];}));
test('reporte TOBA: estados de liquidación, anulaciones por devolución, pedido cancelado que no se devuelve, filtros y totales separados',()=>{
 const {buildTobaReport,tobaCalcular,tobaFicha,tobaLiquidacionEstructura}=createTsLoader()(root+'/packages/shared/src/toba.ts');
 assert.deepEqual(tobaCalcular(15,3,100000),{importeOriginal:100000,recargo:15000,total:115000,cuotas:3,valorCuota:38333.33});
 const s=state();s.configuracion.tobaTarjetas=structuredClone(tobaCfg);
 assert.equal(tobaFicha(s,{monto:1000,tobaTarjetaId:'visa',tobaPlanId:'x'}),null);
 const f=tobaFicha(s,{monto:100000,tobaTarjetaId:'visa',tobaPlanId:'v3',cupon:' 9 '});assert.equal(f.cupon,'9');assert.equal(f.liquidacion.margenComercial,null);
 const g=tobaFicha(s,{monto:40000,tobaTarjetaId:'nar',tobaPlanId:'n6',cupon:'2'});
 s.pedidosVenta=[{numero:7,clienteId:'c',etapa:'cancelado',total:40000}];
 s.movimientosCaja=[{id:'t1',sucursal:'a',fecha:'15/10/2026',medioPago:'TOBA',pedidoNumero:1,monto:100000,recargo:15000,cupon:'9',toba:f},
  {id:'t2',sucursal:'a',fecha:'16/10/2026',medioPago:'TOBA',pedidoVentaNumero:7,monto:40000,recargo:12000,cupon:'2',toba:g},
  {id:'cash',sucursal:'a',fecha:'15/10/2026',medioPago:'Efectivo',pedidoNumero:1,monto:5000}];
 s.notasCredito=[{id:'nc',numero:'NC-1001',pedidoNumero:1,total:20000,medioReintegro:'TOBA'}];
 const r=buildTobaReport(s,range);
 assert.equal(r.sales.length,2);assert.deepEqual([r.base,r.interest,r.collected],[140000,27000,167000]);
 const [a,b]=r.sales;assert.equal(a.estadoLiquidacion,'anulada_parcial');assert.equal(a.anulado,23000);assert.equal(a.pendiente,92000);assert.deepEqual(a.anulaciones,['NC-1001']);
 assert.equal(b.estadoLiquidacion,'pendiente');assert.equal(b.pendiente,52000);assert.equal(b.ref,'PV-7');
 assert.equal(r.pendiente,144000);assert.equal(r.anulado,23000);
 const dev=buildTobaReport({...s,pedidosVenta:[{...s.pedidosVenta[0],cancelacion:{motivo:'no_conseguido'}}]},range);assert.equal(dev.sales[1].estadoLiquidacion,'anulada');assert.equal(dev.pendiente,92000);assert.equal(dev.anulado,75000);
 assert.equal(buildTobaReport(s,{...range,tarjeta:'naranja'}).sales.length,1);assert.equal(buildTobaReport(s,{...range,cuotas:'3'}).sales[0].id,'t1');assert.equal(buildTobaReport(s,{...range,estado:'pendiente'}).sales.length,1);
 const e=tobaLiquidacionEstructura(r);assert.equal(e.formulaDefinida,false);assert.ok(e.planes.every(p=>p.margenComercial===null&&p.compensacionDeuda===null&&p.liquidacionNeta===null));
});
test('caja: lo cobrado por TOBA es no dinerario (no suma al efectivo ni a los ingresos de Peuser)',()=>{
 const {summarizeCash}=createTsLoader()(root+'/packages/shared/src/cash-report.ts');
 const t=summarizeCash([{medio:'TOBA',direccion:'ingreso',estado:'No dinerario',base:100000,interes:15000,monto:115000}]);
 const toba=t.medios.find(m=>m.medio==='TOBA');assert.equal(toba.noDinerario,true);assert.equal(toba.ingresos,0);assert.equal(toba.interes,0);assert.equal(toba.aplicaciones,100000);
});

test('R37 · estructura de liquidación: agrupa por plan lo ya registrado y NO define fórmula (retención y neto quedan en null)',()=>{
 const {tobaLiquidacionEstructura}=createTsLoader()(root+'/packages/shared/src/toba.ts');
 const s=state();const snap=tobaSnapshot(s,s.pedidos[0],{planId:'plan'});
 s.movimientosCaja=[{id:'m1',sucursal:'a',fecha:'15/10/2026',medioPago:'Tarjeta',planId:'plan',pedidoNumero:1,monto:40000,recargo:10000,toba:snap},{id:'m2',sucursal:'a',fecha:'16/10/2026',medioPago:'Tarjeta',planId:'plan',pedidoNumero:1,monto:20000,recargo:5000,toba:snap}];
 const e=tobaLiquidacionEstructura(buildTobaReport(s,range));
 assert.equal(e.formulaDefinida,false);assert.equal(e.pendientes.length,7);
 assert.equal(e.planes.length,1);assert.deepEqual([e.planes[0].cobros,e.planes[0].base,e.planes[0].interes,e.planes[0].cobrado],[2,60000,15000,75000]);
 assert.equal(e.planes[0].retencionPct,null);assert.equal(e.planes[0].liquidacionNeta,null);assert.equal(e.totales.liquidacionNeta,null);
});
