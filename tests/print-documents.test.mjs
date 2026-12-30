import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';
const {THERMAL_WIDTH_MM,thermalPageCss,prepareDocumentPrint,deliveryCopiesFit}=createTsLoader()(root+'/packages/shared/src/document-print.ts');
function seed(data,modalidad='retiro'){
 data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 data.tables.clientes=[{id:'cliente',nombre:'CLIENTE DE PRUEBA CON NOMBRE LARGO PARA IMPRESIÓN',direccion:'Dirección de obra y observaciones de acceso con una descripción extensa',limite_credito:0}];
 data.tables.productos=[{codigo:'QA',nombre:'MATERIAL DE CONSTRUCCIÓN CON DESCRIPCIÓN MUY LARGA PARA COMPROBAR QUE NO SE RECORTA',categoria:'Materiales',unidad:'Unidad',costo:1000000.5,estado:'activo',por_encargo:false}];
 data.tables.stock_sucursal=[{id:'["QA","qa"]',producto_codigo:'QA',sucursal:'qa',cantidad:2000}];
 data.tables.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0}];
 data.tables.ventas=[{numero:1,cliente_id:'cliente',vendedor:'Propietario QA',sucursal:'qa',subtotal:1234500617.25,total:1234500617.25,descuento:0,estado:'esperando_cobro',modalidad,condicion:'contado',fecha:'2026-10-15',hora:'10:00',entrega:{tipo:modalidad==='reparto'?'envio':'retiro',direccion:'Dirección QA',costoEnvio:0},observaciones:'Observaciones largas que deben imprimirse completas, sin fondos ni colores.'}];
 data.tables.venta_items=[{id:'[1,0]',venta_numero:1,codigo:'QA',nombre:'MATERIAL DE CONSTRUCCIÓN CON DESCRIPCIÓN MUY LARGA PARA COMPROBAR QUE NO SE RECORTA',cantidad:1234.5,precio:1000000.5,costo:1000000.5,orden:0}];
 data.tables.configuracion_empresa[0].empresa='CORRALÓN DON PEUSER';data.tables.configuracion_empresa[0].direccion_fiscal='DIRECCIÓN COMERCIAL DE PRUEBA';data.tables.configuracion_empresa[0].telefono='03400 123456';
}
async function ticket(h){await h.nav('caja');await h.change('#caja-filtro','todos');await h.click('.caja-ver[data-numero="1"]');await h.click([...document.querySelectorAll('.modal button')].find(b=>b.textContent.trim()==='Ticket'));}
async function artifact(name){
 const styles=(await Promise.all(['globals.css','print.css'].map(f=>fs.readFile(root+'/apps/sistema/src/app/'+f,'utf8')))).join('\n');
 await fs.mkdir(root+'/.cache/print-thermal',{recursive:true});
 await fs.writeFile(root+'/.cache/print-thermal/'+name+'.html','<!doctype html><html lang="es-AR" data-theme="dark"><head><meta charset="utf-8"><style>'+styles+'</style></head><body>'+document.getElementById('root').outerHTML+'</body></html>');
}
test('papel térmico mide 55 mm y calcula altura según contenido para no generar cola A4',()=>{
 assert.equal(THERMAL_WIDTH_MM,55);assert.match(thermalPageCss([960,1000]),/size: 55mm 269mm/);assert.match(thermalPageCss([]),/size: 55mm 200mm/);assert.match(thermalPageCss([NaN,-1,0]),/size: 55mm 200mm/);
});
test('ticket de entrega inmediata tiene una leyenda distinta por copia y conserva todos los importes',()=>withSystem(async h=>{
 await ticket(h);const docs=[...document.querySelectorAll('.print-doc.ticket')];assert.equal(docs.length,2);assert.match(docs[0].querySelector('.firma-entrega').textContent,/Recibí conforme/);assert.doesNotMatch(docs[0].querySelector('.firma-entrega').textContent,/Entregó/);assert.match(docs[1].querySelector('.firma-entrega').textContent,/Entregó/);assert.doesNotMatch(docs[1].querySelector('.firma-entrega').textContent,/Recibí conforme/);
 for(const copy of docs){assert.equal(copy.querySelector('.ticket-item-name td').colSpan,3);assert.match(copy.textContent,/1\.000\.000,50/);assert.match(copy.textContent,/1\.234\.500\.617,25/);assert.doesNotMatch(copy.textContent,/fiscal|IVA/i);assert.equal(copy.style.pageBreakAfter,'');}
 assert.ok(document.getElementById('thermal-page-size'));await artifact('ticket-immediate');assert.equal(h.commits.length,0);
},seed));
test('reparto y acopio no llevan las leyendas exclusivas de entrega inmediata',async()=>{
 for(const modalidad of ['reparto','acopio'])await withSystem(async h=>{await ticket(h);for(const copy of document.querySelectorAll('.print-doc')){assert.equal(copy.querySelector('.firma-entrega'),null);assert.doesNotMatch(copy.textContent,/Recibí conforme|Entregó/);}assert.equal(h.commits.length,0);},data=>seed(data,modalidad));
});
test('remito inmediato también separa las firmas y otro documento elimina el tamaño térmico',()=>withSystem(async h=>{
 await ticket(h);await h.nav('caja');await h.change('#caja-filtro','todos');await h.click('.caja-ver[data-numero="1"]');await h.click('#cobro-confirmar');await h.click([...document.querySelectorAll('.modal button')].find(b=>b.textContent.includes('Remito')));
 const docs=[...document.querySelectorAll('.print-doc')];assert.equal(docs.length,2);assert.equal(document.querySelector('.print-doc.ticket'),null);assert.equal(document.getElementById('thermal-page-size'),null);assert.match(docs[0].querySelector('.firma-entrega').textContent,/Recibí conforme/);assert.match(docs[1].querySelector('.firma-entrega').textContent,/Entregó/);await artifact('remito-immediate');await h.nav('reportes');await artifact('reports-monthly');
},seed));

test('dos copias comparten A4 solo si entran completas con separación y margen de seguridad',()=>{
 const px=96/25.4;
 assert.equal(deliveryCopiesFit([100*px,100*px]),true);
 assert.equal(deliveryCopiesFit([131.5*px,131.5*px]),true);
 assert.equal(deliveryCopiesFit([132*px,132*px]),false);
 assert.equal(deliveryCopiesFit([100*px,164*px]),false);
 for(const sizes of [[],[10],[0,100],[NaN,10],[Infinity,10]])assert.equal(deliveryCopiesFit(sizes),false);
});
test('medición del remito cambia automáticamente de una hoja a copias separadas y no deja clones',()=>withSystem(async h=>{
 await ticket(h);await h.nav('caja');await h.change('#caja-filtro','todos');await h.click('.caja-ver[data-numero="1"]');await h.click('#cobro-confirmar');await h.click([...document.querySelectorAll('.modal button')].find(b=>b.textContent.includes('Remito')));
 const group=document.querySelector('.delivery-print');assert.ok(group);assert.equal(group.querySelectorAll('.delivery-copy').length,2);
 const original=HTMLElement.prototype.getBoundingClientRect;let height=400;
 try{
  HTMLElement.prototype.getBoundingClientRect=function(){return {width:this.classList.contains('delivery-print')?186*96/25.4:0,height:this.classList.contains('delivery-copy')?height:0};};
  prepareDocumentPrint(document);assert.equal(group.dataset.layout,'together');assert.match(document.querySelector('[data-delivery-layout-note]').textContent,/en una hoja/);
  height=700;prepareDocumentPrint(document);assert.equal(group.dataset.layout,'separate');assert.match(document.querySelector('[data-delivery-layout-note]').textContent,/cada copia/);
  assert.equal(document.querySelectorAll('.delivery-print').length,1);assert.equal(document.querySelector('[aria-hidden="true"].delivery-print'),null);
 }finally{HTMLElement.prototype.getBoundingClientRect=original;}
},seed));
test('la optimización A4 no se aplica al ticket térmico ni a las copias del acopio',()=>withSystem(async h=>{
 await ticket(h);assert.equal(document.querySelector('.delivery-print'),null);assert.ok(document.getElementById('thermal-page-size'));
 await h.nav('caja');await h.change('#caja-filtro','todos');await h.click('.caja-ver[data-numero="1"]');await h.click('#cobro-confirmar');await h.click([...document.querySelectorAll('.modal button')].find(b=>b.textContent.includes('acopio')));
 assert.equal(document.querySelector('.delivery-print'),null);assert.equal(document.querySelectorAll('.print-doc').length,2);
},data=>seed(data,'acopio')));
