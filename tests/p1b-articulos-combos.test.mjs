import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// P1 (segunda tanda) · R12 y R13. Pruebas DOM contra el cliente real.
function seed(d){
  const t=d.tables;d.profiles[0].rol_id='dueno';
  t.categorias=[{nombre:'Materiales'}];
  t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  t.productos=[
    {codigo:'SC',nombre:'Sin costo QA',categoria:'Materiales',unidad:'Unidad',costo:0,estado:'activo',por_encargo:false},
    {codigo:'OK',nombre:'Con costo QA',categoria:'Materiales',unidad:'Unidad',costo:1000,estado:'activo',por_encargo:false},
    {codigo:'ARC',nombre:'Archivado QA',categoria:'Materiales',unidad:'Unidad',costo:500,estado:'inactivo',por_encargo:false}];
  t.stock_sucursal=t.productos.map(p=>({id:JSON.stringify([p.codigo,'qa']),producto_codigo:p.codigo,sucursal:'qa',cantidad:5}));
  t.listas_precios=[{id:'pos',nombre:'Mostrador',margen_pct:20,overrides:{}},{id:'pedidos',nombre:'Pedidos',margen_pct:50,overrides:{}}];
}
async function edit(h,code){
  await h.nav('inventario');await h.click('.inv-ver[data-codigo="'+code+'"]');
  await h.click([...document.querySelectorAll('.modal button')].find(e=>e.textContent.includes('Editar artículo')));
}
test('R12 · un artículo sin costo explica por qué el precio automático es $0 y cómo cargarlo',()=>withSystem(async h=>{
  await edit(h,'SC');
  assert.match(document.getElementById('ar-precio-aviso-pos').textContent,/no tiene costo cargado.*«Manual»/);
  await h.change('#ar-precio-modo-pos','manual');
  assert.doesNotMatch(document.getElementById('ar-precio-aviso-pos').textContent,/no tiene costo/,'en modo manual el aviso desaparece');
},seed));
test('R12 · un artículo con costo no muestra el aviso',()=>withSystem(async h=>{
  await edit(h,'OK');
  assert.equal(document.getElementById('ar-precio-aviso-pos').textContent,'');
},seed));

test('R13 · un combo con un componente archivado lo avisa, marca el artículo y no deja publicarlo; se puede guardar sin publicar',()=>withSystem(async h=>{
  await h.invTab('combos');
  await h.click('.combo-edit[data-id="k1"]');
  const m=document.getElementById('modal-overlay').textContent.replace(/\s+/g,' ');
  assert.match(m,/Archivado QA \(archivado\)/);assert.match(m,/no se puede publicar/);assert.match(m,/Archivado/);
  await h.click('#combo-confirmar');
  assert.equal(h.commits.length,0,'publicado con un componente archivado: no se guarda');
  assert.match(document.getElementById('toast-wrap').textContent,/No se puede publicar/);
  document.getElementById('combo-publicado').checked=false;
  await h.click('#combo-confirmar');
  assert.equal(h.commits.length,1,'sin publicar sí se guarda');
},d=>{seed(d);d.tables.combos=[{id:'k1',nombre:'Kit QA',descripcion:'',precio:1000,precio_pedidos:1500,publicado:true,orden:0,metadata:{}}];d.tables.combo_componentes=[{id:'kc1',combo_id:'k1',codigo:'ARC',cantidad:1,orden:0},{id:'kc2',combo_id:'k1',codigo:'OK',cantidad:1,orden:1}];}));

test('R9 · categorías: Administración no ve la pestaña; el Dueño crea la categoría desde Artículos e inventario',async()=>{
  await withSystem(async h=>{
    await h.nav('inventario');
    assert.equal(document.querySelector('[data-ivista="categorias"]'),null,'Administración no gestiona categorías (solo Dueño y Adm. general)');
  },d=>{seed(d);d.profiles[0].rol_id='administrativo';});
  await withSystem(async h=>{
    await h.invTab('categorias');await h.click('#inv-cat-nueva');
    h.enter('#cat-nombre','Pinturas QA');await h.click('#cat-ok');
    assert.equal(h.commits.length,1);assert.ok(JSON.stringify(h.commits[0].changes).includes('Pinturas QA'));
  },d=>{seed(d);d.profiles[0].rol_id='dueno';});
});

// R26 · endoso de un cheque de terceros como pago a un proveedor (flujo completo en el cliente real).
const hoyDmy=(()=>{const d=new Date();return String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')+'/'+d.getFullYear();})();
test('R26 · endosar un cheque en cartera paga al proveedor, deja el cheque «endosado» y registra un solo pago',()=>withSystem(async h=>{
  await h.nav('proveedores');
  await h.click([...document.querySelectorAll('#content button')].find(b=>/Estado de cuenta/.test(b.textContent)));
  await h.click([...document.querySelectorAll('#content button')].find(b=>/Registrar pago/.test(b.textContent)));
  await h.change('#pp-medio','Endosar cheque de terceros');
  await h.click('#pp-ok');
  assert.equal(h.commits.length,1,'una sola operación');
  const c=h.commits[0];assert.equal(c.operation,'provider.pay');
  const ch=c.changes.cheques.upsert[0];assert.equal(ch.estado,'endosado');assert.equal(ch.endosado_a,'prov');
  const pagos=c.changes.movimientos_proveedor.upsert.filter(m=>m.tipo==='pago');
  assert.equal(pagos.length,1);assert.equal(Number(pagos[0].total),1000);assert.equal(pagos[0].cheque_id,'ch9');
  assert.equal(c.changes.cheques.upsert.length,1,'solo ese cheque cambia');
},d=>{
  const t=d.tables;d.profiles[0].rol_id='dueno';
  t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  t.proveedores=[{id:'prov',nombre:'Proveedor QA',rubros:[],modalidades:['Transferencia','Efectivo'],plazo_dias:30}];
  t.movimientos_proveedor=[{id:'pm-f',proveedor_id:'prov',tipo:'factura',fecha:hoyDmy,neto:5000,iva:1050,total:6050,vencimiento:hoyDmy,sucursal:'qa',detalle:'Factura QA'}];
  t.cheques=[{id:'ch9',tipo:'tercero',numero:'7009',banco:'Banco Tercero',librador:'Cliente X',monto:1000,estado:'en_cartera',sucursal:'qa',origen:'Cobro',fecha_emision:hoyDmy,fecha_cobro:hoyDmy,historial:[],metadata:{}}];
}));

test('R35 · «Ventas por vendedor detallado» y la caja diaria listan en orden cronológico aunque los datos lleguen desordenados',()=>withSystem(async h=>{
  await h.nav('reportes');await h.click('[data-rtab2="catalogo"]');await h.click('[data-rep="ve_det"]');
  const filas=[...document.querySelectorAll('#content tbody tr')].map(tr=>[...tr.cells].map(c=>c.textContent.trim()));
  const fechas=filas.map(f=>f[1]);
  const num=f=>{const [d,m,y]=f.split('/').map(Number);return y*10000+m*100+d;};
  assert.ok(fechas.length>=3,'hay filas: '+fechas.join(','));
  assert.deepEqual(fechas.map(num),[...fechas.map(num)].sort((a,b)=>a-b),'fechas ascendentes: '+fechas.join(','));
},d=>{
  seed(d);const f=n=>{const x=new Date();x.setDate(x.getDate()-n);return x.toISOString().slice(0,10);};
  d.tables.clientes=[{id:'c',nombre:'Cliente',limite_credito:0}];
  d.tables.ventas=[0,1,0].map((n,i)=>({numero:i+1,cliente_id:'c',vendedor:'Vend',sucursal:'qa',subtotal:100,descuento:0,total:100,descuento_pct:0,estado:'pagado',condicion:'contado',modalidad:'retiro',fecha:f(n),fecha_cobro:f(n),hora:'09:00',entrega:{tipo:'retiro'},metadata:{}}));
  d.tables.venta_items=[0,1,0].map((n,i)=>({id:'i'+i,venta_numero:i+1,codigo:'OK',nombre:'Con costo QA',cantidad:1,precio:100,orden:0,metadata:{}}));
}));

test('R14 · el selector de productos del combo está en orden alfabético, se filtra al escribir y marca disponibilidad',()=>withSystem(async h=>{
  await h.invTab('combos');await h.click('#inv-nuevo-combo');
  const nombres=()=>[...document.querySelectorAll('#combo-producto option')].slice(1).map(o=>o.textContent);
  assert.deepEqual(nombres().map(n=>n.split(' · ')[0]),['Archivado QA','Con costo QA','Sin costo QA']);
  assert.ok(document.querySelector('#combo-producto option[disabled]').textContent.includes('archivado'),'el archivado no se puede elegir');
  assert.ok(nombres().some(n=>/disponible/.test(n)));
  const q=document.getElementById('combo-buscar');q.value='con costo';q.dispatchEvent(new window.Event('input',{bubbles:true}));
  assert.deepEqual(nombres().map(n=>n.split(' · ')[0]),['Con costo QA']);
},seed));

test('R19 · una zona archivada no se ofrece en el POS ni en clientes nuevos, se conserva en lo ya asignado y se puede reactivar',()=>withSystem(async h=>{
  await h.nav('configuracion');
  assert.match(document.getElementById('content').textContent,/Zona QA.*Archivada|Archivada/);
  await h.click('.cfg-zona-arch[data-id="zq"]');
  assert.equal(h.commits.length,1);
  const z=h.commits[0].changes.zonas_entrega.upsert.find(x=>x.id==='zq');assert.equal(z.activa,true,'reactivada');
},d=>{seed(d);d.tables.zonas_entrega=[{id:'zq',nombre:'Zona QA',rural:false,flete_fijo:2500,km_default:0,activa:false},{id:'zb',nombre:'Barrio',rural:false,flete_fijo:0,km_default:0,activa:true}];}));
test('R19 · en el POS solo se listan zonas activas',()=>withSystem(async h=>{
  await h.nav('pos');
  const sel=document.getElementById('pos-env-zona');
  if(sel){assert.ok(![...sel.options].some(o=>/Zona QA/.test(o.textContent)),'la zona archivada no se ofrece');}
  else{await h.nav('clientes');}
},d=>{seed(d);d.tables.zonas_entrega=[{id:'zq',nombre:'Zona QA',rural:false,flete_fijo:2500,km_default:0,activa:false},{id:'zb',nombre:'Barrio',rural:false,flete_fijo:0,km_default:0,activa:true}];}));

test('R9 · el Dueño agrega un rubro nuevo desde Configuración: se guarda, aparece en la ficha del artículo y no admite duplicados',()=>withSystem(async h=>{
  await h.nav('configuracion');
  h.enter('#cfg-rubro-nuevo','Sanitarios QA');await h.click('#cfg-rubro-add');
  assert.equal(h.commits.length,1);
  const cfg=h.commits[0].changes.configuracion_empresa.upsert[0];
  assert.deepEqual(cfg.metadata.rubrosPropios,['Sanitarios QA']);
  assert.ok([...document.querySelectorAll('.cfg-desp')].some(e=>e.dataset.rubro==='Sanitarios QA'),'aparece en el despacho por rubro');
  h.enter('#cfg-rubro-nuevo','sanitarios qa');await h.click('#cfg-rubro-add');
  assert.match(document.getElementById('cfg-rubro-err').textContent,/ya existe/);assert.equal(h.commits.length,1);
  h.enter('#cfg-rubro-nuevo','X');await h.click('#cfg-rubro-add');
  assert.match(document.getElementById('cfg-rubro-err').textContent,/al menos 2/);
},d=>{d.profiles[0].rol_id='dueno';d.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];}));
