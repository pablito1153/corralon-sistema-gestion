import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// 23/12/2026: módulo Reparto de ganancias. La cuenta se prueba en reparto-ganancias.test.mjs; acá, la pantalla y quién entra.
const iso=(meses,dia)=>{const d=new Date();return new Date(Date.UTC(d.getFullYear(),d.getMonth()-meses,dia)).toISOString().slice(0,10);};
const anterior=iso(1,1).slice(0,7),actual=iso(0,1).slice(0,7);
const txt=e=>e.textContent.replace(/\u00a0/g,' ').replace(/\s+/g,' ');
const espera=()=>new Promise(r=>setTimeout(r,25));
const seed=(ajuste)=>data=>{const t=data.tables;t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];t.clientes=[{id:'c1',nombre:'Cliente QA',limite_credito:0}];
 t.productos=[{codigo:'A',nombre:'Arena',costo:70000,estado:'activo',metadata:{}}];
 t.ventas=[{numero:1,cliente_id:'c1',sucursal:'qa',vendedor:'Nadie',estado:'pagado',subtotal:100000,descuento:0,total:100000,fecha:iso(1,2),hora:'10:00',entrega:{tipo:'retiro'}}];
 t.venta_items=[{id:'[1,0]',venta_numero:1,codigo:'A',nombre:'Arena',cantidad:1,precio:100000,costo:70000,es_combo:false,componentes:[]}];
 t.movimientos_caja=[{id:'m1',pedido_numero:1,tipo:'venta',canal:'pos',sucursal:'qa',medio_pago:'Efectivo',monto:100000,fecha:iso(1,2),hora:'10:00'}];
 t.movimientos_manuales=[{id:'nafta',caja:'pos',tipo:'egreso',sucursal:'qa',monto:4000,descripcion:'Nafta',categoria:'Combustible',fecha:iso(1,3)},{id:'ret',caja:'pos',tipo:'egreso',sucursal:'qa',monto:6000,descripcion:'Para Ana',categoria:'Retiro del dueño',fecha:iso(1,4)}];ajuste?.(data);};
const socios=[{id:'s1',nombre:'Ana',perfilId:null,porcentaje:50,activo:true},{id:'s2',nombre:'Beto',perfilId:null,porcentaje:30,activo:true}];
const con=data=>{data.reparto={socios:structuredClone(socios),gastos:[],retiros:[],meses:[]};};
const abrir=async h=>{await h.nav('reparto');await espera();};

test('carga un socio con usuario nuevo que solo ve su parte, y no deja pasar de 100%',async()=>withSystem(async h=>{
 await abrir(h);assert.match(txt(h.$('#rg-partes')),/Todavía no hay socios/);
 await h.click('[data-rgtab="socios"]');await h.click('#rg-socio');
 h.enter('#rgs-nombre','Ana');h.enter('#rgs-pct','60');h.enter('#rgs-login','ana.socia');h.enter('#rgs-clave','secreta1');await h.click('#rgs-ok');
 assert.equal(h.userSaves.length,1);assert.equal(h.userSaves[0].rol,'socio');assert.equal(h.data.reparto.socios.length,1);assert.ok(h.data.reparto.socios[0].perfilId);
 assert.match(txt(h.$('#rg-socios')),/Ana.*ana\.socia.*60/);
 await h.click('#rg-socio');h.enter('#rgs-nombre','Beto');h.enter('#rgs-pct','41');await h.change('#rgs-usuario','');await h.click('#rgs-ok');
 assert.equal(h.data.reparto.socios.length,1,'60 + 41 no entra');h.enter('#rgs-pct','40');await h.click('#rgs-ok');assert.equal(h.data.reparto.socios.length,2);
},seed()));

test('la cuenta del mes, el gasto fuera de caja, el cierre y el retiro a nombre de un socio',async()=>withSystem(async h=>{
 await abrir(h);assert.match(txt(h.$('#rg-cuenta')),/Ganancia de lo cobrado.*30\.000.*Gastos pagados por caja.*4\.000.*Para repartir.*26\.000/);
 assert.match(txt(h.$('#rg-partes')),/Ana50.*13\.000.*Beto30.*7\.800.*Queda en el negocio.*5\.200/);
 await h.click('#rg-gasto');h.enter('#gf-monto','6000');await h.change('#gf-rubro','Alquiler');h.enter('#gf-det','Alquiler del galpón');await h.click('#gf-ok');assert.match(txt(h.$('#rg-total')),/20\.000/);
 assert.equal(h.data.reparto.gastos[0].fecha.slice(0,7),anterior);
 globalThis.confirm=()=>true;await h.click('#rg-cerrar');await espera();
 const mes=h.data.reparto.meses[0];assert.equal(mes.periodo,anterior);assert.equal(mes.distribuible,20000);assert.deepEqual(mes.partes.map(p=>p.monto),[10000,6000]);assert.deepEqual(mes.resumen.congelado,{'pos:1':[70000,0]});
 await h.click('[data-rgtab="retiros"]');assert.match(txt(h.$('#rg-sinanotar')),/Para Ana.*6\.000/);
 const s=h.$('[data-rgasignar="ret"]');s.value='s1';await s.onchange();assert.equal(document.getElementById('rg-sinanotar'),null);
 await h.click('[data-rgtab="cerrados"]');assert.match(txt(h.$('[data-rgcerrado]')),/Ana.*10\.000.*6\.000.*4\.000/);
 await h.click('[data-rgtab="mes"]');
 await h.click('#rg-sig');assert.equal(document.getElementById('rg-cerrar'),null,'el mes en curso no se cierra');assert.match(txt(h.$('#rg-partes')),/provisorio/);
 assert.equal(h.commits.length,0,'el reparto no toca los datos del negocio');
},seed(con)));

test('si hubo cobros nuevos al cerrar, la base lo rechaza y no se guarda',async()=>withSystem(async h=>{
 await abrir(h);globalThis.confirm=()=>{h.data.revision++;return true;};await h.click('#rg-cerrar');await espera();
 assert.equal(h.data.reparto.meses.length,0);assert.ok(h.$('#rg-cerrar'));
},seed(con)));

const como=(rol,extra)=>seed(data=>{con(data);data.reparto.meses=[{periodo:anterior,distribuible:20000,partes:[{socioId:'s1',nombre:'Ana',porcentaje:50,monto:10000},{socioId:'s2',nombre:'Beto',porcentaje:30,monto:6000}],resumen:{resultado:20000,propio:20000,ajustes:0,arrastre:0,congelado:{}}}];
 data.reparto.retiros=[{id:'r',socioId:'s1',fecha:iso(0,1),monto:4000,detalle:'Transferencia',manualId:null,anulado:false}];
 data.tables.roles.push({id:'socio',nombre:'Socio',sistema:true,modulos:['reparto'],acciones:[]});data.profiles[0].rol_id=rol;data.identity={role:rol==='admin_general'?'admin':'staff',roleId:rol,...extra};if(extra.partner)data.reparto.socios[0].perfilId=data.profiles[0].id;});
test('el socio entra directo a su parte y no ve nada más',async()=>withSystem(async h=>{
 await espera();const visibles=[...document.querySelectorAll('.nav-item:not(.hidden-role)')].map(e=>e.dataset.nav);assert.deepEqual(visibles,['reparto']);
 const t=txt(document.getElementById('content'));assert.match(t,/Te tocó.*10\.000.*Ya cobraste.*4\.000.*Te falta cobrar.*6\.000/);assert.doesNotMatch(t,/Beto/);assert.equal(document.getElementById('rg-tabs'),null);
},como('socio',{partner:true})));
test('un empleado que es socio suma el módulo; quien no es socio no lo ve',async()=>{
 await withSystem(async h=>{await abrir(h);assert.match(txt(document.getElementById('content')),/Hola, Ana/);assert.ok(document.querySelector('.nav-item[data-nav="inicio"]:not(.hidden-role)'));},como('admin_general',{partner:true}));
 await withSystem(async()=>{assert.ok(document.querySelector('.nav-item[data-nav="reparto"].hidden-role'));},como('admin_general',{partner:false}));
});
