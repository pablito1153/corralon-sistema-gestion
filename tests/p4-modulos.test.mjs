import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// P4 · Clientes, Cuentas corrientes, Proveedores, Compras, Acopios, Despacho (búsqueda), Cheques (exportación) y Configuración (navegación).
const tick=(ms=0)=>new Promise(r=>setTimeout(r,ms));
const hoyAr=new Date().toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'});
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const dia=n=>{const x=new Date();x.setDate(x.getDate()+n);return x;};
const fechaAr=n=>dia(n).toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'});
function base(data,{rol='dueno'}={}){
 const t=data.tables;data.profiles[0].rol_id=rol;
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 t.clientes=[
  {id:'c1',nombre:'Zárate Ana',dni:'20123456783',telefono:'3856-111222',localidad:'Centro',limite_credito:100000},
  {id:'c2',nombre:'Álvarez Luis',dni:'',telefono:'',localidad:'Norte',limite_credito:0},
  {id:'c3',nombre:'Bravo Marta',dni:'30111222',telefono:'3856-999000',localidad:'Sur',limite_credito:5000}];
 t.cuenta_corriente_movimientos=[
  {id:'["c1",0]',cliente_id:'c1',orden:0,fecha:fechaAr(-10),tipo:'venta',monto:60000,comprobante:'V-1',usuario:'x'},
  {id:'["c1",1]',cliente_id:'c1',orden:1,fecha:fechaAr(-3),tipo:'pago',monto:10000,comprobante:'R-1',usuario:'x'},
  {id:'["c3",0]',cliente_id:'c3',orden:0,fecha:fechaAr(-1),tipo:'venta',monto:8000,comprobante:'V-2',usuario:'x'}];
 t.proveedores=[{id:'p1',nombre:'Zeta SA',cuit:'30-1',contacto:'Pedro',telefono:'3856-100100',rubros:['Cementos'],modalidades:['Efectivo'],plazo_dias:30},{id:'p2',nombre:'Alfa SRL',cuit:'30-2',contacto:'Sara',telefono:'',rubros:['Hierros'],modalidades:['Efectivo'],plazo_dias:0}];
 t.movimientos_proveedor=[{id:'pm1',proveedor_id:'p1',tipo:'factura',fecha:fechaAr(-40),neto:1000,iva:210,total:1210,vencimiento:fechaAr(-5),detalle:'OC-1',comprobante:'F-1',orden:0}];
 t.productos=[{codigo:'P',nombre:'Cemento QA',categoria:'Materiales',unidad:'Unidad',costo:100,estado:'activo',por_encargo:false}];
 t.ordenes_compra=[{id:'oc1',numero:1,proveedor_id:'p1',sucursal:'qa',fecha:fechaAr(-40),estado:'recibida',factura_id:'pm1',pago:{modalidad:'Cuenta corriente',plazoDias:30,ivaPct:21},orden:0},{id:'oc2',numero:2,proveedor_id:'p2',sucursal:'qa',fecha:fechaAr(-1),estado:'enviada',orden:1}];
 t.orden_compra_items=[{id:'["oc1",0]',orden_compra_id:'oc1',codigo:'P',nombre:'Cemento QA',cantidad:10,cantidad_recibida:10,costo_unitario:100},{id:'["oc2",0]',orden_compra_id:'oc2',codigo:'P',nombre:'Cemento QA',cantidad:5,cantidad_recibida:0,costo_unitario:100}];
 t.acopios=[{id:'a1',cliente_id:'c1',sucursal:'qa',fecha:hoyAr,total_venta:1000,historial:[],orden:0},{id:'a2',cliente_id:'c3',sucursal:'qa',fecha:hoyAr,total_venta:500,historial:[],orden:1}];
 t.acopio_materiales=[{id:'["a1",0]',acopio_id:'a1',codigo:'P',nombre:'Cemento QA',comprado:10,retirado:4,orden:0},{id:'["a2",0]',acopio_id:'a2',codigo:'P',nombre:'Ladrillos',comprado:5,retirado:5,orden:0}];
 t.entregas=[{id:'e1',cliente_id:'c1',sucursal:'qa',direccion:'Calle Larga 1',fecha_prevista:iso(dia(0)),estado:'pendiente',observaciones:'',historial:[{estado:'pendiente',fecha:hoyAr,usuario:'x'}],metadata:{tipo:'inmediata',despacho:'galpon'}},{id:'e2',cliente_id:'c3',sucursal:'qa',direccion:'Otra 22',fecha_prevista:iso(dia(0)),estado:'pendiente',observaciones:'',historial:[{estado:'pendiente',fecha:hoyAr,usuario:'x'}],metadata:{tipo:'inmediata',despacho:'galpon'}}];
 t.entrega_items=[{id:'["e1",0]',entrega_id:'e1',codigo:'P',nombre:'Cemento QA',cantidad:2,orden:0},{id:'["e2",0]',entrega_id:'e2',codigo:'P',nombre:'Hierro del 8',cantidad:1,orden:0}];
 t.cheques=[{id:'ch1',tipo:'tercero',numero:'555',banco:'Banco X',monto:5000,estado:'en_cartera',librador:'Juan',fecha_emision:fechaAr(-2),fecha_cobro:fechaAr(10),sucursal:'qa',orden:0}];
}
const conRolSin=(quitar)=>data=>{base(data);const r=structuredClone(data.tables.roles.find(x=>x.id==='dueno'));r.id='sin_x';r.acciones=r.acciones.filter(a=>!quitar.includes(a));data.tables.roles.push(r);data.profiles[0].rol_id='sin_x';};
const capturar=async(h,boton)=>{let blob;const c=URL.createObjectURL,rv=URL.revokeObjectURL,click=window.HTMLAnchorElement.prototype.click;URL.createObjectURL=v=>{blob=v;return 'blob:x';};URL.revokeObjectURL=()=>{};window.HTMLAnchorElement.prototype.click=function(){};try{await h.click(boton);return blob?await blob.text():null;}finally{URL.createObjectURL=c;URL.revokeObjectURL=rv;window.HTMLAnchorElement.prototype.click=click;}};
const nombres=sel=>[...document.querySelectorAll(sel)].map(e=>e.dataset.cid||e.dataset.ccid||e.dataset.pvid||e.dataset.ocid);

test('Clientes: tarjetas que filtran, búsqueda por teléfono, orden y estados de datos incompletos',()=>withSystem(async h=>{
 await h.nav('clientes');
 const n=id=>Number(h.$('.inv-stat[data-cchip="'+id+'"] .inv-stat-n').textContent);
 assert.equal(n('todos'),3);assert.equal(n('cc'),2);assert.equal(n('deuda'),2);assert.equal(n('sindni'),1);assert.equal(n('sintel'),1);
 assert.deepEqual(nombres('.fila-click[data-cid]'),['c2','c3','c1'],'orden alfabético (Álvarez, Bravo, Zárate)');
 await h.click('.inv-stat[data-cchip="sindni"]');assert.deepEqual(nombres('.fila-click[data-cid]'),['c2']);await h.click('.inv-stat[data-cchip="sindni"]');
 h.enter('#cli-search','3856-1112');assert.deepEqual(nombres('.fila-click[data-cid]'),['c1'],'busca por teléfono');
 await h.click('#cli-limpiar');assert.equal(nombres('.fila-click[data-cid]').length,3);
 await h.change('#cli-orden','deuda-desc');assert.equal(nombres('.fila-click[data-cid]')[0],'c1','mayor deuda primero');
 assert.match(h.$('.fila-click[data-cid="c1"]').textContent,/Debe/);assert.match(h.$('.fila-click[data-cid="c2"]').textContent,/Sin DNI/);
 await h.click(document.querySelector('.fila-click[data-cid="c3"] td'));assert.match(document.getElementById('modal-title').textContent,/Bravo Marta/);
},base));

test('Clientes: sin permiso de importes no hay deuda ni orden por deuda; la exportación no incluye saldos',async()=>{
 await withSystem(async h=>{
  await h.nav('clientes');assert.equal(document.querySelector('.inv-stat[data-cchip="deuda"]'),null);assert.ok(![...h.$('#cli-orden').options].some(o=>o.value.startsWith('deuda')));assert.doesNotMatch(h.$('#content').textContent,/Debe/);
  const csv=await capturar(h,'#cli-csv');assert.ok(csv);assert.doesNotMatch(csv,/Saldo|Límite/);assert.equal(csv.trim().split('\r\n').length,4);
 },conRolSin(['verPrecios','verMontos']));
 await withSystem(async h=>{
  await h.nav('clientes');const csv=await capturar(h,'#cli-csv');assert.match(csv,/Saldo/);assert.match(csv,/50000/);
 },base);
});

test('Cuentas corrientes: tarjetas de estado, orden, último pago y saldo corrido en la ficha',()=>withSystem(async h=>{
 await h.nav('cuentascorrientes');
 const n=id=>Number(h.$('.inv-stat[data-ccchip="'+id+'"] .inv-stat-n').textContent);
 assert.equal(n('todos'),2);assert.equal(n('deuda'),2);assert.equal(n('excedido'),1,'Bravo debe 8.000 sobre un límite de 5.000');assert.equal(n('aldia'),0);
 assert.deepEqual(nombres('.fila-click[data-ccid]'),['c3','c1'],'P1/R20: abre en orden alfabético');await h.change('#cc-orden','saldo-desc');assert.deepEqual(nombres('.fila-click[data-ccid]'),['c1','c3'],'mayor saldo primero (50.000 y 8.000)');
 await h.click('.inv-stat[data-ccchip="excedido"]');assert.deepEqual(nombres('.fila-click[data-ccid]'),['c3']);await h.click('.inv-stat[data-ccchip="excedido"]');
 await h.change('#cc-orden','nombre-asc');assert.deepEqual(nombres('.fila-click[data-ccid]'),['c3','c1']);
 assert.match(h.$('.fila-click[data-ccid="c3"]').textContent,/Sin pagos/);
 await h.click(document.querySelector('.fila-click[data-ccid="c1"] td'));
 const saldos=[...document.querySelectorAll('#modal-body tbody tr')].map(r=>r.children[5].textContent.replace(/\D/g,''));
 assert.deepEqual(saldos,['60000','50000'],'P1/R34: saldo corrido en orden cronológico: 60.000 − 10.000 = 50.000');
},base));

test('Cuentas corrientes: la exportación respeta permisos',async()=>{
 await withSystem(async h=>{await h.nav('cuentascorrientes');const csv=await capturar(h,'#cc-csv');assert.match(csv,/Cliente.*Saldo/);assert.equal(csv.trim().split('\r\n').length,3);},base);
 await withSystem(async h=>{await h.nav('cuentascorrientes');assert.equal(document.getElementById('cc-csv'),null);},conRolSin(['ctaCtePago','verMontos']));
});

test('Proveedores: deuda y vencimientos como tarjetas, búsqueda por contacto/teléfono y permisos de importes',async()=>{
 await withSystem(async h=>{
  await h.nav('proveedores');
  const n=id=>Number(h.$('.inv-stat[data-pvchip="'+id+'"] .inv-stat-n').textContent);
  assert.equal(n('todos'),2);assert.equal(n('deuda'),1);assert.equal(n('vencida'),1);assert.equal(n('sintel'),1);
  assert.match(h.$('.inv-stat-valor').textContent,/1\.210/);
  await h.click('.inv-stat[data-pvchip="vencida"]');assert.deepEqual(nombres('.fila-click[data-pvid]'),['p1']);assert.match(h.$('.fila-click[data-pvid="p1"]').textContent,/vencida hace 5 d/);
  await h.click('#prov-limpiar');h.enter('#prov-search','sara');assert.deepEqual(nombres('.fila-click[data-pvid]'),['p2'],'por contacto');
  await h.click('#prov-limpiar');await h.change('#prov-orden','deuda-desc');assert.equal(nombres('.fila-click[data-pvid]')[0],'p1');
 },base);
 await withSystem(async h=>{
  await h.nav('proveedores');assert.equal(document.querySelector('.inv-stat[data-pvchip="deuda"]'),null);assert.equal(document.querySelector('.inv-stat-valor'),null);assert.doesNotMatch(h.$('#content').textContent,/1\.210/);
 },conRolSin(['proveedoresPagos','verMontos']));
});

test('Compras: tarjetas por estado y pago, búsqueda por artículo y proveedor, y exportación',()=>withSystem(async h=>{
 await h.nav('compras');
 const n=id=>Number(h.$('.inv-stat[data-occhip="'+id+'"] .inv-stat-n').textContent);
 assert.equal(n('enviada'),1);assert.equal(n('recibida'),1);assert.equal(n('todas'),2);
 assert.deepEqual(nombres('.fila-click[data-ocid]'),['oc2'],'por defecto: pendientes de recepción');
 await h.click('.inv-stat[data-occhip="todas"]');assert.equal(nombres('.fila-click[data-ocid]').length,2);
 h.enter('#oc-buscar','alfa');assert.deepEqual(nombres('.fila-click[data-ocid]'),['oc2'],'por proveedor');
 h.enter('#oc-buscar','cemento');assert.equal(nombres('.fila-click[data-ocid]').length,2,'por artículo');
 await h.change('#oc-orden','antigua');assert.equal(nombres('.fila-click[data-ocid]')[0],'oc1');
 await h.click(document.querySelector('.fila-click[data-ocid="oc2"] td'));assert.match(document.getElementById('modal-title').textContent,/OC-2/);await h.close();
 const csv=await capturar(h,'#oc-csv');assert.match(csv,/OC.*Proveedor.*Estado/);assert.equal(csv.trim().split('\r\n').length,3);
},base));

test('Compras: sin permiso de importes de proveedores no hay tarjetas de pago ni exportación',()=>withSystem(async h=>{
 await h.nav('compras');assert.equal(document.querySelector('.inv-stat[data-occhip="apagar"]'),null);assert.equal(document.querySelector('.inv-stat-valor'),null);assert.equal(document.getElementById('oc-csv'),null);
},conRolSin(['proveedoresPagos','verMontos','compras'])));

test('Acopios: búsqueda y tarjetas (con material disponible / finalizados)',()=>withSystem(async h=>{
 await h.nav('acopios');
 const n=id=>Number(h.$('.inv-stat[data-achip="'+id+'"] .inv-stat-n').textContent);
 assert.equal(n('todos'),2);assert.equal(n('activos'),1);assert.equal(n('finalizados'),1);
 assert.equal(document.querySelectorAll('.grid .card').length,2);
 await h.click('.inv-stat[data-achip="activos"]');assert.equal(document.querySelectorAll('.grid .card').length,1);assert.match(h.$('.grid .card').textContent,/Zárate/);
 await h.click('#ac-limpiar');h.enter('#ac-buscar','ladrillos');assert.equal(document.querySelectorAll('.grid .card').length,1);assert.match(h.$('.grid .card').textContent,/Bravo/);
 h.enter('#ac-buscar','zzz');assert.match(h.$('.empty-state').textContent,/Ningún acopio coincide/);
},base));

test('Despacho: búsqueda por cliente, dirección o artículo sin tocar contadores ni acciones',()=>withSystem(async h=>{
 await h.nav('entregas');
 const ids=()=>[...document.querySelectorAll('#content .kanban-card')].map(c=>c.dataset.id);
 assert.equal(ids().length,2);const tabAntes=document.querySelector('#content .tab-btn.active').textContent;
 h.enter('#desp-buscar','hierro');assert.deepEqual(ids(),['e2'],'por artículo');
 h.enter('#desp-buscar','larga');assert.deepEqual(ids(),['e1'],'por dirección');
 assert.equal(document.querySelector('#content .tab-btn.active').textContent,tabAntes,'los contadores de las pestañas no cambian');
 await h.click('#desp-limpiar');assert.equal(ids().length,2);assert.equal(h.commits.length,0);
},base));

test('Cheques: exportación solo para quien gestiona cheques',async()=>{
 await withSystem(async h=>{await h.nav('cheques');const csv=await capturar(h,'#ch-csv');assert.match(csv,/Número.*Monto.*Estado/);assert.match(csv,/555/);},base);
 await withSystem(async h=>{await h.nav('cheques');assert.equal(document.getElementById('ch-csv'),null);},conRolSin(['chequesGestionar']));
});

test('Configuración: acceso rápido a cada sección sin alterar su contenido',()=>withSystem(async h=>{
 await h.nav('configuracion');
 const nav=h.$('.cfg-nav');assert.ok(nav.querySelectorAll('button').length>=4);assert.match(nav.textContent,/Unidades de medida/);assert.doesNotMatch(nav.textContent,/Categorías|Combos|Ofertas/,'pasaron a Artículos e inventario');
 assert.equal(document.querySelectorAll('.cfg-nav').length,1,'no se duplica al volver a dibujar');await h.nav('configuracion');assert.equal(document.querySelectorAll('.cfg-nav').length,1);
},base));

test('Usuarios: búsqueda, estado y rol con contadores, sin cambiar las acciones de edición',()=>withSystem(async h=>{
 await h.nav('usuarios');
 const n=id=>Number(h.$('.inv-stat[data-uchip="'+id+'"] .inv-stat-n').textContent);
 assert.equal(n('todos'),2);assert.equal(n('activos'),1);assert.equal(n('inactivos'),1);
 await h.click('.inv-stat[data-uchip="inactivos"]');assert.equal(document.querySelectorAll('.mod-lista tbody tr').length,1);assert.match(h.$('.mod-lista tbody').textContent,/Ex empleado/);
 await h.click('#usr-limpiar');assert.equal(document.querySelectorAll('.mod-lista tbody tr').length,2);
 h.enter('#usr-buscar','zzz');assert.match(h.$('.empty-state').textContent,/Ningún usuario coincide/);await h.click('#usr-limpiar');
 assert.ok(document.querySelector('.usr-editar'));assert.ok(document.getElementById('usr-nuevo'));
},data=>{base(data);const p=structuredClone(data.profiles[0]);p.id='22222222-2222-4222-8222-222222222299';p.nombre='Ex empleado';p.email='ex@qa.invalid';p.rol_id='vendedor_pos';p.activo=false;data.profiles.push(p);}));
