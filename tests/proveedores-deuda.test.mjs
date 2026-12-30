import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';

// 23/12/2026: alta e importación de proveedores con la deuda que ya tenían y su plazo.
const {planSupplierImport,parseImportDate}=createTsLoader()(root+'/packages/shared/src/csv-import.ts');
const today='23/12/2026',HEAD='nombre;plazo;deuda;vencimiento;comprobante;fecha\n';
const plan=(rows,existing=[],o={})=>planSupplierImport(HEAD+rows,existing,{today,...o});
const deudas=p=>p.rows.map(r=>r.action==='error'?'error':r.data.deuda?[r.data.deuda.total,r.data.deuda.vencimiento]:null);

test('fechas de planilla: día/mes/año, dos dígitos e ISO; las imposibles se rechazan',()=>{
 assert.equal(parseImportDate('5/1/2027'),'05/01/2027');assert.equal(parseImportDate('05-01-27'),'05/01/2027');assert.equal(parseImportDate('2027-01-05'),'05/01/2027');
 for(const mala of ['31/02/2027','13/13/2027','mañana','2027'])assert.equal(parseImportDate(mala),null);
});
test('el vencimiento sale de la planilla o del plazo, y varias filas suman facturas al mismo proveedor',()=>{
 const p=plan('Cal SA;15;$ 1.234,50;;;\nCal SA;;2000;10/01/2027;A-2;01/12/2026\nCal SA;;500;;A-3;01/12/2026\nSin deuda;30;0;;;\nDefecto;;700;;;');
 assert.deepEqual(p.rows.map(r=>r.action),['create','debt','debt','create','create']);
 assert.deepEqual(deudas(p),[[1234.5,'07/01/2027'],[2000,'10/01/2027'],[500,'31/12/2026'],null,[700,'22/01/2027']]);
});
test('filas con problemas no cargan nada y explican por qué',()=>{
 const p=plan('A;;x;;;\nB;;-5;;;\nC;;5;31/02/2027;;\nD;;5;;;01/01/2028\nE;;5;01/12/2026;;05/12/2026\nF;;;01/01/2027;;\nG;;5;;;\nG;;5;;;\nG;;;;;');
 assert.deepEqual(p.rows.map(r=>r.action),['error','error','error','error','error','error','create','error','error']);
 assert.equal(plan('A;;5;;;',[],{allowDebt:false}).errors,1);
});
test('si falla la primera fila de un proveedor, la siguiente deuda igual lo crea',()=>{
 assert.deepEqual(plan('A;;5;malo;;\nA;;7;;;').rows.map(r=>r.action),['error','create']);
});
test('volver a importar la misma planilla no duplica deudas',()=>{
 const ex=[{id:'p',nombre:'Cal SA'}],records=[{proveedorId:'p',tipo:'factura',comprobante:'A-1',total:900},{proveedorId:'p',tipo:'factura',comprobante:'Saldo inicial',total:300,vencimiento:'22/01/2027',saldoInicial:true}];
 const p=plan('Cal SA;;900;;a-1;\nCal SA;;300;;;\nCal SA;;300;09/02/2027;;\nCal SA;;400;;;',ex,{records});
 assert.deepEqual(deudas(p),['error','error',[300,'09/02/2027'],[400,'22/01/2027']]);
});

const pick=async csv=>{const input=document.querySelector('#imp-archivo');Object.defineProperty(input,'files',{value:[{name:'p.csv',...(typeof csv==='string'?{text:async()=>csv}:{arrayBuffer:async()=>csv})}],configurable:true});await input.onchange.call(input,{target:input});};
const seed=d=>{d.tables.proveedores=[{id:'pr',nombre:'Proveedor QA',modalidades:['Cuenta corriente'],rubros:[],plazo_dias:20,cuit:'',condicion_iva:'IVA por artículo'}];};
test('importar desde la pantalla: crea proveedores, carga sus deudas, y se ven en saldo y calendario',()=>withSystem(async h=>{
 await h.nav('proveedores');await h.click('#prov-importar');
 await pick('nombre;plazo;deuda;vencimiento;comprobante;fecha\nNuevo SA;45;1000;05/01/2030;A-1;01/12/2026\nNuevo SA;;500;05/02/2030;A-2;02/12/2026\nProveedor QA;;250;05/03/2030;;\n');
 assert.match(h.$('#imp-deudas').textContent,/3 por .*1\.750/);await h.click('#imp-ok');
 const t=h.data.tables,nuevo=t.proveedores.find(p=>p.nombre==='Nuevo SA');assert.equal(t.proveedores.length,2);
 assert.deepEqual(t.movimientos_proveedor.map(m=>[m.proveedor_id,m.tipo,m.total,m.iva,m.metadata.saldoInicial]),[[nuevo.id,'factura',1000,0,true],[nuevo.id,'factura',500,0,true],['pr','factura',250,0,true]]);
 assert.deepEqual(h.commits.slice(-2).map(c=>c.operation),['data.edit','provider.record']);
 await h.nav('proveedores');assert.match(h.$('#content').textContent,/Nuevo SA[\s\S]*1\.500/);
 await h.click('[data-pvtab2="calendario"]');assert.match(h.$('#content').textContent,/A-1/);assert.match(h.$('#content').textContent,/Deuda anterior al sistema/);
 // Segunda vez: nada nuevo para cargar, y solo la deuda nueva de un proveedor que ya existe.
 await h.click('[data-pvtab2="lista"]');await h.click('#prov-importar');
 await pick('nombre;deuda;comprobante\nNuevo SA;1000;A-1\nNuevo SA;80;A-9\n');await h.click('#imp-ok');
 assert.equal(h.data.tables.movimientos_proveedor.length,4);assert.equal(h.data.tables.proveedores.length,2);
},seed));
test('un CSV guardado por Excel en Windows conserva los acentos y reconoce «Plazo (días)» y «Razón social»',()=>withSystem(async h=>{
 await h.nav('proveedores');await h.click('#prov-importar');
 await pick(new Uint8Array(Buffer.from('Razón social;Plazo (días);Deuda\nÁridos Ñandú;12;90\n','latin1')).buffer);await h.click('#imp-ok');
 const p=h.data.tables.proveedores.find(x=>x.nombre==='Áridos Ñandú');assert.ok(p);assert.equal(h.data.tables.movimientos_proveedor[0].total,90);
},seed));
test('alta manual con deuda: exige el importe si hay vencimiento y la carga aparte del proveedor',()=>withSystem(async h=>{
 await h.nav('proveedores');await h.click('#prov-nuevo');h.$('#pvf-nombre').value='Manual SA';h.$('#pvf-vence').value='2030-01-05';
 await h.click('#pvf-ok');assert.equal(h.data.tables.proveedores.length,1);
 h.$('#pvf-deuda').value='3000';await h.click('#pvf-ok');
 const m=h.data.tables.movimientos_proveedor;assert.equal(m.length,1);assert.equal(m[0].total,3000);assert.equal(h.data.tables.proveedores.length,2);
},seed));
test('editar un proveedor sin tocar la deuda no agrega nada',()=>withSystem(async h=>{
 await h.nav('proveedores');await h.click('.prov-ver');await h.click('#prov-editar');h.$('#pvf-contacto').value='Marta';await h.click('#pvf-ok');
 assert.equal(h.data.tables.proveedores[0].contacto,'Marta');assert.equal(h.data.tables.movimientos_proveedor.length,0);
},seed));
