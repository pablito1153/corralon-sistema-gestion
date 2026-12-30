// 23/12/2026 · Perfil «Dueño (solo lectura)»: ve todo, prepara ventas y no tiene ningún botón para cambiar datos. La barrera real está en la base: supabase/tests/dueno-solo-lectura.sql.
import test from 'node:test';import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';
const hoy=new Date().toISOString().slice(0,10);
const base=rol=>data=>{const t=data.tables;t.sucursales=[{id:'qa',nombre:'QA',activa:true},{id:'q2',nombre:'QA2',activa:true}];t.categorias=[{id:'Mat',nombre:'Mat'}];t.unidades=[{id:'Bolsa',nombre:'Bolsa'}];
 t.productos=[{codigo:'A',nombre:'Arena',categoria:'Mat',unidad:'Bolsa',costo:10,estado:'activo',metadata:{}}];t.stock_sucursal=[{id:'["A","qa"]',producto_codigo:'A',sucursal:'qa',cantidad:5}];
 t.clientes=[{id:'c1',nombre:'Ana',limite_credito:100}];t.proveedores=[{id:'pv',nombre:'Prov',rubros:[]}];t.obras=[{id:'o1',cliente_id:'c1',nombre:'Obra',direccion:'x'}];
 t.combos=[{id:'k',nombre:'Combo',precio:5,publicado:true}];t.combo_componentes=[{id:'["k",0]',combo_id:'k',codigo:'A',cantidad:1}];
 t.ordenes_compra=[{id:'oc',numero:1,proveedor_id:'pv',sucursal:'qa',fecha:hoy,estado:'enviada',usuario:'x'}];t.orden_compra_items=[{id:'["oc",0]',orden_id:'oc',codigo:'A',nombre:'Arena',cantidad:3,costo:10}];
 t.empleados=[{id:'e1',nombre:'Emp',puesto:'Peon',sucursal:'qa',activo:true}];t.vehiculos=[{id:'v1',nombre:'Camion',activo:true}];
 t.ventas=[{numero:1,cliente_id:'c1',sucursal:'qa',vendedor:'Z',vendedor_id:'z',estado:'esperando_cobro',subtotal:10,descuento:0,total:10,fecha:hoy,hora:'10:00',entrega:{tipo:'retiro'}},{numero:2,cliente_id:'c1',sucursal:'qa',vendedor:'Z',estado:'pagado',subtotal:10,descuento:0,total:10,fecha:hoy,hora:'10:00',entrega:{tipo:'retiro'}}];
 t.venta_items=[1,2].map(n=>({id:`[${n},0]`,venta_numero:n,codigo:'A',nombre:'Arena',cantidad:1,precio:10,costo:5,es_combo:false,componentes:[]}));
 t.movimientos_caja=[{id:'m1',pedido_numero:2,tipo:'venta',canal:'pos',sucursal:'qa',medio_pago:'Transferencia',acreditacion:'pendiente',monto:10,fecha:hoy,hora:'10:00',metadata:{ordenante:'Beto'}}];
 t.cheques=[{id:'ch',tipo:'tercero',numero:'1',banco:'B',monto:5,estado:'en_cartera',fecha_cobro:hoy,sucursal:'qa',cliente_id:'c1',historial:[]}];
 t.cuenta_corriente_movimientos=[{id:'["c1",0]',cliente_id:'c1',fecha:hoy,tipo:'venta',monto:50,comprobante:'#9'}];
 t.movimientos_proveedor=[{id:'f1',proveedor_id:'pv',tipo:'factura',fecha:hoy,comprobante:'A1',neto:100,iva:0,total:100,vencimiento:hoy}];
 t.entregas=[{id:'en',pedido_numero:2,cliente_id:'c1',sucursal:'qa',direccion:'x',fecha_prevista:hoy,estado:'pendiente',historial:[],metadata:{tipo:'reparto',despacho:'galpon'}}];t.entrega_items=[{id:'["en",0]',entrega_id:'en',codigo:'A',nombre:'Arena',cantidad:1,precio:10,costo:5}];
 data.reparto={socios:[{id:'s1',nombre:'Ana',perfilId:null,porcentaje:50,activo:true}],gastos:[],retiros:[],meses:[]};
 const d=t.roles.find(r=>r.id==='dueno');t.roles.push({id:'dueno_lectura',nombre:'Dueño (solo lectura)',sistema:true,modulos:[...d.modulos],acciones:['verMontos','verPrecios','verCostos','reporteGlobal','comprobantesTodos','alertasStock','descuentoManual','pedidoCrear']});
 data.profiles[0].rol_id=rol;data.identity={role:rol==='dueno'?'owner':'staff',roleId:rol};};

const espera=()=>new Promise(r=>setTimeout(r,25));
const modulos=()=>[...document.querySelectorAll('.nav-item:not(.hidden-role)')].map(e=>e.dataset.nav);
/* Botones que cambian datos. Si aparece uno nuevo en estas pantallas, hay que ocultárselo a este perfil. */
const ESCRIBE=['#cli-importar','#inv-nuevo','#inv-importar','#inv-cat-nueva','.cat-ren','#cfg-nueva-oferta','#inv-nuevo-combo','.combo-edit','#oc-nueva','#prov-nuevo','#prov-importar','#prov-editar','#pv-pagar','#pv-factura','.sueldo-pagar','#rg-cerrar','#rg-gasto','#rg-socio','#rg-retiro','[data-rgsocio]','[data-rganular]','.entrega-ya','.entrega-parcial','#lp-aplicar','.lp-sel','#cd-abrir','#cobro-confirmar','#cobro-cancelar'];
test('ve los mismos módulos que el Dueño y en ninguno aparece un botón que cambie datos',async()=>{
 let dueno;await withSystem(async()=>{dueno=modulos();},base('dueno'));
 await withSystem(async h=>{assert.deepEqual(modulos(),dueno);
  await h.nav('caja');assert.equal(h.$('.caja-ver').textContent,'Ver');await h.click('.caja-ver');for(const s of ESCRIBE)assert.equal(document.querySelector(s),null,'venta: '+s);await h.close();
  for(const m of dueno){await h.nav(m);await espera();const n=document.querySelectorAll('#content .tab-btn').length;
   for(let i=0;i<Math.max(1,n);i++){if(m!=='pos'&&i){const t=document.querySelectorAll('#content .tab-btn')[i];if(!t)continue;await h.click(t);await espera();}
    for(const s of ESCRIBE)assert.equal(document.querySelector('#content '+s),null,m+' pestaña '+i+': '+s);}}
  await h.nav('clientes');await h.click('.cli-ver');assert.doesNotMatch(h.$('#modal-overlay').textContent,/Editar datos|Nueva obra/);
  assert.equal(h.commits.length,0);
 },base('dueno_lectura'));
});
test('puede preparar una venta y mandarla a Caja',()=>withSystem(async h=>{
 await h.nav('pos');await h.click('.product-pick[data-codigo="A"] .pick-add');await h.change('#pos-cliente','c1');await h.click('#pos-submit');
 const v=h.data.tables.ventas.find(x=>x.numero>2);assert.ok(v);assert.equal(v.estado,'esperando_cobro');assert.equal(h.commits.at(-1).operation,'sale.prepare');
},base('dueno_lectura')));
