import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';

// 29/12/2026: módulo Gastos. Todo gasto resta una sola vez de la ganancia; pagar mercadería o su flete no la mueve.
const {buildProfitSharing}=createTsLoader()(root+'/packages/shared/src/profit-sharing.ts');
const {isPurchaseOutflow,esComisionVendedor}=createTsLoader()(root+'/packages/shared/src/expenses.ts');
const d0=new Date(),dos=n=>String(n).padStart(2,'0'),hoy=d0.getFullYear()+'-'+dos(d0.getMonth()+1)+'-'+dos(d0.getDate()),mes=hoy.slice(0,7);
const antes=new Date(d0.getFullYear(),d0.getMonth()-1,1),anterior=antes.getFullYear()+'-'+dos(antes.getMonth()+1);
const plano=s=>s.replace(/\u00a0/g,' ').replace(/\s+/g,' ');
const txt=s=>{const e=document.querySelector(s);assert.ok(e,s);return plano(e.textContent);};
const no=s=>assert.equal(document.querySelector(s),null,s);
const espera=()=>new Promise(r=>setTimeout(r,25));
const man=(id,categoria,monto,x={})=>({id,caja:'pos',tipo:'egreso',sucursal:'qa',monto,descripcion:'Asiento '+id,categoria,fecha:hoy,hora:'09:00',usuario:'QA',...x});
const seed=(x={},rol,extra)=>data=>{const t=data.tables;t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];t.categorias=[{nombre:'Materiales'}];
 t.productos=[{codigo:'A',nombre:'Producto A',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',publicado:false,por_encargo:false,metadata:{ivaPct:0}}];
 t.stock_sucursal=[{id:'["A","qa"]',producto_codigo:'A',sucursal:'qa',cantidad:0}];
 t.proveedores=[{id:'prov',nombre:'Proveedor QA',rubros:[],modalidades:['Transferencia','Efectivo'],plazo_dias:30,activo:true}];
 t.empleados=[{id:'emp',nombre:'Juan Chofer',sucursal:'qa',activo:true}];
 t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:50000,usuario:'Cajera QA',turno:'mañana',fecha_apertura:hoy,hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];
 t.movimientos_proveedor=[{id:'FAC',proveedor_id:'prov',tipo:'factura',fecha:hoy,usuario:'QA',detalle:'',neto:100000,iva:0,total:100000,comprobante:'FAC',vencimiento:hoy}];
 data.reparto={socios:[{id:'s1',nombre:'Ana',perfilId:null,porcentaje:50,activo:true}],gastos:[],retiros:[],meses:[]};
 Object.assign(t,x);if(rol){if(rol==='dueno_lectura'){const d=t.roles.find(r=>r.id==='dueno');t.roles.push({id:rol,nombre:'Dueño (solo lectura)',sistema:true,modulos:[...d.modulos],acciones:['verMontos','verPrecios','verCostos','reporteGlobal']});}data.profiles[0].rol_id=rol;data.identity={role:rol==='admin_general'?'admin':'staff',roleId:rol};}extra?.(data);};
const manuales=h=>h.data.tables.movimientos_manuales||[];
const turno=h=>h.data.tables.caja_movimientos||[];
const abrir=async h=>{await h.nav('gastos');await espera();};
const cargar=async(h,{monto,rubro,det,origen,emp})=>{await h.click('#gs-nuevo');h.enter('#gf-monto',String(monto));await h.change('#gf-rubro',rubro);h.enter('#gf-det',det);if(origen)await h.change('#gf-origen',origen);if(emp)h.$('#gf-emp').value=emp;await h.click('#gf-ok');await espera();};

test('la ganancia baja una vez por gasto; pagar a un proveedor o el flete de una compra no la mueve',()=>{
 const base={productos:[],usuarios:[],pedidos:[],pedidosVenta:[],movimientosCaja:[],notasCredito:[],cheques:[],cuentasCorrientes:{},adelantos:[],empleados:[{id:'e',nombre:'Juan'}],configuracion:{},ordenesCompra:[{id:'oc',estado:'recibida'},{id:'can',estado:'cancelada'}],movimientosManuales:[]};
 const m=(id,categoria,monto,x={})=>({id,tipo:'egreso',categoria,monto,fecha:'05/10/2026',descripcion:id,...x});
 const gasto=(manuales,x={},gastos=[])=>{const r=buildProfitSharing({...base,movimientosManuales:manuales,...x},{socios:[],gastos,retiros:[],meses:[]},'15/12/2026').months.find(q=>q.periodo==='2026-10');return r?[r.gastos,r.sueldos,r.gastosFuera]:[0,0,0];};
 assert.deepEqual(gasto([m('luz','Servicios',100)]),[100,0,0]);
 assert.deepEqual(gasto([m('luz','Servicios',100),m('p','Pago a proveedor',900,{pagoProveedorId:'x'}),m('f','Flete de compra',50,{ocId:'oc'})]),[100,0,0]);
 assert.deepEqual(gasto([m('f','Flete de compra',50,{ocId:'can'})]),[50,0,0],'el flete de una compra cancelada no quedó en ningún costo');
 assert.deepEqual(gasto([],{},[{id:'g',fecha:'2026-10-05',monto:70,detalle:'x'}]),[0,0,70]);
 // Adelanto fuera de caja: se pierde si no se cuenta, porque el sueldo después solo anota el neto.
 const ad={id:'a',empleadoId:'e',monto:30,fecha:'05/10/2026'};
 assert.deepEqual(gasto([],{adelantos:[ad]}),[0,30,0]);
 assert.deepEqual(gasto([],{adelantos:[{...ad,anulado:true}]}),[0,0,0]);
 assert.deepEqual(gasto([m('mm','Sueldos',30,{descripcion:'Adelanto de sueldo · Juan'})],{adelantos:[{...ad,manualId:'mm'}]}),[0,30,0],'el que salió de la caja no se cuenta dos veces');
 assert.deepEqual(gasto([m('mm','Sueldos',30,{descripcion:'Adelanto de sueldo · Juan'})],{adelantos:[ad]}),[0,30,0],'uno viejo, sin vínculo, tampoco');
 assert.equal(isPurchaseOutflow(base,{categoria:'Servicios'}),false);
});

test('junta todo el mes, separa sueldos y viáticos, filtra y no muestra retiros ni pagos de mercadería',async()=>withSystem(async h=>{
 await abrir(h);
 assert.match(txt('#gs-total'),/21\.500/);assert.match(txt('#gs-sueldos'),/12\.000/);assert.match(txt('#gs-viaticos'),/1\.500/);assert.match(txt('#gs-otros'),/8\.000/);
 for(const id of ['ret','pp','fl'])no('[data-gsfila="'+id+'"]');
 assert.match(txt('[data-gsfila="g1"]'),/Alquiler.*Cuentas del Dueño.*5\.000/);
 await h.change('#gs-origen','dueno');assert.match(txt('#gs-total'),/5\.000/);await h.change('#gs-origen','');
 await h.change('#gs-rubro','Combustible');assert.match(txt('#gs-total'),/3\.000/);
 await h.change('#gs-rubro','');await h.click('#gs-ant');assert.match(txt('#gs-tabla'),/Fecha/);assert.match(txt('#gs-total'),/\$ ?0/);
},seed({ordenes_compra:[{id:'oc',numero:7,proveedor_id:'prov',sucursal:'qa',fecha:hoy,estado:'enviada',pago:{}}],
 movimientos_manuales:[man('naf','Combustible',3000),man('sue','Sueldos',12000),man('via','Viáticos',1500),man('ret','Retiro del dueño',9000),man('pp','Pago a proveedor',7000),man('fl','Flete de compra',800,{metadata:{ocId:'oc'}})]},null,
 data=>data.reparto.gastos.push({id:'g1',fecha:hoy,monto:5000,detalle:'Galpón',rubro:'Alquiler',sucursal:'qa',medio:'Transferencia',comprobante:'',empleadoId:null,anulado:false}))));

test('un gasto de caja se descuenta del turno; anularlo devuelve la plata',async()=>withSystem(async h=>{
 await abrir(h);await cargar(h,{monto:2500,rubro:'Limpieza',det:'Lavandina',origen:'caja_pos'});
 const [m]=manuales(h);assert.equal(m.monto,2500);assert.equal(m.categoria,'Limpieza');assert.equal(m.caja,'pos');assert.equal(turno(h).filter(x=>x.metadata?.manualId===m.id).length,1);
 assert.equal(h.data.reparto.gastos.length,0);assert.match(txt('#gs-total'),/2\.500/);
 await h.click('[data-gsanular]');await espera();
 assert.equal(manuales(h).length,2);const r=manuales(h).find(x=>x.tipo==='ingreso');assert.equal(r.metadata.reversoDe,m.id);assert.equal(h.commits.at(-1).operation,'cash.reverse');
 assert.match(txt('#gs-total'),/\$ ?0/);
},seed()));

test('de las cuentas del Dueño: guarda rubro, medio y empleado del viático sin tocar la caja, y avisa si el mes está cerrado',async()=>withSystem(async h=>{
 await abrir(h);await h.click('#gs-nuevo');assert.equal(h.$('#gf-origen').value,'dueno');assert.equal(h.$('#gf-emp-campo').hidden,true);
 h.enter('#gf-monto','4000');await h.change('#gf-rubro','Comida y viáticos');assert.equal(h.$('#gf-emp-campo').hidden,false);h.enter('#gf-det','Viaje a Córdoba');
 await h.click('#gf-ok');assert.equal(h.data.reparto.gastos.length,0,'falta el empleado');
 h.$('#gf-emp').value='emp';h.$('#gf-fecha').value=anterior+'-10';await h.$('#gf-fecha').onchange();assert.match(txt('#gf-fecha-nota'),/ya está cerrado.*primer mes abierto/);
 h.$('#gf-medio').value='Cheque';await h.click('#gf-ok');await espera();
 const [g]=h.data.reparto.gastos;assert.equal(g.fecha,anterior+'-10');assert.equal(g.rubro,'Comida y viáticos');assert.equal(g.empleadoId,'emp');assert.equal(g.medio,'Cheque');assert.equal(g.sucursal,'qa');
 assert.equal(manuales(h).length,0);assert.equal(h.commits.length,0);assert.match(txt('#gs-tabla'),/Juan Chofer · Viaje a Córdoba/);
},seed({},null,data=>data.reparto.meses.push({periodo:anterior,distribuible:0,partes:[],resumen:{resultado:0,propio:0,ajustes:0,arrastre:0,congelado:{}}}))));

test('quién entra: el Administrador general carga desde la caja y no ve los del Dueño; el de solo lectura mira; el resto no',async()=>{
 const conGasto=data=>data.reparto.gastos.push({id:'g1',fecha:hoy,monto:5000,detalle:'Privado',rubro:'Alquiler',anulado:false});
 await withSystem(async h=>{await abrir(h);assert.match(txt('[data-gs-aviso]'),/No incluye/);assert.doesNotMatch(txt('#content'),/Privado|5\.000/);
  await h.click('#gs-nuevo');assert.deepEqual([...h.$('#gf-origen').options].map(o=>o.value),['caja_pos']);},seed({},'admin_general',conGasto));
 await withSystem(async h=>{await abrir(h);assert.match(txt('#gs-tabla'),/Privado/);no('#gs-nuevo');no('[data-gsanular]');},seed({},'dueno_lectura',conGasto));
 await withSystem(async()=>{const e=document.querySelector('.nav-item[data-nav="gastos"]');assert.ok(!e||e.classList.contains('hidden-role'));},seed({},'administrativo',conGasto));
});

const pagar=async(h,origen)=>{await h.nav('proveedores');await h.click('.prov-ver[data-pvid="prov"]');await h.click('#pv-pagar');const e=h.$('#pp-monto');e.value='20000';e.dispatchEvent(new window.Event('input',{bubbles:true}));await h.change('#pp-medio','Efectivo');if(origen)h.$('#pp-origen').value=origen;await h.click('#pp-ok');await espera();};
const pagos=h=>h.data.tables.movimientos_proveedor.filter(m=>m.tipo==='pago');
test('pagar a un proveedor en efectivo obliga a decir de dónde sale; de la caja se descuenta y al anular vuelve',async()=>withSystem(async h=>{
 await pagar(h);assert.equal(pagos(h).length,0,'sin origen no guarda');
 h.$('#pp-origen').value='caja_pos';await h.click('#pp-ok');await espera();
 const [p]=pagos(h),[m]=manuales(h);assert.equal(m.categoria,'Pago a proveedor');assert.equal(m.monto,20000);assert.equal(m.metadata.pagoProveedorId,p.id);assert.equal(p.metadata.cajaManualId,m.id);assert.equal(turno(h).length,1);
 await abrir(h);assert.match(txt('#gs-total'),/\$ ?0/);
 await h.nav('proveedores');await h.click('.prov-ver[data-pvid="prov"]');await h.click('.pp-anular');
 h.$('#an-motivo').value='pago cargado por error';await h.click('#an-ok');await espera();
 const v=manuales(h).find(x=>x.tipo==='ingreso');assert.ok(v,'vuelve a la caja');assert.equal(v.metadata.reversoDe,m.id);assert.equal(v.monto,20000);
},seed()));
test('pagar con plata del Dueño no toca la caja',async()=>withSystem(async h=>{await pagar(h,'dueno');assert.equal(pagos(h).length,1);assert.equal(pagos(h)[0].metadata.origenPago,'dueno');assert.equal(manuales(h).length,0);},seed()));

const conCompra=x=>({ordenes_compra:[{id:'oc',numero:7,proveedor_id:'prov',sucursal:'qa',fecha:hoy,estado:'enviada',factura_id:'FAC',pago:{modalidad:'Transferencia',plazoDias:30,flete:5000,...x}}],
 orden_compra_items:[{id:'["oc",0]',orden_compra_id:'oc',orden:0,codigo:'A',nombre:'Producto A',cantidad:10,cantidad_recibida:0,costo_unitario:10000,metadata:{ivaPct:0}}]});
const verCompra=async h=>{await h.nav('compras');await h.click('.oc-ver');await espera();};
test('el flete aparte se paga desde la compra, una sola vez, y no figura como gasto',async()=>withSystem(async h=>{
 await verCompra(h);await h.click('#oc-flete-pagar');h.$('#fl-origen').value='caja_pos';await h.click('#fl-ok');await espera();
 const [m]=manuales(h);assert.equal(m.categoria,'Flete de compra');assert.equal(m.monto,5000);assert.equal(m.metadata.ocId,'oc');assert.equal(h.commits.at(-1).operation,'cash.entry');assert.equal(turno(h).length,1);
 no('#oc-flete-pagar');assert.match(txt('#oc-flete-pagado'),/Flete pagado.*5\.000.*Caja de mostrador/);
 await h.click('#oc-flete-anular');await espera();assert.ok(h.$('#oc-flete-pagar'));assert.equal(manuales(h).at(-1).metadata.reversoDe??manuales(h)[0].metadata.reversoDe,m.id);
 await h.click('#oc-flete-pagar');h.$('#fl-origen').value='dueno';await h.click('#fl-ok');await espera();assert.equal(manuales(h).filter(x=>x.caja==='externa').length,1);assert.equal(turno(h).length,2);
 await abrir(h);assert.match(txt('#gs-total'),/\$ ?0/);
},seed(conCompra())));
test('si el flete vino en la boleta del proveedor no se ofrece pagarlo aparte',async()=>withSystem(async h=>{await verCompra(h);no('#oc-flete-pagar');},seed(conCompra({fleteEn:'boleta',fleteBoleta:true}))));
test('con la caja cerrada no se carga el gasto, ni se anula uno que salió de ella',async()=>withSystem(async h=>{
 await abrir(h);await h.click('[data-gsanular]');await espera();assert.equal(manuales(h).length,1,'no hay caja a la que devolver');
 await h.click('#gs-nuevo');assert.match(txt('#gf-origen-nota'),/No hay una caja abierta/);h.enter('#gf-monto','100');await h.change('#gf-rubro','Limpieza');h.enter('#gf-det','Lavandina');await h.click('#gf-ok');await espera();
 assert.equal(manuales(h).length,1);assert.equal(h.commits.length,0);
},seed({movimientos_manuales:[man('naf','Combustible',3000)]},'admin_general',data=>{data.tables.cajas[0].abierta=false;})));
const rubros=h=>{const c=h.data.tables.configuracion_empresa[0];return c.rubrosGastos??c.rubros_gastos??c.metadata?.rubrosGastos;};
const boton=(r,accion)=>`[data-rubro="${r}"] [data-rubro-${accion}]`;
test('los rubros se editan desde Gastos; al renombrar, lo ya cargado se ve con el nombre nuevo',async()=>withSystem(async h=>{
 await abrir(h);no('#gs-rubros-editar');await h.click('#gs-rubros-ver');
 h.$('#cfg-gasto-nuevo').value='Publicidad';await h.click('#cfg-gasto-add');await espera();assert.ok(rubros(h).some(r=>r.nombre==='Publicidad'));
 no(boton('Retiro del dueño','renombrar'));no(boton('Comisiones de vendedores','renombrar'));no(boton('Combustible','quitar'));
 await h.click(boton('Combustible','renombrar'));h.$('#gr-nombre').value='limpieza';await h.click('#gr-guardar');await espera();assert.ok(rubros(h).some(r=>r.nombre==='Combustible'),'ese nombre ya existe');
 h.$('#gr-nombre').value='Nafta y gasoil';await h.click('#gr-guardar');await espera();
 assert.deepEqual(rubros(h).find(r=>r.nombre==='Nafta y gasoil').antes,['Combustible']);assert.equal(manuales(h)[0].categoria,'Combustible','el asiento no se toca');
 assert.match(txt('[data-gsfila="naf"]'),/Nafta y gasoil/);assert.match(txt('[data-gsfila="g1"]'),/Nafta y gasoil/);assert.match(txt('[data-rubro="Nafta y gasoil"]'),/2 gastos/);
 h.$('#cfg-gasto-nuevo').value='Combustible';await h.click('#cfg-gasto-add');await espera();assert.ok(!rubros(h).some(r=>r.nombre==='Combustible'),'mezclaría el historial');
 await h.click(boton('Publicidad','archivar'));await espera();await h.click('#gs-nuevo');const ops=[...h.$('#gf-rubro').options].map(o=>o.textContent);assert.ok(ops.includes('Nafta y gasoil'));assert.ok(!ops.includes('Publicidad'));assert.ok(!ops.includes('Combustible'));
},seed({movimientos_manuales:[man('naf','Combustible',3000)]},null,data=>data.reparto.gastos.push({id:'g1',fecha:hoy,monto:500,detalle:'Tanque',rubro:'Combustible',anulado:false}))));
test('quien no edita la configuración no ve «Editar rubros»',async()=>withSystem(async h=>{await abrir(h);no('#gs-rubros-ver');},seed({},'dueno_lectura')));
test('una comisión bancaria es un gasto; la comisión de un vendedor no resta dos veces',()=>{
 for(const r of ['Comisiones de vendedores','Comisión','comisión a los vendedores'])assert.equal(esComisionVendedor(r),true,r);
 for(const r of ['Comisión bancaria','Comisiones del banco','Limpieza',undefined])assert.equal(esComisionVendedor(r),false,String(r));
});
