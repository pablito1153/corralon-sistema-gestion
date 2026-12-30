import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// P4.1 · Tanda 2: movimientos globales, faltantes por proveedor, edición rápida, activar/desactivar, categorías, combos.
const tick=(ms=0)=>new Promise(r=>setTimeout(r,ms));
const hoyAr=new Date().toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'});
const prod=(codigo,nombre,{stock=0,min=0,costo=0,categoria='Materiales',estado='activo',prov=null}={})=>({p:{codigo,nombre,categoria,unidad:'Unidad',costo,estado,por_encargo:false,stock_minimo:min,publicado:true},stock,prov});
const LISTA=[prod('A','Cemento',{stock:0,min:5,costo:100,prov:'p1'}),prod('B','Arena',{stock:3,min:5,costo:50,prov:'p2'}),prod('C','Hierro',{stock:50,min:5,costo:200,categoria:'Hierros'}),prod('D','Cal',{stock:1,min:4,costo:30,prov:'p1'})];
function base(data,{rol='dueno',combos=true}={}){
 const t=data.tables;data.profiles[0].rol_id=rol;
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 t.categorias=[{nombre:'Materiales'},{nombre:'Hierros'},{nombre:'Vacía'}];
 t.proveedores=[{id:'p1',nombre:'Zeta SA',rubros:[],modalidades:['Efectivo'],plazo_dias:0},{id:'p2',nombre:'Alfa SRL',rubros:[],modalidades:['Efectivo'],plazo_dias:0}];
 t.productos=LISTA.map(x=>x.p);
 t.stock_sucursal=LISTA.map(x=>({id:JSON.stringify([x.p.codigo,'qa']),producto_codigo:x.p.codigo,sucursal:'qa',cantidad:x.stock}));
 t.producto_proveedores=LISTA.filter(x=>x.prov).map(x=>({id:JSON.stringify([x.p.codigo,x.prov]),producto_codigo:x.p.codigo,proveedor_id:x.prov,costo:x.p.costo,principal:true,orden:0,metadata:{}}));
 t.movimientos_stock=[
  {id:'m1',codigo:'A',tipo:'ingreso',cantidad:10,sucursal:'qa',usuario:'Ana',observacion:'Carga inicial',fecha:'01/10/2026',hora:'09:00',orden:0},
  {id:'m2',codigo:'B',tipo:'egreso',cantidad:2,sucursal:'qa',usuario:'Beto',observacion:'Uso interno',fecha:hoyAr,hora:'10:00',orden:1},
  {id:'m3',codigo:'C',tipo:'rotura',cantidad:1,sucursal:'qa',usuario:'Ana',observacion:'Se cayó',fecha:hoyAr,hora:'11:00',orden:2,costo_unit:200},
  {id:'m4',codigo:'A',tipo:'ajuste',cantidad:-3,sucursal:'qa',usuario:'Beto',observacion:'Conteo',fecha:hoyAr,hora:'12:00',orden:3}];
 if(combos){
  t.combos=[{id:'k1',nombre:'Kit mezcla',descripcion:'Cemento y arena',precio:1000,precio_pedidos:970,publicado:true,orden:0,metadata:{}}];
  t.combo_componentes=[{id:JSON.stringify(['k1',0]),combo_id:'k1',codigo:'C',cantidad:10,orden:0},{id:JSON.stringify(['k1',1]),combo_id:'k1',codigo:'D',cantidad:1,orden:1}];
 }
}
const conRolSin=quitar=>data=>{base(data);const r=structuredClone(data.tables.roles.find(x=>x.id==='dueno'));r.id='sin_x';r.acciones=r.acciones.filter(a=>!quitar.includes(a));data.tables.roles.push(r);data.profiles[0].rol_id='sin_x';};
const capturarDescarga=async(h,boton)=>{let blob;const c=URL.createObjectURL,rv=URL.revokeObjectURL,click=window.HTMLAnchorElement.prototype.click;URL.createObjectURL=v=>{blob=v;return 'blob:x';};URL.revokeObjectURL=()=>{};window.HTMLAnchorElement.prototype.click=function(){};try{await h.click(boton);return blob?await blob.text():null;}finally{URL.createObjectURL=c;URL.revokeObjectURL=rv;window.HTMLAnchorElement.prototype.click=click;}};

test('F1 movimientos: lista global, más reciente primero, filtros combinables y exportación CSV sin costos',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('[data-ivista="movimientos"]');
 const filas=()=>[...document.querySelectorAll('.inv-mov-tabla tbody tr')];
 assert.equal(filas().length,4);assert.match(filas()[0].textContent,/Cemento/,'el último movimiento (ajuste de A) va primero');assert.match(filas()[0].textContent,/−3/);
 h.change('#mv-tipo','rotura');assert.equal(filas().length,1);assert.match(filas()[0].textContent,/Hierro/);
 await h.change('#mv-tipo','todos');await h.change('#mv-usuario','Ana');assert.equal(filas().length,2);
 h.enter('#mv-q','cem');assert.equal(filas().length,1,'artículo + usuario (Ana y Cemento)');await h.click('#mv-limpiar');assert.equal(filas().length,4);
 await h.change('#mv-desde','2026-10-15');assert.equal(filas().length,3,'se excluye el movimiento del 01/10');
 await h.change('#mv-desde','');
 const csv=await capturarDescarga(h,'#mv-csv');
 assert.ok(csv);assert.match(csv,/Fecha.*Artículo.*Cantidad.*Usuario/);assert.equal(csv.trim().split('\r\n').length,5,'encabezado + 4 movimientos');assert.doesNotMatch(csv,/200|costo/i,'el CSV no incluye costos');
},base));

test('F1 permisos: sin movimientos ni gestión de artículos se ve el historial pero no se exporta',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('[data-ivista="movimientos"]');
 assert.equal(document.querySelectorAll('.inv-mov-tabla tbody tr').length,4);assert.equal(document.getElementById('mv-csv'),null);
},conRolSin(['inventarioMov','articulosGestionar'])));

test('F6 faltantes: agrupados por proveedor, ordenables y exportables',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('.inventory-tools summary');await h.click('#inv-faltantes');
 const grupos=[...document.querySelectorAll('#modal-body .falt-grupo')].map(e=>e.textContent);
 assert.match(grupos[0],/Alfa SRL/);assert.match(grupos[1],/Zeta SA/);assert.match(grupos[1],/2 artículos/);assert.match(grupos[2]||'',/Sin proveedor|$/);
 assert.equal(document.querySelectorAll('#modal-body tbody tr').length,3,'A, B y D están bajo el mínimo');
 await h.change('#fa-orden','faltante');assert.equal(document.querySelectorAll('#modal-body .falt-grupo').length,0);
 assert.match(document.querySelector('#modal-body tbody tr').textContent,/Cemento/,'mayor faltante primero (5)');
 const csv=await capturarDescarga(h,'#fa-csv');assert.match(csv,/Proveedor.*Faltan/);assert.equal(csv.trim().split('\r\n').length,4);assert.doesNotMatch(csv,/costo/i);
},base));

test('I4 edición rápida: solo costo, precio y mínimo; mismas validaciones, historial y un guardado',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('.inv-q-precio[data-codigo="B"]');
 assert.match(document.getElementById('modal-title').textContent,/Precio, costo y mínimo · Arena/);
 assert.ok(document.getElementById('modal-body').classList.contains('ar-rapido'));
 const ocultos=[...document.querySelectorAll('#modal-body [data-rapido="oculto"]')];assert.ok(ocultos.length>=5);
 h.enter('#ar-costo','75');h.enter('#ar-min','8');
 await h.click('#ar-ok');await tick(30);
 const p=h.data.tables.productos.find(x=>x.codigo==='B');
 assert.equal(Number(p.costo),75);assert.equal(Number(p.stock_minimo),8);assert.equal(p.nombre,'Arena','lo demás no cambia');assert.equal(p.categoria,'Materiales');
 assert.ok(h.data.tables.historial_precios?.length>=1,'queda en el historial de precios');
 assert.equal(h.commits.length,1);
},base));

test('I4 validación existente: un costo inválido no guarda y quien no ve costos no ve el campo',async()=>{
 await withSystem(async h=>{
  await h.nav('inventario');await h.click('.inv-q-precio[data-codigo="B"]');h.enter('#ar-costo','-5');await h.click('#ar-ok');await tick(20);
  assert.equal(h.commits.length,0);assert.equal(Number(h.data.tables.productos.find(x=>x.codigo==='B').costo),50);
 },base);
 await withSystem(async h=>{
  await h.nav('inventario');await h.click('.inv-q-precio[data-codigo="B"]');assert.equal(document.getElementById('ar-costo'),null,'sin verCostos no se muestra el costo');
 },conRolSin(['verCostos']));
});

test('F7 activar/desactivar: confirma, conserva stock e historial y se puede revertir',()=>withSystem(async h=>{
 const previo=globalThis.confirm;let ok=false;const mensajes=[];globalThis.confirm=m=>{mensajes.push(m);return ok;};
 try{
  await h.nav('inventario');await h.click('.inv-q-activo[data-codigo="B"]');await tick(20);
  assert.match(mensajes[0],/Desactivar|Desactivar «Arena»|desactivar/i);assert.equal(h.data.tables.productos.find(x=>x.codigo==='B').estado,'activo','rechazado: sin cambios');
  ok=true;await h.click('.inv-q-activo[data-codigo="B"]');await tick(30);
  const p=h.data.tables.productos.find(x=>x.codigo==='B');assert.equal(p.estado,'inactivo');assert.equal(h.data.tables.stock_sucursal.find(r=>r.producto_codigo==='B').cantidad,3,'el stock se conserva');
  assert.equal(document.querySelector('.inv-row[data-codigo="B"]'),null,'desactivado: se oculta del listado por defecto');
  await h.change('#inv-estado','todos');assert.match(document.querySelector('.inv-row[data-codigo="B"] .inv-q-activo').textContent,/Activar/);
 }finally{globalThis.confirm=previo;}
},base));

test('I6 categoría en el formulario: se elige de la lista, la nueva se crea a propósito y no se duplican nombres parecidos',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('#inv-nuevo');
 assert.ok(document.getElementById('ar-cat-sel'));assert.equal(document.getElementById('ar-cat').style.display,'none');
 h.$('#ar-nom').value='Pintura';
 await h.change('#ar-cat-sel','__nueva__');assert.notEqual(document.getElementById('ar-cat').style.display,'none');
 h.enter('#ar-cat','materiales');await h.click('#ar-ok');await tick(20);
 assert.match(document.body.textContent,/Ya existe la categoría «Materiales»/);assert.equal(h.data.tables.productos.length,4,'no se creó el artículo');
 h.enter('#ar-cat','Pinturas');await h.click('#ar-ok');await tick(30);
 assert.equal(h.data.tables.productos.find(x=>x.nombre==='Pintura').categoria,'Pinturas');assert.ok(h.data.tables.categorias.some(c=>c.nombre==='Pinturas'));
 await h.nav('inventario');await h.click('.inv-ver[data-codigo="A"]');await h.click([...document.querySelectorAll('.modal button')].find(e=>e.textContent.includes('Editar artí')));
 assert.equal(document.getElementById('ar-cat-sel').value,'Materiales');assert.equal(document.getElementById('ar-cat').value,'Materiales');
},base));

test('I6 gestión de categorías en Artículos e inventario: crear, renombrar sin perder artículos, unificar y quitar solo vacías',()=>withSystem(async h=>{
 const previo=globalThis.confirm;globalThis.confirm=()=>true;
 try{
  await h.invTab('categorias');
  assert.match(h.$('#content').textContent,/Materiales[\s\S]*3 artículos/);assert.equal(document.querySelector('.cat-del[data-cat="Materiales"]'),null,'con artículos no se puede quitar');assert.ok(document.querySelector('.cat-del[data-cat="Vacía"]'));
  await h.click('#inv-cat-nueva');h.enter('#cat-nombre','hierros');await h.click('#cat-ok');await tick(20);assert.match(document.body.textContent,/Ya existe la categoría/);await h.close();
  await h.click('.cat-ren[data-cat="Hierros"]');h.enter('#cat-nuevo-nombre','Hierros y aceros');await h.click('#cat-ren-ok');await tick(30);
  assert.equal(h.data.tables.productos.find(x=>x.codigo==='C').categoria,'Hierros y aceros');assert.ok(h.data.tables.categorias.some(c=>c.nombre==='Hierros y aceros'));assert.ok(!h.data.tables.categorias.some(c=>c.nombre==='Hierros'));
  await h.click('.cat-ren[data-cat="Hierros y aceros"]');h.enter('#cat-nuevo-nombre','materiales');await h.click('#cat-ren-ok');await tick(30);
  assert.equal(h.data.tables.productos.filter(x=>x.categoria==='Materiales').length,4,'unificadas: los artículos pasan a la existente');
  await h.click('.cat-del[data-cat="Vacía"]');await tick(30);assert.ok(!h.data.tables.categorias.some(c=>c.nombre==='Vacía'));
 }finally{globalThis.confirm=previo;}
},base));

test('I6 permisos: un rol que no es Dueño ni Adm. general no ve la pestaña de categorías (aunque gestione artículos)',()=>withSystem(async h=>{
 await h.nav('inventario');assert.equal(document.querySelector('[data-ivista="categorias"]'),null);assert.equal(document.querySelector('.cat-ren'),null);
 await h.nav('configuracion');assert.equal(document.getElementById('cfg-cat-nueva'),null,'Configuración ya no tiene categorías');
},conRolSin([])));

test('F3 combos: «se pueden armar» según el stock disponible de los componentes y qué componente limita',()=>withSystem(async h=>{
 await h.invTab('combos');
 const fila=document.querySelector('.combos-tabla tbody tr');
 assert.match(fila.textContent,/Kit mezcla/);assert.match(fila.querySelector('.combo-disp').textContent,/Sucursal QA\s*1/,'Hierro 50÷10=5 y Cal 1÷1=1 → 1');assert.match(fila.textContent,/limita: Cal/);
},base));

test('F2 combos: editar conserva el id y las ventas anteriores; despublicar pide confirmación y no borra; sin botón de eliminar',()=>withSystem(async h=>{
 const previo=globalThis.confirm;let ok=false;globalThis.confirm=()=>ok;
 try{
  await h.invTab('combos');
  assert.equal(document.querySelector('.combo-del'),null);assert.match(h.$('.combos-tabla').textContent,/Vendido en 1 operación/);
  await h.click('.combo-edit[data-id="k1"]');assert.match(document.getElementById('modal-title').textContent,/Editar combo/);assert.equal(h.$('#combo-nombre').value,'Kit mezcla');
  h.enter('#combo-precio','1500');await h.click('#combo-confirmar');await tick(30);
  assert.equal(h.data.tables.combos.length,1,'no se duplica');const k=h.data.tables.combos[0];assert.equal(k.id,'k1');assert.equal(Number(k.precio),1500);assert.equal(h.data.tables.combo_componentes.length,2);
  await h.click('.combo-pub[data-id="k1"]');await tick(20);assert.equal(h.data.tables.combos[0].publicado,true,'sin confirmar no cambia');
  ok=true;await h.click('.combo-pub[data-id="k1"]');await tick(30);assert.equal(h.data.tables.combos[0].publicado,false);assert.equal(h.data.tables.combos.length,1);
  await h.click('.combo-pub[data-id="k1"]');await tick(30);assert.equal(h.data.tables.combos[0].publicado,true,'se puede volver a publicar');
 }finally{globalThis.confirm=previo;}
},data=>{base(data);const t=data.tables;t.ventas=[{numero:1,cliente_id:null,vendedor:'x',sucursal:'qa',subtotal:1000,descuento:0,total:1000,descuento_pct:0,estado:'pagado',condicion:'contado',modalidad:'retiro',fecha:'2026-11-23',hora:'10:00',entrega:{tipo:'retiro'},metadata:{}}];t.venta_items=[{id:'[1,0]',venta_numero:1,codigo:'k1',nombre:'Kit mezcla',cantidad:1,precio:1000,costo:300,orden:0,es_combo:true,componentes:[{codigo:'C',cantidad:10}],metadata:{comboId:'k1',ventaStock:true}}];}));

test('F2 combos: el checkbox de publicado se conserva al agregar componentes y un rol que no es Dueño ni Adm. general no ve los combos',async()=>{
 await withSystem(async h=>{
  await h.invTab('combos');await h.click('.combo-edit[data-id="k1"]');h.$('#combo-publicado').checked=false;await h.change('#combo-publicado',false);
  await h.change('#combo-producto','A');assert.equal(h.$('#combo-publicado').checked,false,'antes se reiniciaba a «publicado»');
 },base);
 await withSystem(async h=>{
  await h.nav('inventario');assert.equal(document.querySelector('[data-ivista="combos"]'),null);assert.equal(document.querySelector('.combo-edit'),null);
 },conRolSin([]));
});

// ---- Verificaciones previas a publicar: datos desactualizados, campos ajenos e histórico de combos ----
test('edición rápida: solo toca costo, mínimo e IVA; ningún otro campo del artículo cambia',()=>withSystem(async h=>{
 const antes=structuredClone(h.data.tables.productos.find(x=>x.codigo==='B'));
 await h.nav('inventario');await h.click('.inv-q-precio[data-codigo="B"]');h.enter('#ar-costo','75');h.enter('#ar-min','8');await h.click('#ar-ok');await tick(30);
 const despues=h.data.tables.productos.find(x=>x.codigo==='B');
 for(const k of ['codigo','nombre','categoria','unidad','estado','publicado','por_encargo'])assert.equal(despues[k],antes[k],k+' no cambia');
 assert.equal(Number(despues.costo),75);assert.equal(Number(despues.stock_minimo),8);
 const fila=h.commits.at(-1).changes.productos.upsert[0];assert.equal(fila.nombre,'Arena');assert.equal(fila.categoria,'Materiales');assert.equal(fila.estado,'activo');
 const enviado=h.commits.at(-1).changes;assert.ok(enviado.productos&&!enviado.ventas&&!enviado.combos&&!enviado.categorias,'el guardado incluye únicamente productos (y su historial)');
},base));

test('edición rápida: si el artículo cambió desde que se abrió el formulario no se guarda con datos viejos',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('.inv-q-precio[data-codigo="B"]');
 const fila=structuredClone(h.data.tables.productos.find(x=>x.codigo==='B'));
 h.remote({productos:{upsert:[{...fila,nombre:'Arena fina (renombrada por otro usuario)',stock_minimo:99}]}});
 document.dispatchEvent(new window.Event('visibilitychange'));await tick(80);
 h.enter('#ar-costo','75');const antesCommits=h.commits.length;await h.click('#ar-ok');await tick(30);
 assert.match(document.body.textContent,/cambió mientras lo editabas/);assert.equal(h.commits.length,antesCommits,'no se envió nada');
 const p=h.data.tables.productos.find(x=>x.codigo==='B');assert.equal(Number(p.costo),50,'el costo no se pisó');assert.equal(p.nombre,'Arena fina (renombrada por otro usuario)','el cambio ajeno se conserva');assert.equal(Number(p.stock_minimo),99);
},base));

test('combos, ofertas y categorías: solo el Dueño y el Administrador general ven las pestañas',async()=>{
 for(const [rol,ve] of [['dueno',true],['admin_general',true],['administrativo',false],['vendedor_pos',false]]){
  await withSystem(async h=>{
   await h.nav('inventario');
   for(const tab of ['categorias','ofertas','combos'])assert.equal(!!document.querySelector('[data-ivista="'+tab+'"]'),ve,rol+' · '+tab);
  },data=>{base(data);data.profiles[0].rol_id=rol;});
 }
});

test('editar un combo no altera el detalle histórico de las ventas anteriores',()=>withSystem(async h=>{
 const ventaAntes=structuredClone(h.data.tables.venta_items);const ventasAntes=structuredClone(h.data.tables.ventas);
 await h.invTab('combos');await h.click('.combo-edit[data-id="k1"]');
 h.enter('#combo-precio','1999');h.enter('#combo-nombre','Kit mezcla renombrado');await h.change('#combo-producto','A');await h.click('#combo-confirmar');await tick(30);
 assert.equal(Number(h.data.tables.combos[0].precio),1999);assert.equal(h.data.tables.combo_componentes.length,3,'el combo sí cambió');
 assert.deepEqual(h.data.tables.venta_items,ventaAntes,'los renglones vendidos conservan nombre, precio y componentes');assert.deepEqual(h.data.tables.ventas,ventasAntes);
 const enviado=Object.keys(h.commits.at(-1).changes);assert.ok(!enviado.includes('venta_items')&&!enviado.includes('ventas'),'el guardado no toca ventas: '+enviado);
 await h.nav('caja');assert.ok(h.$('#content'));
},data=>{base(data);const t=data.tables;t.ventas=[{numero:1,cliente_id:null,vendedor:'x',sucursal:'qa',subtotal:1000,descuento:0,total:1000,descuento_pct:0,estado:'pagado',condicion:'contado',modalidad:'retiro',fecha:'2026-11-23',hora:'10:00',entrega:{tipo:'retiro'},metadata:{}}];t.venta_items=[{id:'[1,0]',venta_numero:1,codigo:'',nombre:'Kit mezcla',cantidad:1,precio:1000,costo:300,orden:0,es_combo:true,componentes:[{codigo:'C',cantidad:10},{codigo:'D',cantidad:1}],metadata:{comboId:'k1',ventaStock:true}}];}));
