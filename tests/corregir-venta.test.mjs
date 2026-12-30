import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';

// 23/12/2026: corregir una venta ya cobrada (producto olvidado, importe de la transferencia) y modificar un ticket sin cobrar.
const load=createTsLoader(),{withSaleCorrections,cierreEfectivoCorregido,closedReport}=load(root+'/packages/shared/src/cash-report.ts');
const {buildProfitSharing}=load(root+'/packages/shared/src/profit-sharing.ts');
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'),hoy=iso(new Date());
function base(data,{medio='Transferencia',estado='pagado',mov={},rol}={}){
 const t=data.tables;if(rol){data.profiles[0].rol_id=rol;data.identity={role:'staff',roleId:rol};}
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];t.clientes=[{id:'cliente',nombre:'Cliente QA',limite_credito:0}];
 t.productos=[['P','Cemento QA'],['Q','Cal QA']].map(([codigo,nombre])=>({codigo,nombre,categoria:'Materiales',unidad:'Bolsa',costo:100,estado:'activo',por_encargo:false,metadata:{ivaPct:0}}));
 t.stock_sucursal=['P','Q'].map(c=>({id:JSON.stringify([c,'qa']),producto_codigo:c,sucursal:'qa',cantidad:10}));
 t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0,usuario:'Cajera QA',turno:'mañana',fecha_apertura:hoy,hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];
 t.ventas=[{numero:1,cliente_id:'cliente',vendedor:'Propietario QA',sucursal:'qa',subtotal:1000,descuento:0,total:1000,descuento_pct:0,estado,condicion:'contado',modalidad:'retiro',fecha:hoy,hora:'10:00',entrega:{tipo:'retiro'},medio_pago:medio,metadata:{}}];
 t.venta_items=[{id:'[1,0]',venta_numero:1,codigo:'P',nombre:'Cemento QA',cantidad:2,precio:500,costo:100,orden:0,metadata:{ventaStock:true}}];
 if(estado==='pagado'){t.venta_pagos=[{id:'[1,0]',venta_numero:1,orden:0,medio,monto:1000,metadata:{movimientoId:'m1'}}];
  t.movimientos_caja=[{id:'m1',pedido_numero:1,tipo:'venta',canal:'pos',sucursal:'qa',medio_pago:medio,acreditacion:medio==='Transferencia'?'acreditada':null,monto:1000,fecha:hoy,hora:'10:05',usuario:'Cajera QA',metadata:mov}];}
}
const abrir=async h=>{await h.nav('caja');await h.change('#caja-filtro','todos');const b=document.querySelector('.caja-ver');assert.ok(b,'venta en Caja');await b.onclick.call(b,{target:b,preventDefault(){},stopPropagation(){}});};
const agregar=async(h,id,txt)=>{const e=h.$('#'+id);e.value=txt;await e.oninput.call(e,{target:e});await h.click('.vb-elegir');};
const escribir=async(h,sel,v)=>{const e=h.$(sel);e.value=String(v);await e.oninput.call(e,{target:e});};

test('producto olvidado: se agrega, la transferencia toma lo que entró, baja el stock y la diferencia se cierra',()=>withSystem(async h=>{
 const precio=h.data.tables.productos.length&&300;await abrir(h);await h.click('#venta-corregir');
 assert.equal(h.$('#cv-monto-0').value,'1300');assert.ok(h.$('#cv-monto-0').readOnly,'el importe es el que entró');assert.ok(h.$('#cv-guardar').disabled);assert.match(h.$('#cv-totales').textContent,/Se cobró de más.*300/);
 await agregar(h,'cv-buscar','cal');const pu=Number(h.$('#cv-items').textContent.match(/Cal QA\$\s?([\d.]+)/)[1].replace('.',''));assert.ok(pu>0);
 if(pu!==precio){h.data.tables.movimientos_caja[0].metadata.diferencia.recibido=1000+pu;h.data.tables.movimientos_caja[0].metadata.diferencia.diferencia=pu;h.data.revision++;await h.reload();await abrir(h);await h.click('#venta-corregir');await agregar(h,'cv-buscar','cal');}
 assert.match(h.$('#cv-totales').textContent,/Coincide/);assert.equal(h.$('#cv-guardar').disabled,false);
 await h.click('#cv-guardar');assert.match(h.$('#cv-err').textContent,/motivo/);assert.equal(h.data.tables.ventas[0].total,1000);
 h.$('#cv-motivo').value='Se olvidó cargar la bolsa de cal';await h.click('#cv-guardar');
 const t=h.data.tables;assert.equal(t.ventas[0].total,1000+pu);assert.equal(t.stock_sucursal[1].cantidad,9);assert.equal(t.movimientos_caja[0].metadata.diferencia,undefined);assert.equal(t.movimientos_caja[0].monto,1000+pu);
 assert.match(h.$('#modal-body').textContent,/coinciden/);await h.close();await abrir(h);assert.match(h.$('#venta-correcciones').textContent,/Se olvidó cargar la bolsa de cal.*Antes: \$\s?1\.000.*Se agregó: 1 × Cal QA/s);
},data=>base(data,{mov:{ordenante:'Cliente QA',diferencia:{declarado:1000,recibido:1300,diferencia:300,estado:'abierta',motivo:'no coincide'}}})));

test('más cantidad de lo ya cargado y ajuste del importe con un toque; repartir en dos medios pide quién transfirió',()=>withSystem(async h=>{
 await abrir(h);await h.click('#venta-corregir');await escribir(h,'#cv-mas-0',1);assert.match(h.$('#cv-totales').textContent,/Falta cobrar.*500/);
 await h.click('#cv-igualar');assert.equal(h.$('#cv-monto-0').value,'1500');assert.equal(h.$('#cv-guardar').disabled,false);
 await escribir(h,'#cv-monto-0',1000);await h.click('#cv-otro');assert.equal(h.$('#cv-monto-1').value,'500');h.$('#cv-motivo').value='Llevó tres y se cargaron dos';
 await h.click('#cv-guardar');assert.match(h.$('#cv-err').textContent,/quién hizo la transferencia/);await escribir(h,'#cv-ord-1','Otra Persona');await h.click('#cv-guardar');
 const t=h.data.tables;assert.equal(t.ventas[0].total,1500);assert.equal(t.venta_items[0].cantidad,3);assert.deepEqual(t.venta_pagos.map(x=>[x.medio,x.monto]),[['Efectivo',1000],['Transferencia',500]]);assert.equal(t.movimientos_caja[1].metadata.ordenante,'Otra Persona');
},data=>base(data,{medio:'Efectivo'})));

for(const rol of ['vendedor_pos','administracion','dueno_lectura'])test('no pueden corregir una venta cobrada: '+rol,()=>withSystem(async h=>{
 if(!document.querySelector('[data-nav="caja"]'))return;await h.nav('caja');if(!document.querySelector('#caja-filtro'))return;await abrir(h);assert.match(h.$('#modal-title').textContent,/#1/);assert.equal(document.querySelector('#venta-corregir'),null);
},data=>base(data,{rol})));

test('ticket sin cobrar: Modificar cambia cantidades y productos sin cancelarlo',()=>withSystem(async h=>{
 await abrir(h);await h.click('#ticket-modificar');await escribir(h,'.tm-cant',5);await agregar(h,'tm-buscar','cal');assert.equal(document.querySelectorAll('.tm-cant').length,2);
 await h.click('#tm-guardar');const t=h.data.tables,l=t.venta_items.filter(x=>x.venta_numero===1);assert.deepEqual(l.map(x=>[x.codigo,x.cantidad]),[['P',5],['Q',1]]);
 assert.equal(t.ventas[0].estado,'esperando_cobro');assert.equal(t.ventas[0].total,Math.round(l.reduce((a,x)=>a+x.cantidad*x.precio,0)));assert.equal(t.stock_sucursal[0].cantidad,10,'el stock recién se descuenta al cobrar');assert.equal(h.commits.at(-1).operation,'sale.prepare');
 await h.click('#ticket-modificar');await escribir(h,'.tm-cant',11);await h.click('#tm-guardar');assert.match(h.$('#tm-err').textContent,/No alcanza el stock/);
},data=>base(data,{estado:'esperando_cobro'})));

test('cierre ya rendido: se actualiza con la corrección y conserva los números originales',()=>{
 const fila=(id,medio,base)=>({id:'cobro:'+id,source:'cobro',sourceId:id,direccion:'ingreso',estado:'Confirmado',medio,base,interes:0,monto:base,fecha:'2026-12-22',hora:'10:00'});
 const record={id:'c1',esperado:1500,contado:1500,eventos:[{tipo:'correccion_venta',pedidoNumero:1,efectivo:-400,cambios:[{movimientoId:'m1',antes:{medio:'Efectivo',monto:1000,recargo:0},despues:{medio:'Efectivo',monto:600,recargo:0}},{movimientoId:'m9',nuevo:true,hora:'10:00',usuario:'Cajera',despues:{medio:'Transferencia',monto:400,recargo:0}}]},{tipo:'ajuste_rendicion',efectivo:99}]};
 record.detalleCierre={caja:'pos',sucursal:'qa',fecha:'2026-12-22',rows:[fila('m1','Efectivo',1000),fila('m2','Efectivo',500)],totals:{cobrado:1500,medios:[]}};
 assert.equal(cierreEfectivoCorregido(record),-400);
 const r=withSaleCorrections({movimientosCaja:[]},structuredClone(record.detalleCierre),record);
 assert.deepEqual(r.rows.map(x=>[x.medio,x.base,x.estado]),[['Efectivo',600,'Confirmado'],['Efectivo',500,'Confirmado'],['Transferencia',400,'A acreditar']]);assert.equal(r.totals.cobrado,1100);assert.equal(r.totals.pendiente,400);assert.equal(r.corteOriginal.cobrado,1500);assert.equal(r.correcciones,1);
 if(closedReport){const v=closedReport({movimientosCaja:[{id:'m9',medioPago:'Transferencia',acreditacion:'acreditada',monto:400}]},record);assert.equal(v.totals.cobrado,1500);assert.equal(v.corteOriginal.cobrado,1500);}
 assert.equal(record.detalleCierre.rows[0].base,1000);assert.equal(withSaleCorrections({},record.detalleCierre,{eventos:[]}),record.detalleCierre);
});

test('mes de ganancias cerrado: el costo de lo agregado después cae en el mes abierto',()=>{
 const item={codigo:'A',cantidad:1,precio:100000,costo:70000},s={configuracion:{},productos:[{codigo:'A',costo:70000}],pedidos:[{numero:1,estado:'pagado',subtotal:100000,descuento:0,total:100000,items:[item],fecha:'01/10/2026'}],pedidosVenta:[],usuarios:[],notasCredito:[],movimientosManuales:[],movimientosCaja:[{id:'m',tipo:'venta',canal:'pos',pedidoNumero:1,medioPago:'Efectivo',monto:100000,fecha:'01/10/2026'}]};
 const datos={socios:[],gastos:[],retiros:[],meses:[]},ver=()=>buildProfitSharing(s,datos,'15/12/2026'),oct=ver().months.find(m=>m.periodo==='2026-10');assert.equal(oct.ganancia,30000);
 datos.meses=[{periodo:'2026-10',distribuible:oct.distribuible,partes:[],cerradoEn:'2026-11-05T12:00:00Z',resumen:{...structuredClone(oct),congelado:{'pos:1':[70000,0]}}}];
 const antes=ver().months.find(m=>m.periodo==='2026-11')?.ajustes??0;assert.equal(antes,0);
 Object.assign(item,{cantidad:2,agregados:[{cantidad:1,en:'2026-11-20T12:00:00Z'}]});s.pedidos[0].total=s.pedidos[0].subtotal=200000;s.movimientosCaja[0].monto=200000;
 assert.equal(ver().months.find(m=>m.periodo==='2026-11').ajustes,30000,'entraron 100.000 más y costaron 70.000');
});
