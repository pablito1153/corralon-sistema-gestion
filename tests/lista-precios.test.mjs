import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';
import {createTsLoader} from './helpers/load-ts.mjs';

// 23/12/2026: el costo se maneja desde Compras (costo final, precio de venta fijo) y los precios desde el módulo Lista de precios.
const txt=e=>e.textContent.replace(/\u00a0/g,' ').replace(/\s+/g,' ');
const seed=(ajuste)=>data=>{const t=data.tables;t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];t.categorias=[{nombre:'Materiales'},{nombre:'Otros'}];
 const p=(codigo,costo,categoria='Materiales')=>({codigo,nombre:'Producto '+codigo,categoria,unidad:'Unidad',costo,estado:'activo',publicado:false,por_encargo:false,metadata:{ivaPct:21}});
 t.productos=[p('A',1000),p('B',2000),p('C',0,'Otros')];t.listas_precios=[{id:'pos',nombre:'Mostrador',margen_pct:50,overrides:{B:2200}},{id:'pedidos',nombre:'Pedidos',margen_pct:40,overrides:{}}];
 t.stock_sucursal=t.productos.map(x=>({id:JSON.stringify([x.codigo,'qa']),producto_codigo:x.codigo,sucursal:'qa',cantidad:50}));
 t.proveedores=[{id:'prov',nombre:'Proveedor QA',rubros:[],modalidades:['Transferencia'],plazo_dias:30,activo:true}];
 t.producto_proveedores=[{id:'rel-A',producto_codigo:'A',proveedor_id:'prov',costo:1000,principal:true}];ajuste?.(data);};
const prod=(h,c)=>h.data.tables.productos.find(p=>p.codigo===c);
const over=(h,l='pos')=>h.data.tables.listas_precios.find(x=>x.id===l).overrides;
const comprar=async(h,precio,iva='21')=>{await h.nav('compras');await h.click('#oc-nueva');await h.change('#oc-proveedor','prov');await h.change('#oc-producto','A');await h.change('#oc-precio-0',precio);await h.change('#oc-iva',iva);};
const fila=c=>document.querySelector(`[data-lpfila="${c}"]`);
const marcar=async(h,c)=>{const e=fila(c).querySelector('.lp-sel');e.checked=true;await e.onchange();await new Promise(r=>setTimeout(r,5));};

test('cuentas: costo final, ganancia y reglas de precio',()=>{
 const {finalCost,profit,priceByRule}=createTsLoader()(process.cwd()+'/packages/shared/src/purchase-cost.ts');
 assert.equal(finalCost(1200,21,100),1552);assert.deepEqual(profit(1500,1000),{monto:500,pct:50});assert.equal(profit(1500,0),null);assert.equal(profit(0,10),null);
 assert.equal(priceByRule({tipo:'pct',valor:10},1500,0),1650);assert.equal(priceByRule({tipo:'monto',valor:-200},1500,0),1300);assert.equal(priceByRule({tipo:'ganancia',valor:30},0,1000),1300);
 assert.equal(priceByRule({tipo:'ganancia',valor:30},1500,0),null);assert.equal(priceByRule({tipo:'pct',valor:10},0,1000),null);assert.equal(priceByRule({tipo:'monto',valor:-2000},1500,0),null);
 assert.equal(priceByRule({tipo:'pct',valor:10},12.5,0),13.75);
});
test('la compra muestra el costo anterior y el final; al guardar pisa el costo y deja fijo el precio de venta',()=>withSystem(async h=>{
 await comprar(h,'1200');const r=txt(h.$('#oc-item-costo-0'));
 assert.match(r,/Costo final \$ 1\.452/);assert.match(r,/antes \$ 1\.000 ▲ \+45,2%/);assert.match(r,/se vende a \$ 1\.500 · ganancia \$ 48/);
 await h.click('#oc-confirmar');const c=h.commits.find(x=>x.operation==='purchase.edit');
 assert.deepEqual(Object.keys(c.changes).filter(t=>['productos','listas_precios','producto_proveedores','historial_precios'].includes(t)),[],'el navegador no manda costos ni precios');
 assert.equal(c.changes.orden_compra_items.upsert[0].costo_unitario,1200);assert.equal(prod(h,'A').costo,1452);assert.equal(over(h).A,1500);assert.equal(over(h,'pedidos').A,1400);
 // La próxima compra propone el precio sin IVA, no el final (si no, el IVA se sumaría dos veces).
 await h.close();await h.click('#oc-nueva');await h.change('#oc-proveedor','prov');await h.change('#oc-producto','A');assert.equal(Number(h.$('#oc-precio-0').value),1200);
},seed()));
test('sin precio de compra avisa y no toca el costo',()=>withSystem(async h=>{
 await comprar(h,'');assert.match(txt(h.$('#oc-item-costo-0')),/Escribí el precio/);await h.click('#oc-confirmar');assert.equal(h.data.tables.ordenes_compra.length,1);assert.equal(prod(h,'A').costo,1000);
},seed()));
test('después de la compra el artículo figura como «Subió el costo» hasta que se cambia o se mantiene el precio',()=>withSystem(async h=>{
 await comprar(h,'1200');await h.click('#oc-confirmar');await h.close();await h.nav('listaprecios');
 assert.match(txt(fila('A')),/\$ 1\.452antes \$ 1\.000/);assert.match(txt(fila('A')),/Subió el costo/);assert.doesNotMatch(txt(fila('B')),/Subió/);
 await marcar(h,'A');await h.click('#lp-mantener');assert.doesNotMatch(txt(fila('A')),/Subió/);assert.equal(over(h).A,1500);assert.equal(prod(h,'A').costo,1452);
},seed()));
test('ordena por ganancia, filtra y cambia un precio desde la fila con revisión e historial',()=>withSystem(async h=>{
 await h.nav('listaprecios');const orden=()=>[...document.querySelectorAll('[data-lpfila]')].map(e=>e.dataset.lpfila).join('');
 assert.equal(orden(),'BAC');await h.change('#lp-orden','pct-desc');assert.equal(orden(),'ABC');assert.match(txt(fila('C')),/Sin costo.*Sin precio/);
 await h.change('#lp-p-A','900');assert.match(txt(fila('A')),/hoy \$ 1\.500\$ -100-10%Se vende a pérdida/);assert.equal(over(h).A,undefined,'es un borrador');
 await h.change('#lp-p-A','1800');await h.click('#lp-revisar');assert.match(txt(h.$('#lp-revision')),/Producto A.*\$ 1\.500.*\$ 1\.800.*\+20%.*\$ 800 \(80%\)/);
 await h.click('#lp-ok');assert.equal(over(h).A,1800);assert.equal(over(h).B,2200);assert.equal(prod(h,'A').costo,1000);assert.equal(h.commits.at(-1).operation,'data.edit');
 const hist=h.data.tables.historial_precios.at(-1);assert.equal(hist.metadata.origen,'Lista de precios');assert.equal(hist.productos,1);assert.ok(hist.usuario);assert.equal(document.getElementById('lp-pendientes'),null);
},seed()));
test('en masa: marca los filtrados y llega a una ganancia en las dos listas; saltea los que no tienen costo',()=>withSystem(async h=>{
 await h.nav('listaprecios');const t=h.$('#lp-todos');t.checked=true;await t.onchange({target:t});await new Promise(r=>setTimeout(r,5));
 await h.change('#lp-regla','ganancia');h.$('#lp-valor').value='30';const a=h.$('#lp-ambas');a.checked=true;a.onchange({target:a});await h.click('#lp-aplicar');
 assert.match(txt(h.$('#lp-pendientes')),/4 precios cambiados/);await h.click('#lp-revisar');await h.click('#lp-ok');
 assert.equal(over(h).A,1300);assert.equal(over(h).B,2600);assert.equal(over(h,'pedidos').A,1300);assert.equal(over(h).C,undefined);
},seed()));
test('solo lo abren Dueño y Administrador general',()=>withSystem(async h=>{
 assert.ok(document.querySelector('[data-nav="listaprecios"]').classList.contains('hidden-role'));
},seed(d=>{const r=structuredClone(d.tables.roles.find(x=>x.id==='dueno'));r.id='administrativo';d.tables.roles=d.tables.roles.filter(x=>x.id!=='administrativo').concat(r);d.profiles[0].rol_id='administrativo';})));
test('un artículo sin precio no entra a la venta',()=>withSystem(async h=>{
 await h.nav('pos');const pick=c=>document.querySelector(`#pos-product-list [data-codigo="${c}"]`);assert.ok(pick('C'),'está en el catálogo');
 await h.click(pick('C'));assert.match(document.body.textContent,/no tiene precio de venta/);assert.equal(document.querySelectorAll('.cart-row').length,0);
 await h.click(pick('A'));assert.equal(document.querySelectorAll('.cart-row').length,1);
},seed()));
test('cancelar la compra devuelve el costo anterior y el precio sigue igual; corregir el IVA lo recalcula',()=>withSystem(async h=>{
 await comprar(h,'1200');await h.click('#oc-confirmar');await h.close();await h.nav('compras');await h.click('.oc-ver');
 await h.change('#oc-det-iva','0');assert.equal(prod(h,'A').costo,1200);assert.equal(over(h).A,1500);
 const b=[...document.querySelectorAll('.modal button')].find(x=>/Cancelar (la )?(orden|compra)/i.test(x.textContent));assert.ok(b,'botón cancelar');const espera=h.click(b);
 for(let i=0;i<40&&h.data.tables.ordenes_compra[0].estado!=='cancelada';i++){const ok=[...document.querySelectorAll('.modal .btn-danger,.modal .btn-primary')].at(-1);await new Promise(r=>setTimeout(r,25));if(i===8&&ok)await h.click(ok);}
 await espera;assert.equal(h.data.tables.ordenes_compra[0].estado,'cancelada');assert.equal(prod(h,'A').costo,1000);assert.equal(over(h).A,1500);
},seed()));
