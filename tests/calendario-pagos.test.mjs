import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// 23/12/2026: el calendario de pagos a proveedores se ve como lista o como calendario mensual.
const hoy=new Date(),dia=(m,d)=>new Date(hoy.getFullYear(),hoy.getMonth()+m,d);
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'),dmy=d=>iso(d).split('-').reverse().join('/');
const txt=s=>{const e=document.querySelector(s);assert.ok(e,s);return e.textContent.replace(/\u00a0/g,' ').replace(/\s+/g,' ');};
const fac=(id,total,vence,prov='prov')=>({id,proveedor_id:prov,tipo:'factura',fecha:iso(dia(-3,1)),neto:total,iva:0,total,vencimiento:iso(vence),comprobante:'F-'+id,detalle:''});
function seed(data){const t=data.tables;t.sucursales=[{id:'qa',nombre:'QA',activa:true}];
 t.proveedores=[{id:'prov',nombre:'Proveedor QA',rubros:[],modalidades:['Transferencia'],plazo_dias:30,activo:true},{id:'otro',nombre:'Otro QA',rubros:[],modalidades:['Transferencia'],plazo_dias:0,activo:true}];
 t.movimientos_proveedor=[fac('vieja',700,dia(-2,10)),fac('a',1000,dia(1,15)),fac('b',500,dia(1,15),'otro'),fac('c',300,dia(2,3))];
 t.cheques=[{id:'ch',tipo:'propio',numero:'9001',banco:'Banco',monto:250,estado:'emitido',proveedor_id:'prov',sucursal:'qa',origen:'Pago',fecha_emision:iso(hoy),fecha_cobro:iso(dia(1,20)),historial:[],metadata:{}}];}
const abrir=async h=>{await h.nav('proveedores');await h.click('[data-pvtab2="calendario"]');};

test('arranca en lista, cambia a calendario y recuerda la vista elegida',()=>withSystem(async h=>{
 await abrir(h);assert.equal(document.querySelector('.cal-pagos'),null);assert.match(txt('#content'),/Vencidos.*F-vieja/);
 await h.click('[data-pvcal="mes"]');assert.ok(document.querySelector('.cal-pagos'));assert.match(txt('#pvcal-antes'),/1 pago vencido de meses anteriores · \$ 700/);
 await h.nav('inicio');await abrir(h);assert.ok(document.querySelector('.cal-pagos'));
 await h.click('#content .btn-row [data-pvcal="lista"]');assert.equal(document.querySelector('.cal-pagos'),null);
},seed));
test('cada pago cae en su día, con el total del mes, y al tocar el día se puede pagar',()=>withSystem(async h=>{
 await abrir(h);await h.click('[data-pvcal="mes"]');await h.click('#pvcal-next');
 assert.match(txt('#pvcal-total'),/3 pagos pendientes · \$ 1\.750/);assert.equal(document.querySelectorAll('[data-pvdia]').length,2);
 const sel='[data-pvdia="'+dmy(dia(1,15))+'"]';assert.match(txt(sel),/Proveedor QA\$ 1\.000/);assert.match(txt(sel),/Otro QA\$ 500/);assert.match(txt('[data-pvdia="'+dmy(dia(1,20))+'"]'),/Cheque nº 9001\$ 250/);
 const grilla=[...document.querySelectorAll('.cal-pagos .cal-cell')];assert.equal(grilla.indexOf(document.querySelector(sel))%7,(dia(1,15).getDay()+6)%7,'el día cae en su columna');
 document.querySelector(sel).click();assert.match(txt('#pvcal-dia'),/F-a.*F-b/);await h.click('#pvcal-dia .btn-primary');assert.ok(document.getElementById('pp-monto'));
 await h.close();await h.click('#pvcal-next');assert.equal(document.getElementById('pvcal-dia'),null);assert.match(txt('#pvcal-total'),/1 pago pendiente · \$ 300/);
 await h.click('#pvcal-hoy');assert.equal(document.getElementById('pvcal-hoy'),null);assert.ok(document.querySelector('.cal-cell.today'));
},seed));
test('sin permiso de importes el calendario no muestra montos ni deja pagar',()=>withSystem(async h=>{
 await abrir(h);await h.click('[data-pvcal="mes"]');await h.click('#pvcal-next');document.querySelector('[data-pvdia]').click();assert.match(txt('#pvcal-dia'),/F-a/);assert.doesNotMatch(txt('#content'),/\$/);assert.doesNotMatch(document.getElementById('content').innerHTML,/aria-label="[^"]*\$/);assert.equal(document.querySelector('#pvcal-dia .btn-primary'),null);
},data=>{seed(data);const r=structuredClone(data.tables.roles.find(x=>x.id==='dueno'));r.id='sin_montos';r.acciones=r.acciones.filter(x=>!['verMontos','proveedoresPagos'].includes(x));data.tables.roles.push(r);data.profiles[0].rol_id=r.id;}));
