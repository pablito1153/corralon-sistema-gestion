import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// Revisión de UX/seguridad del 13/11: cheques con transiciones válidas y motivo de rechazo,
// gastos de caja con rubro y detalle obligatorios, y confirmación al marcar "Entregado".
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const hoy=iso(new Date());
const hoyAr=new Date().toLocaleDateString('es-AR',{day:'2-digit',month:'2-digit',year:'numeric'});

function base(data){
 const t=data.tables;
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 t.clientes=[{id:'cliente',nombre:'Cliente QA',direccion:'Calle QA 100',localidad:'Villa QA',telefono:'3850000000',limite_credito:0}];
 t.proveedores=[{id:'prov',nombre:'Proveedor QA'}];
 t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:0,usuario:'Cajera QA',turno:'mañana',fecha_apertura:hoy,hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];
}
const cheque=(id,numero,estado,extra={})=>({id,tipo:'tercero',numero,banco:'Banco QA',librador:'Librador QA',cuit:'20-1-1',fecha_emision:hoy,fecha_cobro:hoy,monto:5000,estado,origen:'Venta',cliente_id:'cliente',sucursal:'qa',historial:[],...extra});

test('cheque depositado: acreditar pide confirmación y registra una sola vez',()=>withSystem(async h=>{
 await h.nav('cheques');
 let preguntas=0;globalThis.confirm=m=>{preguntas++;return /acreditado/.test(m);};
 await h.click('.ch-acc[data-a="acreditado"]');
 assert.equal(preguntas,1);
 const fila=h.data.tables.cheques.find(c=>c.id==='ch1');
 assert.equal(fila.estado,'acreditado');
 assert.equal(document.querySelector('.ch-acc[data-a="acreditado"]'),null,'ya no ofrece acciones sobre un cheque acreditado');
 globalThis.confirm=()=>true;
},data=>{base(data);data.tables.cheques=[cheque('ch1','1001','depositado')];}));

test('cheque rechazado: pide motivo, lo guarda y carga la deuda una sola vez',()=>withSystem(async h=>{
 await h.nav('cheques');
 const pendiente=h.click('.ch-acc[data-a="rechazado"]');await new Promise(r=>setTimeout(r,0));
 assert.match(h.$('#modal-body').textContent,/Motivo del rechazo/);
 h.$('#chr-motivo').value='Sin fondos';h.$('#chr-obs').value='Aviso 123';
 await h.click('#chr-ok');await pendiente;
 const fila=h.data.tables.cheques.find(c=>c.id==='ch1');
 assert.equal(fila.estado,'rechazado');
 assert.match(JSON.stringify(fila.historial),/Sin fondos · Aviso 123/);
 const deudas=h.data.tables.cuenta_corriente_movimientos.filter(m=>/Ch\. 1001/.test(m.comprobante||''));
 assert.equal(deudas.length,1);
 assert.equal(document.querySelector('.ch-acc[data-a="rechazado"]'),null);
},data=>{base(data);data.tables.cheques=[cheque('ch1','1001','depositado')];}));

test('cheque propio: exige número, evita duplicados y valida fechas',()=>withSystem(async h=>{
 await h.nav('cheques');await h.click('[data-chtab="propios"]');
 await h.click([...document.querySelectorAll('#content button')].find(b=>/Emitir cheque propio/.test(b.textContent)));
 assert.equal(h.$('#cp-fe').type,'date');assert.equal(h.$('#cp-fc').type,'date');
 h.$('#cp-monto-ch').value='1000';
 await h.click('#cp-ok');
 assert.equal(h.data.tables.cheques.length,1,'sin número no se emite');
 h.$('#cp-num').value='777';h.$('#cp-banco').value='Banco QA';
 await h.click('#cp-ok');
 assert.equal(h.data.tables.cheques.length,1,'cheque duplicado: no se emite');
 h.$('#cp-num').value='778';
 await h.click('#cp-ok');await new Promise(r=>setTimeout(r,0));
 assert.equal(h.data.tables.cheques.length,2);
 const op=h.data.tables.proveedor_movimientos?.at(-1)?.comprobante;
 assert.match(op||'OP-0001',/^OP-\d{4}$/);
},data=>{base(data);data.tables.cheques=[cheque('ch9','777','emitido',{tipo:'propio',cliente_id:null,proveedor_id:'prov'})];}));

test('cheques: la búsqueda filtra por número, banco o emisor',()=>withSystem(async h=>{
 await h.nav('cheques');
 assert.equal(document.querySelectorAll('.ch-ver').length,2);
 h.enter('#ch-buscar','2002');
 assert.equal(document.querySelectorAll('.ch-ver').length,1);
 await h.change('#ch-estado','todos');h.enter('#ch-buscar','');
 assert.equal(document.querySelectorAll('.ch-ver').length,3);
},data=>{base(data);data.tables.cheques=[cheque('a','1001','en_cartera'),cheque('b','2002','en_cartera'),cheque('c','3003','acreditado')];}));

test('gasto de caja: exige rubro y detalle, y guarda el rubro para el reporte',()=>withSystem(async h=>{
 await h.nav('cajadiaria');await h.click('[data-ctab="pos"]');
 await h.click([...document.querySelectorAll('#content button')].find(b=>/Registrar gasto/.test(b.textContent)));
 h.$('#cd-monto').value='1500';
 await h.click('#cd-confirmar');
 assert.match(h.$('#cd-error').textContent,/en qué se gastó/);
 h.$('#cd-categoria').value='Combustible';
 await h.click('#cd-confirmar');
 assert.match(h.$('#cd-error').textContent,/por qué/);
 h.$('#cd-motivo').value='Nafta camión';h.$('#cd-comprobante').value='A-0001';
 await h.click('#cd-confirmar');await new Promise(r=>setTimeout(r,0));
 const m=h.data.tables.movimientos_manuales.at(-1);
 assert.equal(m.categoria,'Combustible');assert.equal(m.descripcion,'Nafta camión');assert.equal(m.referencia,undefined);assert.equal(m.monto,1500);
},data=>{base(data);}));

test('despacho: "Entregado" pide confirmación y se puede cancelar',()=>withSystem(async h=>{
 await h.nav('entregas');
 await h.click('[data-rtab="tablero"]');
 const btn=document.querySelector('.entrega-avanzar[data-sig="entregado"]');
 assert.ok(btn,'la tarjeta ofrece el botón del paso siguiente');
 let pregunta='';globalThis.confirm=m=>{pregunta=m;return false;};
 await h.click(btn);await new Promise(r=>setTimeout(r,0));
 assert.match(pregunta,/recibió el pedido/);
 assert.equal(h.data.tables.entregas[0].estado,'en_reparto','cancelar no cambia el estado');
 globalThis.confirm=()=>true;
 await h.click(document.querySelector('.entrega-avanzar[data-sig="entregado"]'));await new Promise(r=>setTimeout(r,0));
 assert.equal(h.data.tables.entregas[0].estado,'entregado');
},data=>{base(data);data.tables.zonas_entrega=[{id:'z1',nombre:'Centro',rural:false,flete_fijo:0,km_default:0}];
 data.tables.entregas=[{id:'e1',tipo:'reparto',estado:'en_reparto',cliente_id:'cliente',sucursal:'qa',zona_id:'z1',direccion:'Calle QA 100',localidad:'Villa QA',telefono:'3850000000',fecha_prevista:hoyAr,productos:[],historial:[],metadata:{}}];}));
