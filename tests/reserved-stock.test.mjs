import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';

const load=createTsLoader(),{buildReservedStockIndex,reservedStock,reservedByPickups}=load(root+'/packages/shared/src/reserved-stock.ts');

/* Copia literal del cálculo directo de runtime.ts (stockComprometido / stockReservadoRetiros) antes del índice. */
const redondear2=n=>Math.round(n*100)/100;
function directoRetiros(state,codigo,sucursal){
  return redondear2((state.entregas||[]).reduce((acc,e)=> e.sucursal===sucursal ? acc + Math.max(0, Number((e.reservado||{})[codigo])||0) : acc, 0));
}
function directoComprometido(state,codigo,sucursal){
  return redondear2(state.acopios.reduce((acc,a)=>{
    if(a.sucursal!==sucursal) return acc;
    return acc + a.materiales.filter(m=>m.codigo===codigo).reduce((s,m)=>s+Math.max(0,m.comprado-m.retirado),0);
  }, 0) + directoRetiros(state,codigo,sucursal));
}

/* Generador determinístico (mulberry32): miles de escenarios reproducibles. */
function rng(seed){return ()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const SUCS=['qa','s2','s3'],CODS=['A','B','C','D','10','0010','E'];
function cantidad(r){const k=r();return k<.2?0:k<.4?Math.floor(r()*50):k<.6?Math.round(r()*1000)/100:k<.75?[0.1,0.2,0.3,0.7,1.1][Math.floor(r()*5)]:k<.85?Math.round(r()*30*3)/3:Math.round(r()*100*7)/7;}
function escenario(seed){
  const r=rng(seed),pick=a=>a[Math.floor(r()*a.length)];
  const acopios=Array.from({length:Math.floor(r()*12)},(_,i)=>({id:'a'+i,sucursal:pick(SUCS),materiales:Array.from({length:Math.floor(r()*5)},()=>{const comprado=cantidad(r);const modo=r();
    /* retiro total, parcial, nada, o más de lo comprado (no puede reservar negativo) */
    const retirado=modo<.25?comprado:modo<.6?Math.round(comprado*r()*100)/100:modo<.8?0:comprado+cantidad(r);
    return {codigo:pick(CODS),comprado,retirado};})}));
  const entregas=Array.from({length:Math.floor(r()*10)},(_,i)=>{const e={id:'e'+i,sucursal:pick(SUCS)};const k=r();
    if(k<.15) return e; if(k<.25) {e.reservado=null;return e;}
    e.reservado={};for(let j=0,n=Math.floor(r()*4);j<n;j++){const c=pick(CODS);const v=r();e.reservado[c]=v<.1?-cantidad(r):v<.2?String(cantidad(r)):v<.25?'x':cantidad(r);}
    return e;});
  return {acopios,entregas};
}

test('el índice de stock reservado da exactamente lo mismo que el cálculo directo (acopios, retiros parciales y reservas)',()=>{
  let comparados=0,conReserva=0;
  for(let seed=1;seed<=3000;seed++){
    const state=escenario(seed),ix=buildReservedStockIndex(state.acopios,state.entregas);
    for(const suc of [...SUCS,'otra'])for(const cod of [...CODS,'sin-movimientos']){
      const esperado=directoComprometido(state,cod,suc),obtenido=reservedStock(ix,cod,suc);
      assert.ok(Object.is(obtenido,esperado),`seed ${seed} ${cod}@${suc}: ${obtenido} ≠ ${esperado}`);
      assert.ok(Object.is(reservedByPickups(ix,cod,suc),directoRetiros(state,cod,suc)),`retiros seed ${seed} ${cod}@${suc}`);
      comparados++;if(esperado>0)conReserva++;
    }
  }
  assert.ok(comparados>90000&&conReserva>10000,'la muestra cubre muchos casos con reserva');
});

test('el índice respeta casos borde del cálculo directo: códigos numéricos, sin entregas y propiedades heredadas',()=>{
  const state={acopios:[{sucursal:'qa',materiales:[{codigo:10,comprado:5,retirado:1},{codigo:'10',comprado:7,retirado:0}]}],entregas:[{sucursal:'qa',reservado:{10:2}}]};
  const ix=buildReservedStockIndex(state.acopios,state.entregas);
  /* acopios compara con === (10 ≠ '10'); retiros busca por propiedad (10 y '10' son la misma clave) */
  for(const cod of [10,'10','toString','constructor','__proto__'])assert.equal(reservedStock(ix,cod,'qa'),directoComprometido(state,cod,'qa'));
  const sinEntregas=buildReservedStockIndex(state.acopios,undefined);
  assert.equal(reservedStock(sinEntregas,10,'qa'),directoComprometido({...state,entregas:undefined},10,'qa'));
});

const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
function base(data){
 const t=data.tables;
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 t.zonas_entrega=[{id:'z1',nombre:'Centro',rural:false,flete_fijo:0,km_default:0}];
 t.clientes=[{id:'cliente',nombre:'Cliente QA testing',direccion:'Calle QA 100',localidad:'Villa QA',telefono:'3850000000',zona_id:'z1',limite_credito:0},
  {id:'consumidor-final',nombre:'Consumidor final',limite_credito:0,metadata:{sistema:true}}];
 t.productos=[{codigo:'P',nombre:'Cemento QA testing',categoria:'Materiales',unidad:'Bolsa',costo:100,estado:'activo',por_encargo:false,metadata:{ivaPct:21}}];
 t.stock_sucursal=[{id:'["P","qa"]',producto_codigo:'P',sucursal:'qa',cantidad:40}];
 t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0,usuario:'Cajera QA',turno:'mañana',fecha_apertura:iso(new Date()),hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];
 /* acopio con retiro parcial: 20 comprados, 5 retirados → 15 reservados */
 t.acopios=[{id:'a1',cliente_id:'cliente',sucursal:'qa',fecha:iso(new Date()),total_venta:2000,historial:[],orden:0}];
 t.acopio_materiales=[{id:'["a1",0]',acopio_id:'a1',codigo:'P',nombre:'Cemento QA testing',comprado:20,retirado:5,orden:0}];
 t.ventas.push({numero:1,cliente_id:'cliente',vendedor:'Propietario QA',sucursal:'qa',subtotal:1000,descuento:0,total:1000,descuento_pct:0,estado:'esperando_cobro',condicion:'contado',modalidad:'retiro',fecha:iso(new Date()),hora:'10:00',entrega:{tipo:'retiro'},metadata:{}});
 t.venta_items.push({id:'[1,0]',venta_numero:1,codigo:'P',nombre:'Cemento QA testing',cantidad:10,precio:100,costo:100,orden:0,metadata:{ventaStock:true}});
}
const resumen=()=>document.querySelector('tr.inv-row[data-codigo="P"]').textContent.replace(/\s+/g,' ');

test('inventario y punto de venta usan el índice y reflejan cada movimiento de stock (retiro inmediato y retiro parcial)',()=>withSystem(async h=>{
 const vista=async()=>{await h.nav('inventario');if(document.querySelector('#inv-vista-detallada'))await h.click('#inv-vista-detallada');return resumen();};
 /* físico 40 − acopio pendiente 15 − ticket enviado a Caja 10 = 15 disponibles */
 assert.match(await vista(),/15 disponibles.*Stock: 40 · Reservado: 25/);
 /* se cobra el retiro de 10: baja el stock y se libera la reserva; el disponible no cambia */
 await h.nav('caja');await h.click('.caja-ver');await h.click('#cobro-confirmar');
 assert.match(await vista(),/15 disponibles.*Stock: 30 · Reservado: 15/);
 await h.nav('pos');assert.match(h.$('.product-pick[data-codigo="P"]').textContent,/Stock 15/);
 /* retiro parcial de 4: ya estaba descontado, no mueve el stock */
 await h.nav('entregas');await h.click('.entrega-parcial');h.$('.parcial-cant[data-idx="0"]').value='4';await h.click('#parcial-ok');
 assert.match(await vista(),/15 disponibles.*Stock: 30 · Reservado: 15/);
},data=>base(data)));
