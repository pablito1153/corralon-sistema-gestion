import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {withSystem} from './helpers/system-harness.mjs';

// R35 · inventario automático de TODOS los reportes del catálogo con datos sintéticos mínimos: ninguno falla al abrirse y, en los
// que tienen una columna de fecha con 2 o más filas, las fechas salen en orden cronológico. Genera .cache/r35-inventario.md.
const f=n=>{const x=new Date();x.setDate(x.getDate()-n);return x.toISOString().slice(0,10);};
function seed(d){
  const t=d.tables;d.profiles[0].rol_id='dueno';
  t.categorias=[{nombre:'Materiales'}];t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  t.clientes=[{id:'c',nombre:'Cliente',limite_credito:100000}];
  t.productos=[{codigo:'OK',nombre:'Artículo QA',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:false}];
  t.stock_sucursal=[{id:JSON.stringify(['OK','qa']),producto_codigo:'OK',sucursal:'qa',cantidad:5}];
  t.listas_precios=[{id:'pos',nombre:'Mostrador',margen_pct:20,overrides:{}},{id:'pedidos',nombre:'Pedidos',margen_pct:50,overrides:{}}];
  t.ofertas=[];
  // Mismas fechas desordenadas dentro del mes (días 0 y 1 del mes en curso; si hoy es día 1 solo hay una fecha).
  const ns=[0,1,0];
  t.ventas=ns.map((n,i)=>({numero:i+1,cliente_id:'c',vendedor:'Vend',sucursal:'qa',subtotal:1200,descuento:0,total:1200,descuento_pct:0,estado:'pagado',condicion:'contado',modalidad:'retiro',fecha:f(n),fecha_cobro:f(n),hora:'09:0'+i,entrega:{tipo:'retiro'},metadata:{}}));
  t.venta_items=ns.map((n,i)=>({id:'i'+i,venta_numero:i+1,codigo:'OK',nombre:'Artículo QA',cantidad:1,precio:1200,costo:1000,orden:0,metadata:{}}));
  // Datos ampliados (R35): compras, proveedores, presupuestos, notas de crédito, cheques, gastos, cierres, cuenta corriente, sueldos y stock.
  t.zonas_entrega=[{id:'z1',nombre:'Zona Norte',flete:0,activa:true}];t.clientes[0].zona_id='z1';
  t.proveedores=[{id:'pv1',nombre:'Proveedor QA',cuit:'',contacto:'',telefono:'',email:'',rubros:[],notas:'',condicion_iva:'Responsable inscripto',plazo_dias:0,modalidades:[]}];
  t.ordenes_compra=ns.map((n,i)=>({id:'oc'+i,numero:i+1,proveedor_id:'pv1',sucursal:'qa',fecha:f(n),estado:'recibida',usuario:'Comprador',observaciones:'',pago:{modalidad:'cuenta_corriente',plazoDias:0,ivaPct:21},factura_id:null,pedido_numero:null}));
  t.orden_compra_items=ns.map((n,i)=>({id:'oci'+i,orden_compra_id:'oc'+i,orden:0,codigo:'OK',nombre:'Artículo QA',cantidad:2,cantidad_recibida:2,costo_unitario:900}));
  t.movimientos_proveedor=ns.flatMap((n,i)=>[{id:'mp'+i,proveedor_id:'pv1',tipo:'factura',fecha:f(n),comprobante:'OC-'+(i+1),neto:1800,iva:378,total:2178,vencimiento:f(n-10),oc_id:'oc'+i,detalle:'',usuario:'Comprador',medio:null,cheque_id:null,provisoria:false},{id:'mpp'+i,proveedor_id:'pv1',tipo:'pago',fecha:f(n),comprobante:'P'+i,neto:0,iva:0,total:1000,vencimiento:null,oc_id:'oc'+i,detalle:'',usuario:'Tesorero',medio:'Efectivo',cheque_id:null,provisoria:false}]);
  t.presupuestos=['vigente','convertido','rechazado','rechazado'].map((e,i)=>({numero:'P-'+(i+1),cliente_id:'c',sucursal:'qa',fecha:f(ns[i%3]),fecha_vencimiento:f(ns[i%3]-10),estado:e,pedido_numero:null}));
  t.presupuesto_items=[0,1,2,3].map(i=>({id:'pi'+i,presupuesto_id:'P-'+(i+1),orden:0,codigo:'OK',nombre:'Artículo QA',cantidad:1,precio:1200}));
  t.notas_credito=ns.map((n,i)=>({id:'nc'+i,numero:'NC-'+(i+1),pedido_numero:i+1,cliente_id:'c',sucursal:'qa',fecha:f(n),total:1200,usuario:'Cajera',observacion:'Devolución'}));
  t.nota_credito_items=ns.map((n,i)=>({id:'nci'+i,notas_credit_id:'nc'+i,orden:0,codigo:'OK',cantidad:1,precio:1200}));
  t.cheques=ns.map((n,i)=>({id:'ch'+i,historial:[],tipo:i%2?'emitido':'recibido',numero:'10'+i,banco:'Banco QA',librador:'Cliente',cuit:'',fecha_emision:f(n),fecha_cobro:f(n-5),monto:5000,estado:'en_cartera',origen:'cliente',cliente_id:'c',sucursal:'qa',fecha_ingreso:f(n),endosado_a:null,proveedor_id:null}));
  t.movimientos_manuales=ns.flatMap((n,i)=>[{id:'mg'+i,caja:'pos',tipo:'egreso',sucursal:'qa',monto:300,descripcion:'Gasto QA '+i,fecha:f(n),hora:'10:0'+i,usuario:'Cajera',categoria:'Varios'},{id:'mi'+i,caja:'pos',tipo:'ingreso',sucursal:'qa',monto:200,descripcion:'Ingreso QA '+i,fecha:f(n),hora:'11:0'+i,usuario:'Cajera',categoria:'Varios'}]);
  t.cierres_caja=ns.map((n,i)=>({id:'cc'+i,fecha:f(n),usuario:'Cajera',monto_inicial:1000,esperado:2200,contado:2200,diferencia:0,turno:'mañana',fondo_siguiente:1000,otros_medios:{},estado:'cerrado',controlado_por:null,fecha_control:null,recontado:null,canal:'pos',sucursal:'qa'}));
  t.cuenta_corriente_movimientos=ns.map((n,i)=>({id:'ccm'+i,cliente_id:'c',orden:i,fecha:f(n),tipo:i%2?'cobro':'cargo',monto:1200,comprobante:'#'+(i+1),observacion:'',usuario:'Cajera',concepto:'Venta',numero:i+1}));
  t.empleados=[{id:'em1',nombre:'Empleado QA',puesto:'Cajero',telefono:'',sucursal:'qa',activo:true,licencia:{},cnrt:{}}];
  t.liquidaciones_sueldo=ns.map((n,i)=>({id:'ls'+i,empleado_id:'em1',fecha:f(n),desde:f(n+7),hasta:f(n),bruto:50000,neto:48000,adelantos:2000,usuario:'Dueño',detalle:{},semana_desde:f(n+7),semana_hasta:f(n),jornadas:5}));
  t.movimientos_stock=ns.flatMap((n,i)=>[{id:'ms'+i,codigo:'OK',tipo:'salida',cantidad:1,sucursal:'qa',usuario:'Cajera',observacion:'Salida QA',fecha:f(n),hora:'12:0'+i,costo_unit:1000},{id:'mr'+i,codigo:'OK',tipo:'rotura',cantidad:1,sucursal:'qa',usuario:'Cajera',observacion:'Rotura QA',fecha:f(n),hora:'13:0'+i,costo_unit:1000}]);
  t.movimientos_caja=ns.map((n,i)=>({id:'m'+i,tipo:'venta',canal:'pos',sucursal:'qa',medio_pago:'Efectivo',monto:1200,fecha:f(n),hora:'09:0'+i,usuario:'Cajera',acreditacion:'acreditada',pedido_numero:i+1,pedido_venta_numero:null,metadata:{}}));
}
// Contenido e importes de estos reportes se verifican con escenarios de totales conocidos en otras pruebas (el inventario solo los abre y ordena).
const CONTENIDO={v_tarjeta:'r35-importes-reportes',r_sin_entregar:'r35-importes-reportes',p_pend:'r35-importes-reportes',p_acep:'r35-importes-reportes',p_rech:'r35-importes-reportes',a_critico:'r35-importes-reportes',cc_ventas:'r35-importes-reportes',cc_deudores:'r35-importes-reportes',k_pend_acred:'r35-importes-reportes',k_pend_dom:'r35-importes-reportes',k_sueldos:'payroll-details',k_deuda_contra:'contra-due',k_toba_dia:'toba',k_toba_semana:'toba',k_toba_mes:'toba'};
const num=s=>{const m=/^(\d{2})\/(\d{2})\/(\d{4})/.exec(s);return m?Number(m[3])*10000+Number(m[2])*100+Number(m[1]):null;};
test('R35 · inventario de reportes: abren sin error y respetan el orden cronológico donde hay fechas',()=>withSystem(async h=>{
  await h.nav('reportes');await h.click('[data-rtab2="catalogo"]');
  const ids=[...document.querySelectorAll('.nav-rep')].map(e=>e.dataset.rep);
  assert.ok(ids.length>=40,'catálogo completo: '+ids.length);
  const filas=[],fallas=[];
  for(const id of ids){
    document.querySelectorAll('details.rep-grupo').forEach(d=>d.open=true);
    const el=document.querySelector('.nav-rep[data-rep="'+id+'"]');if(!el){filas.push([id,'(no visible)','—','—']);continue;}
    const titulo=el.textContent.trim();
    try{await h.click('.nav-rep[data-rep="'+id+'"]');}catch(e){fallas.push(id+': '+e.message);filas.push([id,titulo,'ERROR','—']);continue;}
    const tabla=document.querySelector('#content .card:last-child table, #content table');
    const heads=tabla?[...tabla.querySelectorAll('thead th')].map(x=>x.textContent.trim()):[];
    const rows=tabla?[...tabla.querySelectorAll('tbody tr')].map(r=>[...r.cells].map(c=>c.textContent.trim())):[];
    const col=heads.findIndex(x=>/fecha/i.test(x));
    const malos=rows.flat().filter(c=>/(NaN|undefined|Infinity|null)|\[object/.test(c));
    if(malos.length)fallas.push(id+' '+titulo+': valores inválidos en celdas: '+[...new Set(malos)].slice(0,3).join(' / '));
    let orden=rows.length?'agregado/listado sin columna de fecha (el orden cronológico no aplica)':'sin datos con la semilla';
    if(col>=0){const ds=rows.map(r=>num(r[col])).filter(x=>x!=null);
      if(ds.length<2)orden='con fecha, <2 filas (no concluyente)';
      else if(ds.every(x=>x===ds[0]))orden='fechas iguales (no concluyente)';
      else if(ds.every((x,i)=>i===0||x>=ds[i-1]))orden='cronológico ascendente ✔';
      else if(ds.every((x,i)=>i===0||x<=ds[i-1]))orden='descendente (revisar si es intencional)';
      else {orden='DESORDENADO ✘';fallas.push(id+' '+titulo+': fechas desordenadas '+JSON.stringify(rows.map(r=>r[col])));}}
    if(id==='v_dia'&&orden.startsWith('fechas iguales'))orden='fecha única por definición («del día»): el orden no aplica';
    if(CONTENIDO[id]&&/sin datos/.test(orden))orden='contenido e importes verificados en tests/'+CONTENIDO[id]+'.test.mjs (sin datos en esta semilla)';
    else if(CONTENIDO[id])orden+=' · contenido e importes verificados en tests/'+CONTENIDO[id]+'.test.mjs';
    filas.push([id,titulo,rows.length+' filas',orden]);
  }
  const md='# R35 · Inventario de reportes (generado por `tests/r35-inventario-reportes.test.mjs`)\n\nDatos sintéticos ampliados (ventas, cobros, compras, pagos a proveedores, presupuestos, notas de crédito, cheques, gastos, cierres, cuenta corriente, sueldos y stock; 2 fechas, 1 cliente, 1 artículo). Cada reporte debe abrir sin error y sin celdas inválidas (NaN/undefined/Infinity/null). Si tiene columna de fecha con ≥2 fechas distintas, debe estar en orden cronológico; los agregados por artículo/cliente/rubro no tienen orden temporal y se marcan así, no como correctos. «Sin datos con la semilla» = el reporte no pudo ejercitarse y sigue pendiente.\n\n| Reporte | Título | Filas | Orden |\n|---|---|---|---|\n'+filas.map(r=>'| `'+r[0]+'` | '+r[1].replace(/\|/g,'/')+' | '+r[2]+' | '+r[3]+' |').join('\n')+'\n';
  fs.mkdirSync('.cache',{recursive:true});fs.writeFileSync('.cache/r35-inventario.md',md);
  assert.deepEqual(fallas,[],fallas.join('\n'));
},seed));
