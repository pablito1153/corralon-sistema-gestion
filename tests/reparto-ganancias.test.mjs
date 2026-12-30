import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
const {buildProfitSharing,closingPayload,paidByMonth,splitShares}=createTsLoader()(root+'/packages/shared/src/profit-sharing.ts');

// 23/12/2026: reparto de ganancias. Se reparte lo cobrado: cada cobro trae su parte de la ganancia.
const venta=(numero,extra={})=>({numero,clienteId:'c1',vendedor:'Vende',vendedorId:'v1',subtotal:100000,descuento:0,total:100000,estado:'pagado',fecha:'01/10/2026',items:[{codigo:'A',cantidad:1,costo:70000,precio:100000}],...extra});
const mov=(pedidoNumero,monto,medioPago,fecha,extra={})=>({id:'m'+Math.random(),tipo:'venta',pedidoNumero,monto,medioPago,fecha,hora:'10:00',...extra});
const cc=(monto,fecha,extra={})=>({id:'cc'+Math.random(),tipo:'cobro_cc',clienteId:'c1',monto,medioPago:'Efectivo',fecha,hora:'11:00',...extra});
const negocio=(x={})=>({productos:[],usuarios:[{id:'v1',nombre:'Vende',comision:{pos:0,pedidos:0}}],pedidos:[],pedidosVenta:[],movimientosCaja:[],movimientosManuales:[],notasCredito:[],cheques:[],cuentasCorrientes:{},adelantos:[],configuracion:{},...x});
const socios=[{id:'s1',nombre:'Ana',perfilId:null,porcentaje:60,activo:true},{id:'s2',nombre:'Beto',perfilId:null,porcentaje:30,activo:true}];
const datos=(x={})=>({socios,gastos:[],retiros:[],meses:[],...x});
const mes=(s,d,p,hoy='15/12/2026')=>buildProfitSharing(s,d,hoy).months.find(m=>m.periodo===p);
const cerrar=(s,d,p,hoy='15/12/2026')=>{const c=closingPayload(buildProfitSharing(s,d,hoy),p);assert.ok(c,'cierra '+p);return {...d,meses:[...d.meses,structuredClone(c)]};};

test('fiado: la ganancia entra a medida que el cliente paga, empezando por la deuda más vieja',()=>{
 const s=negocio({pedidos:[venta(1),venta(2,{items:[{codigo:'A',cantidad:1,costo:90000,precio:100000}]})],
  movimientosCaja:[mov(1,100000,'Cuenta corriente','01/10/2026'),mov(2,100000,'Cuenta corriente','02/10/2026'),cc(50000,'20/10/2026'),cc(100000,'05/11/2026')]});
 const r=buildProfitSharing(s,datos(),'15/12/2026');
 assert.equal(r.months.find(m=>m.periodo==='2026-10').ganancia,15000);
 assert.equal(r.months.find(m=>m.periodo==='2026-11').ganancia,20000,'15.000 que faltaban de la vieja y 5.000 de la nueva');
 assert.equal(r.pendiente,5000);
});
test('el flete no suma ganancia y el pago parcial de contado trae su parte',()=>{
 const s=negocio({pedidos:[venta(1,{total:120000,estado:'pendiente_pago'})],movimientosCaja:[mov(1,60000,'Efectivo','01/10/2026')]});
 assert.equal(mes(s,datos(),'2026-10').ganancia,15000);
});
test('saldo a favor: el pago adelantado rinde cuando se usa',()=>{
 const s=negocio({pedidos:[venta(1,{fecha:'03/11/2026'})],movimientosCaja:[cc(100000,'20/10/2026'),mov(1,100000,'Saldo a favor','03/11/2026')]});
 const r=buildProfitSharing(s,datos(),'15/12/2026');assert.equal(r.months.find(m=>m.periodo==='2026-11').ganancia,30000);assert.equal(r.pendiente,0);
});
test('transferencias: cuentan al acreditarse; si no impactan vuelven a ser deuda',()=>{
 const t=x=>negocio({pedidos:[venta(1)],movimientosCaja:[mov(1,100000,'Transferencia','30/10/2026',x),cc(100000,'10/11/2026')]});
 assert.equal(mes(negocio({pedidos:[venta(1)],movimientosCaja:[mov(1,100000,'Transferencia','30/10/2026',{acreditacion:'pendiente'})]}),datos(),'2026-12').ganancia,0);
 const ok=t({acreditacion:'acreditada',fechaVerificacion:'02/11/2026',horaVerificacion:'09:00'});assert.equal(mes(ok,datos(),'2026-11').ganancia,30000);
 const no=t({acreditacion:'rechazada',fechaVerificacion:'02/11/2026',horaVerificacion:'09:00'});assert.equal(mes(no,datos(),'2026-11').ganancia,30000,'la pagó después a cuenta');
 const dif=t({acreditacion:'acreditada',fechaVerificacion:'02/11/2026',diferencia:{recibido:50000}});assert.equal(mes(dif,datos(),'2026-11').ganancia,15000);
});
test('cheques: cuentan al acreditarse o endosarse y se descuentan si rebotan',()=>{
 const s=h=>negocio({pedidos:[venta(1)],cheques:[{id:'ch',historial:h}],movimientosCaja:[mov(1,100000,'Cheque','01/10/2026',{chequeId:'ch'})]});
 const cartera={estado:'en_cartera',fecha:'01/10/2026'};
 assert.equal(buildProfitSharing(s([cartera]),datos(),'15/12/2026').pendiente,30000);
 const rebota=s([cartera,{estado:'endosado',fecha:'10/10/2026'},{estado:'rechazado',fecha:'05/11/2026'}]);
 assert.equal(mes(rebota,datos(),'2026-10').ganancia,30000);assert.equal(mes(rebota,datos(),'2026-11').ganancia,-30000);
 assert.equal(buildProfitSharing(rebota,datos(),'15/12/2026').pendiente,30000);
});
test('devoluciones: en efectivo restan lo cobrado; a cuenta bajan primero la deuda',()=>{
 const dos={items:[{codigo:'A',cantidad:2,costo:35000,precio:50000}]},nc=m=>({id:'nc1',pedidoNumero:1,fecha:'05/11/2026',total:50000,medioReintegro:m,items:[{idx:0,codigo:'A',cantidad:1,importe:50000}]});
 const ef=negocio({pedidos:[venta(1,dos)],movimientosCaja:[mov(1,100000,'Efectivo','01/10/2026')],notasCredito:[nc('Efectivo')]});
 assert.equal(mes(ef,datos(),'2026-11').ganancia,-15000);
 const cta=negocio({pedidos:[venta(1,dos)],movimientosCaja:[mov(1,100000,'Cuenta corriente','01/10/2026'),cc(50000,'10/11/2026')],notasCredito:[nc('Cuenta corriente')]});
 const r=buildProfitSharing(cta,datos(),'15/12/2026');assert.equal(r.months.find(m=>m.periodo==='2026-11').ganancia,15000);assert.equal(r.pendiente,0);
});
test('un pedido cancelado no devuelve lo pagado: pasa a ser todo ganancia, sin comisión',()=>{
 const pv={numero:7,clienteId:'c1',vendedor:'Vende',subtotal:100000,descuento:0,total:100000,etapa:'cancelado',fecha:'01/10/2026',items:[{codigo:'A',cantidad:1,costo:70000}],historial:[{etapa:'cancelado',fecha:'04/11/2026'}]};
 const cobro=(medioPago,x={})=>({id:'x'+medioPago,tipo:'cobro_pedido',pedidoVentaNumero:7,clienteId:'c1',monto:50000,medioPago,fecha:'01/10/2026',...x}),n=(m,x={})=>negocio({pedidosVenta:[pv],usuarios:[{id:'v1',nombre:'Vende',comision:{pos:10,pedidos:10}}],movimientosCaja:m,...x});
 const s=n([cobro('Efectivo')]);assert.equal(mes(s,datos(),'2026-10').ganancia,15000);const m=mes(s,datos(),'2026-11');assert.equal(m.ganancia,35000);assert.equal(m.comisiones,0);assert.match(m.ventas[0].ref,/retenido/);
 const cta=n([cobro('Cuenta corriente'),cc(50000,'10/11/2026')]);assert.equal(mes(cta,datos(),'2026-11').ganancia,50000,'a cuenta corriente cuenta cuando la paga');
 assert.equal(buildProfitSharing(n([cobro('Cuenta corriente')]),datos(),'15/12/2026').pendiente,50000);
 const t=buildProfitSharing(n([cobro('TOBA'),cobro('Efectivo')]),datos(),'15/12/2026');assert.equal(t.toba,50000);assert.equal(t.pendiente,0);assert.equal(t.months.reduce((a,x)=>a+x.ganancia,0),50000);
 assert.equal(buildProfitSharing(n([]),datos(),'15/12/2026').pendiente,0);
});
test('si el corralón no consiguió el producto se devuelve todo y no queda ganancia ni gasto',()=>{
 const pv={numero:7,clienteId:'c1',vendedor:'Vende',subtotal:100000,descuento:0,total:100000,etapa:'cancelado',cancelacion:{motivo:'no_conseguido',detalle:'x'},fecha:'01/10/2026',items:[{codigo:'A',cantidad:1,costo:70000}],historial:[{etapa:'cancelado',fecha:'04/11/2026'}]};
 const s=negocio({pedidosVenta:[pv],movimientosCaja:[{id:'x',tipo:'cobro_pedido',pedidoVentaNumero:7,monto:50000,medioPago:'Efectivo',fecha:'01/10/2026'}],movimientosManuales:[{id:'mm',tipo:'egreso',monto:50000,fecha:'04/11/2026',descripcion:'Reintegro por cancelación PV-7'}]});
 assert.equal(mes(s,datos(),'2026-10').ganancia,15000);const m=mes(s,datos(),'2026-11');assert.equal(m.ganancia,-15000);assert.equal(m.gastos,0);
});
test('TOBA queda aparte: no se reparte',()=>{
 const s=negocio({pedidos:[venta(1)],movimientosCaja:[mov(1,100000,'TOBA','01/12/2026')]}),r=buildProfitSharing(s,datos(),'15/12/2026');
 assert.equal(r.toba,30000);assert.equal(r.pendiente,0);assert.equal(r.months.at(-1).ganancia,0);
});
test('gastos: sueldos y rubros restan; retiros, comisiones pagadas y anulados no',()=>{
 const g=(id,categoria,monto,x={})=>({id,tipo:'egreso',categoria,monto,fecha:'10/12/2026',descripcion:'',...x});
 const s=negocio({pedidos:[venta(1)],usuarios:[{id:'v1',nombre:'Vende',comision:{pos:10,pedidos:0}}],movimientosCaja:[mov(1,100000,'Efectivo','01/12/2026')],
  movimientosManuales:[g('a','Combustible',2000),g('b','Sueldos',5000),g('c','Retiro del dueño',9000),g('d','Comisiones de vendedores',3000),g('e','Limpieza',700),{id:'f',tipo:'ingreso',reversoDe:'e',monto:700,fecha:'11/12/2026'}]});
 const m=mes(s,datos({gastos:[{id:'x',fecha:'2026-12-05',monto:1000,detalle:'Alquiler'},{id:'y',fecha:'2026-12-05',monto:500,detalle:'x',anulado:true}]}),'2026-12');
 assert.deepEqual([m.ganancia,m.comisiones,m.gastos,m.sueldos,m.gastosFuera,m.distribuible],[30000,3000,2000,5000,1000,19000]);
 assert.deepEqual(m.partes.map(p=>p.monto),[11400,5700],'el 10% restante queda en el negocio');
 assert.equal(buildProfitSharing(s,datos(),'15/12/2026').sinAsignar.length,1);
 assert.equal(buildProfitSharing(s,datos({retiros:[{id:'r',socioId:'s1',manualId:'c',monto:9000,fecha:'2026-12-10'}]}),'15/12/2026').sinAsignar.length,0);
});
test('la pérdida no se reparte y se descuenta del mes siguiente',()=>{
 const s=negocio({pedidos:[venta(1)],movimientosCaja:[mov(1,100000,'Efectivo','01/11/2026')],movimientosManuales:[{id:'a',tipo:'egreso',categoria:'Combustible',monto:10000,fecha:'10/10/2026'}]});
 const o=mes(s,datos(),'2026-10');assert.equal(o.distribuible,0);assert.equal(o.resultado,-10000);
 const n=mes(s,datos(),'2026-11');assert.equal(n.arrastre,-10000);assert.equal(n.distribuible,20000);
 const d=cerrar(s,datos(),'2026-10');assert.equal(mes(s,d,'2026-11').distribuible,20000,'cerrado o no, da lo mismo');
});
test('mes cerrado: no cambia; un cambio posterior ajusta el mes abierto una sola vez',()=>{
 const combo={esCombo:true,cantidad:1,precio:100000,componentes:[{codigo:'A',cantidad:1}]};
 const s=negocio({productos:[{codigo:'A',costo:70000}],pedidos:[venta(1,{items:[combo]})],movimientosCaja:[mov(1,100000,'Efectivo','01/10/2026')]});
 assert.equal(closingPayload(buildProfitSharing(s,datos(),'15/12/2026'),'2026-11'),null,'primero el más viejo');
 assert.equal(buildProfitSharing(s,datos(),'15/10/2026').cerrable,null,'el mes en curso no se cierra');
 let d=cerrar(s,datos(),'2026-10');
 s.productos[0].costo=90000;s.usuarios[0].comision.pos=50;d.socios=[{...socios[0],porcentaje:10}];
 assert.equal(mes(s,d,'2026-11').ajustes,0,'costo y comisión quedaron congelados');assert.equal(mes(s,d,'2026-10').partes[0].monto,18000);
 s.movimientosManuales.push({id:'z',tipo:'egreso',categoria:'Limpieza',monto:4000,fecha:'20/10/2026'});
 assert.equal(mes(s,d,'2026-11').ajustes,-4000);assert.equal(mes(s,d,'2026-11').resultado,-4000);
 d=cerrar(s,d,'2026-11');const dic=mes(s,d,'2026-12');assert.equal(dic.ajustes,0);assert.equal(dic.arrastre,-4000);
});
test('cuentas de los socios: lo ganado menos lo retirado, del mes más viejo al más nuevo',()=>{
 assert.deepEqual(paidByMonth([{periodo:'2026-11',monto:100},{periodo:'2026-10',monto:50}],120).map(x=>[x.periodo,x.pagado,x.falta]),[['2026-10',50,0],['2026-11',70,30]]);
 assert.deepEqual(splitShares(1000,[{...socios[0],activo:false},socios[1]]).map(x=>x.monto),[300]);
 const s=negocio({pedidos:[venta(1)],movimientosCaja:[mov(1,100000,'Efectivo','01/10/2026')],movimientosManuales:[{id:'c',tipo:'egreso',categoria:'Retiro del dueño',monto:5000,fecha:'02/11/2026'},{id:'r',tipo:'ingreso',reversoDe:'c',monto:5000,fecha:'02/11/2026'}]});
 const d=cerrar(s,datos({retiros:[{id:'1',socioId:'s1',monto:4000,fecha:'2026-11-01',manualId:null},{id:'2',socioId:'s1',monto:5000,fecha:'2026-11-02',manualId:'c'}]}),'2026-10');
 const a=buildProfitSharing(s,d,'15/12/2026').cuentas[0];assert.deepEqual([a.ganado,a.retirado,a.saldo],[18000,4000,14000],'el retiro reversado en caja no cuenta');
});
