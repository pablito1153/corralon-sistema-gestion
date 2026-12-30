import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// P4.1 · Inventario: filas compactas, estado de stock, resumen filtrable, orden, acciones rápidas, detalle y formulario por secciones.
const tick=(ms=0)=>new Promise(r=>setTimeout(r,ms));
const prod=(codigo,nombre,{stock=0,min=0,costo=0,estado='activo',publicado=false,encargo=false}={})=>({p:{codigo,nombre,categoria:'Materiales',unidad:'Unidad',costo,estado,por_encargo:encargo,stock_minimo:min,publicado},stock});
const LISTA=[prod('A','Cemento',{stock:0,min:5,costo:100,publicado:true}),prod('B','Arena',{stock:3,min:5,costo:50,publicado:true}),prod('C','Hierro',{stock:50,min:5,costo:0,publicado:true}),prod('D','Zinc viejo',{stock:10,min:0,costo:20,estado:'inactivo'}),prod('E','Ladrillo',{stock:20,min:2,costo:10})];
function base(data,{rol='dueno',lista=LISTA}={}){
 const t=data.tables;data.profiles[0].rol_id=rol;
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 t.productos=lista.map(x=>x.p);
 t.stock_sucursal=lista.map(x=>({id:JSON.stringify([x.p.codigo,'qa']),producto_codigo:x.p.codigo,sucursal:'qa',cantidad:x.stock}));
}
const filas=()=>[...document.querySelectorAll('.inv-row')].map(r=>r.dataset.codigo);
const conRolSin=(quitar)=>data=>{base(data);const r=structuredClone(data.tables.roles.find(x=>x.id==='dueno'));r.id='sin_x';r.acciones=r.acciones.filter(a=>!quitar.includes(a));data.tables.roles.push(r);data.profiles[0].rol_id='sin_x';};

test('orden: por defecto A–Z y se puede cambiar (stock, código)',()=>withSystem(async h=>{
 await h.nav('inventario');
 assert.deepEqual(filas(),['B','A','C','E'],'los inactivos se ocultan por defecto (18/12/2026)');
 await h.change('#inv-estado','todos');
 assert.deepEqual(filas(),['B','A','C','E','D'],'Arena, Cemento, Hierro, Ladrillo, Zinc');
 await h.change('#inv-orden','stock-asc');assert.deepEqual(filas(),['A','B','D','E','C']);
 await h.change('#inv-orden','stock-desc');assert.deepEqual(filas(),['C','E','D','B','A']);
 await h.change('#inv-orden','codigo-asc');assert.deepEqual(filas(),['A','B','C','D','E']);
 await h.click('.inv-sort[data-clave="nombre"]');assert.equal(h.$('#inv-orden').value,'nombre-asc');
 await h.click('.inv-sort[data-clave="nombre"]');assert.equal(h.$('#inv-orden').value,'nombre-desc');
},base));

test('tarjetas de resumen: contadores reales y funcionan como filtros combinables y reversibles',()=>withSystem(async h=>{
 await h.nav('inventario');
 const n=id=>Number(h.$('.inv-stat[data-chip="'+id+'"] .inv-stat-n').textContent);
 assert.equal(n('todos'),5);assert.equal(n('sin'),1);assert.equal(n('bajo'),1);assert.equal(n('sincosto'),1);assert.equal(n('inactivos'),1);assert.equal(n('sinpub'),1);
 await h.click('.inv-stat[data-chip="sin"]');assert.deepEqual(filas(),['A']);assert.equal(h.$('.inv-stat[data-chip="sin"]').getAttribute('aria-pressed'),'true');
 await h.click('.inv-stat[data-chip="sin"]');assert.equal(filas().length,4,'tocar de nuevo quita el filtro (los inactivos siguen ocultos)');
 await h.click('.inv-stat[data-chip="sincosto"]');assert.deepEqual(filas(),['C']);
 await h.click('.inv-stat[data-chip="inactivos"]');assert.deepEqual(filas(),['D']);
 h.enter('#inv-search','cem');assert.equal(filas().length,0,'el chip se combina con la búsqueda');
 assert.match(h.$('.inventory-list-meta').textContent,/0 de 5/);
 await h.click('#inv-vacio-limpiar');assert.equal(filas().length,4);assert.equal(h.$('#inv-search').value,'');
},base));

test('estado de stock visible por fila: Sin stock / Stock bajo / Stock OK, y físico/reservado/disponible se conservan',()=>withSystem(async h=>{
 await h.nav('inventario');
 const c=c=>document.querySelector('.inv-row[data-codigo="'+c+'"]').textContent;
 assert.match(c('A'),/Sin stock/);assert.match(c('B'),/3\s*Stock bajo/,'vista compacta: disponible y estado');
 await h.click('#inv-vista-detallada');assert.equal(h.$('#inv-vista-detallada').getAttribute('aria-pressed'),'true');
 const txt=c=>document.querySelector('.inv-row[data-codigo="'+c+'"]').textContent;
 assert.match(txt('A'),/Sin stock/);assert.match(txt('B'),/Stock bajo/);assert.match(txt('C'),/Stock OK/);
 assert.match(txt('B'),/3\s*disponibles/);assert.match(txt('B'),/Stock: 3/);assert.match(txt('B'),/Mínimo: 5/);
},base));

test('permisos: sin verCostos no hay «Sin costo», valor del stock ni costo; sin importes no hay orden por precio',async()=>{
 await withSystem(async h=>{
  await h.nav('inventario');
  assert.ok(h.$('.inv-stat-valor'),'con costos se ve el valor');assert.match(h.$('.inv-stat-valor').textContent,/parcial/i,'hay un artículo con stock y sin costo: valoración parcial');
  assert.ok([...h.$('#inv-orden').options].some(o=>o.value==='precio-asc'));
  assert.match(h.$('.inv-stat-valor .inv-stat-n').textContent.replace(/\D/g,''),/550/,'3×50 + 10×20 + 20×10');
 },base);
 await withSystem(async h=>{
  await h.nav('inventario');
  assert.equal(document.querySelector('.inv-stat[data-chip="sincosto"]'),null);assert.equal(document.querySelector('.inv-stat-valor'),null);assert.equal(document.querySelector('.inv-cost'),null);
  assert.doesNotMatch(h.$('#content').textContent,/Sin costo|Valor del stock/);
 },conRolSin(['verCostos']));
 await withSystem(async h=>{
  await h.nav('inventario');
  assert.ok(![...h.$('#inv-orden').options].some(o=>o.value.startsWith('precio')),'sin importes no se ordena por precio');
 },conRolSin(['verCostos','verMontos','verPrecios']));
});

test('la fila completa abre el detalle (clic y teclado); el botón «Ver detalle» sigue funcionando',()=>withSystem(async h=>{
 await h.nav('inventario');
 await h.click(document.querySelector('.inv-row[data-codigo="A"] .inv-product-name'));assert.equal(document.getElementById('modal-title').textContent,'Cemento');await h.close();
 document.querySelector('.inv-row[data-codigo="B"]').dispatchEvent(new window.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await tick();
 assert.equal(document.getElementById('modal-title').textContent,'Arena');await h.close();
 await h.click('.inv-ver[data-codigo="C"]');assert.equal(document.getElementById('modal-title').textContent,'Hierro');
},base));

test('acción rápida de ingreso: mismo formulario, mismas validaciones y un solo guardado',()=>withSystem(async h=>{
 await h.nav('inventario');
 await h.click('.inv-q-ingreso[data-codigo="A"]');assert.match(document.getElementById('modal-title').textContent,/Registrar ingreso · Cemento/);
 h.$('#mov-cant').value='0';h.$('#mov-obs').value='Carga inicial';await h.click('#mov-confirmar');assert.equal(h.commits.length,0,'cantidad 0: la validación existente lo rechaza');
 h.$('#mov-cant').value='12';h.$('#mov-obs').value='';await h.click('#mov-confirmar');assert.equal(h.commits.length,0,'sin motivo no guarda');
 h.$('#mov-obs').value='Carga inicial';await h.click('#mov-confirmar');await tick(20);
 const m=h.data.tables.movimientos_stock;assert.equal(m.length,1);assert.equal(m[0].tipo,'ingreso');assert.equal(Number(m[0].cantidad),12);
 assert.equal(h.data.tables.stock_sucursal.find(r=>r.producto_codigo==='A').cantidad,12);
 await h.click('.inv-q-ajuste[data-codigo="B"]');assert.match(document.getElementById('modal-title').textContent,/Registrar ajuste · Arena/);assert.equal(h.$('#mov-cant').value,'3','el ajuste parte del valor actual');
},base));

test('«Guardar y cargar otro»: un guardado por clic, abre el siguiente artículo de la lista y no aparece en el último',()=>withSystem(async h=>{
 await h.nav('inventario');await h.change('#inv-estado','todos');
 await h.click('.inv-q-ingreso[data-codigo="B"]');                       // lista: B, A, C, E, D
 h.$('#mov-cant').value='4';h.$('#mov-obs').value='Carga inicial';
 const otro=h.$('#mov-confirmar-otro');otro.click();otro.click();await tick(40);   // doble clic
 assert.equal(h.data.tables.movimientos_stock.length,1,'un solo movimiento aunque se haga doble clic');
 assert.match(document.getElementById('modal-title').textContent,/Registrar ingreso · Cemento/,'sigue el artículo siguiente');
 assert.equal(h.data.tables.stock_sucursal.find(r=>r.producto_codigo==='B').cantidad,7);
 await h.close();
 await h.click('.inv-q-ingreso[data-codigo="D"]');assert.equal(document.getElementById('mov-confirmar-otro'),null,'el último de la lista no ofrece «cargar otro»');
 await h.close();
 await h.click('.inv-ver[data-codigo="C"]');await h.click('#inv-mov-ingreso');assert.equal(document.getElementById('mov-confirmar-otro'),null,'desde el detalle no se ofrece');
},base));

test('acciones rápidas según permisos: sin movimientos no hay ingreso/ajuste; sin ninguno no hay menú',async()=>{
 await withSystem(async h=>{
  await h.nav('inventario');assert.ok(document.querySelector('.inv-quick'));assert.equal(document.querySelector('.inv-q-ingreso'),null);assert.equal(document.querySelector('.inv-q-ajuste'),null);assert.ok(document.querySelector('.inv-q-precio'));assert.ok(document.querySelector('.inv-ver'));
 },conRolSin(['inventarioMov']));
 await withSystem(async h=>{
  await h.nav('inventario');assert.equal(document.querySelector('.inv-quick'),null);assert.ok(document.querySelector('.inv-ver'));
 },conRolSin(['inventarioMov','articulosGestionar']));
});

test('detalle: resumen con estado, acciones arriba y movimientos con signo y color',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('.inv-ver[data-codigo="B"]');
 const body=h.$('#modal-body');
 assert.match(body.querySelector('.inv-det-resumen').textContent,/3\s*disponibles/);assert.match(body.querySelector('.inv-det-resumen').textContent,/Stock bajo/);
 assert.ok(body.querySelector('#inv-mov-ingreso')&&body.querySelector('.inv-det-acciones'));
 assert.ok(body.innerHTML.indexOf('inv-det-acciones')<body.innerHTML.indexOf('Stock por sucursal'),'las acciones están antes de las tablas');
 await h.click('#inv-mov-egreso');h.$('#mov-cant').value='1';h.$('#mov-obs').value='Uso interno';await h.click('#mov-confirmar');await tick(20);
 await h.click('.inv-ver[data-codigo="B"]');
 assert.equal(document.querySelectorAll('#modal-body .mov-neg').length,1);assert.match(h.$('#modal-body .mov-neg').textContent,/−1/);
 await h.click('#inv-mov-ingreso');h.$('#mov-cant').value='5';h.$('#mov-obs').value='Reposición';await h.click('#mov-confirmar');await tick(20);
 await h.click('.inv-ver[data-codigo="B"]');assert.match(h.$('#modal-body .mov-pos').textContent,/\+5/);
},base));

test('formulario de artículo: cinco secciones y todos los campos con sus ids de siempre',()=>withSystem(async h=>{
 await h.nav('inventario');await h.click('.inv-ver[data-codigo="A"]');await h.click([...document.querySelectorAll('.modal button')].find(e=>e.textContent.includes('Editar artí')));
 assert.deepEqual([...document.querySelectorAll('#modal-body .ar-sec>h4')].map(e=>e.textContent),['Identificación','Clasificación','Costo y precio','Stock y entrega','Proveedor']);
 for(const id of ['ar-cod','ar-nom','ar-barcode','ar-rubro','ar-cat','ar-uni','ar-peso','ar-costo','ar-iva','ar-min','ar-desp','ar-prov','ar-enc','ar-pub','ar-ent','ar-precio-modo-pos','ar-precio-pos','ar-ok'])assert.ok(document.getElementById(id),id);
},base));

test('estados vacíos: catálogo sin artículos ofrece crear o importar; con filtros ofrece limpiarlos',async()=>{
 await withSystem(async h=>{
  await h.nav('inventario');assert.match(h.$('.empty-state').textContent,/Todavía no hay artículos/);assert.ok(h.$('#inv-vacio-nuevo')&&h.$('#inv-vacio-importar'));
 },d=>base(d,{lista:[]}));
 await withSystem(async h=>{
  await h.nav('inventario');h.enter('#inv-search','zzz');assert.match(h.$('.empty-state').textContent,/Ningún artículo coincide/);
  await h.click('#inv-limpiar');assert.equal(filas().length,4);
 },base);
});

// 18/12/2026 · Catálogos grandes: vista compacta, paginación, preferencias, rubros, filtros acumulables y panel lateral.
const MUCHOS=Array.from({length:60},(_,i)=>prod('P'+String(i+1).padStart(3,'0'),'Artículo '+String(i+1).padStart(3,'0'),{stock:i,min:1,costo:10,publicado:true}));
test('listado grande: compacta por defecto, páginas de 25/50/100 y la preferencia se conserva',()=>withSystem(async h=>{
 await h.nav('inventario');
 assert.ok(h.$('.inv-compacta'),'vista compacta por defecto');assert.equal(filas().length,25);
 assert.match(h.$('.inv-paginacion').textContent,/Mostrando 1–25 de 60/);assert.match(h.$('.inv-paginacion').textContent,/Página 1 de 3/);
 await h.click('#inv-pag-sig');assert.equal(filas()[0],'P026');assert.ok(!h.$('#inv-pag-ant').disabled);
 h.enter('#inv-search','Artículo 05');assert.match(h.$('.inv-paginacion').textContent,/Página 1 de 1/,'un filtro vuelve a la primera página');
 h.enter('#inv-search','');await h.change('#inv-por-pagina','50');assert.equal(filas().length,50);
 await h.click('#inv-vista-detallada');assert.equal(document.querySelector('.inv-compacta'),null);
 await h.nav('inicio');await h.nav('inventario');
 assert.equal(filas().length,50,'tamaño de página guardado');assert.equal(document.querySelector('.inv-compacta'),null,'vista guardada');
 await h.click('#inv-vista-compacta');await h.click('.inv-sort[data-clave="codigo"]');await h.click('.inv-sort[data-clave="codigo"]');assert.equal(filas()[0],'P060','orden por encabezado');
},d=>base(d,{lista:MUCHOS})));
test('rubros y categorías, filtros acumulables con su contador y panel lateral que conserva el listado',()=>withSystem(async h=>{
 await h.nav('inventario');
 await h.click('#inv-arbol-toggle');assert.ok(h.$('.inv-arbol'));
 const rubro=[...document.querySelectorAll('.inv-arbol-rubro')][0];await h.click(rubro);
 assert.ok(document.querySelector('.inv-arbol-cats [data-arbol-cat="Materiales"]'));await h.click('.inv-arbol-cats [data-arbol-cat="Materiales"]');
 assert.equal(h.$('#inv-cat').value,'Materiales');assert.ok(h.$('.inv-pill[data-quitar="categoria"]'));
 h.enter('#inv-search','e');await h.change('#inv-disp','stock');
 assert.match(h.$('.inventory-list-meta').textContent,/de 5 artículos encontrados/);assert.equal(document.querySelectorAll('.inv-pill').length,4);
 await h.click('.inv-pill[data-quitar="texto"]');assert.equal(h.$('#inv-search').value,'');
 assert.match(h.$('.inventory-list-meta').textContent,/1 inactivo oculto/);await h.click('#inv-ver-inactivos');assert.equal(filas().length,5);
 await h.click('.inv-ver[data-codigo="A"]');
 assert.ok(h.$('#modal-overlay').classList.contains('modal-lateral'),'el detalle se abre en un panel lateral');assert.equal(document.getElementById('modal-title').textContent,'Cemento');
 assert.ok(document.querySelector('.inv-row[data-codigo="A"]').classList.contains('seleccionada'));
 await h.click(document.querySelector('.inv-row[data-codigo="C"] .inv-product-name'));assert.equal(document.getElementById('modal-title').textContent,'Hierro','otra fila cambia el panel');
 await h.click('#inv-mov-ingreso');assert.ok(!h.$('#modal-overlay').classList.contains('modal-lateral'));
 h.$('#mov-cant').value='2';h.$('#mov-obs').value='QA testing';await h.click('#mov-confirmar');await tick(30);
 assert.ok(h.$('#modal-overlay').classList.contains('modal-lateral'),'al guardar vuelve al panel del artículo');assert.equal(document.getElementById('modal-title').textContent,'Hierro');
 assert.equal(h.$('#inv-disp').value,'stock','los filtros se conservan');
 await h.close();assert.ok(!h.$('#modal-overlay').classList.contains('open'));
 await h.click('.inv-ver[data-codigo="A"]');await h.nav('inicio');assert.ok(!h.$('#modal-overlay').classList.contains('open'),'al salir de Inventario el panel se cierra');
},base));
