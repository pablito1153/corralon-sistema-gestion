import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// Auditoría 22/11 (B1, B2, B4): adelantos y pagos a proveedor sin tope ni confirmación, y formularios que
// se cerraban perdiendo lo cargado cuando el servidor rechazaba la operación con un mensaje técnico.
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const hoy=iso(new Date());
const tick=()=>new Promise(r=>setTimeout(r,0));

function base(data){
 const t=data.tables;
 t.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 t.empleados=[{id:'emp',nombre:'Empleado QA',puesto:'Operario',sucursal:'qa',activo:true}];
 t.proveedores=[{id:'prov',nombre:'Proveedor QA',rubros:[],modalidades:['Transferencia','Efectivo'],plazo_dias:30}];
 t.movimientos_proveedor=[{id:'pm1',proveedor_id:'prov',tipo:'factura',fecha:hoy,neto:5000,iva:1050,total:6050,vencimiento:hoy,sucursal:'qa',detalle:'Factura QA'}];
 t.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:true,monto_inicial:10000,usuario:'Cajera QA',turno:'mañana',fecha_apertura:hoy,hora_apertura:'08:00',metadata:{sesionId:'ses-qa'}}];
}
async function abrirAdelanto(h){
 await h.nav('personal');await h.click('[data-ptab="adelantos"]');
 await h.click([...document.querySelectorAll('#content button')].find(b=>/Registrar adelanto/.test(b.textContent)));
 h.$('#ad-emp').value='emp';
}
const adelantos=h=>h.data.tables.adelantos_sueldo.length;

test('B1 adelanto: importes inválidos no se registran y el formulario sigue abierto con un mensaje claro',()=>withSystem(async h=>{
 await abrirAdelanto(h);
 for(const [valor,patron] of [['-500',/mayor a 0/],['',/obligatorio/],['60000000',/superar/]]){
  h.$('#ad-monto').value=valor;await h.click('#ad-ok');await tick();
  assert.equal(adelantos(h),0,'no se guarda '+valor);
  assert.ok(document.getElementById('ad-ok'),'el formulario sigue abierto');
  assert.match(document.getElementById('form-error').textContent,patron);
  assert.equal(h.$('#ad-monto').getAttribute('aria-invalid'),'true');
 }
 assert.equal(h.commits.length,0);
},base));

test('B1 adelanto: si supera el efectivo de la caja pide confirmación y si se rechaza no registra nada',()=>withSystem(async h=>{
 await abrirAdelanto(h);
 const preguntas=[];globalThis.confirm=m=>{preguntas.push(m);return false;};
 h.$('#ad-monto').value='25000';await h.click('#ad-ok');await tick();
 assert.equal(preguntas.length,1);assert.match(preguntas[0],/supera el efectivo/i);
 assert.equal(adelantos(h),0);assert.equal(h.commits.length,0);assert.ok(document.getElementById('ad-ok'),'el formulario sigue abierto');
 globalThis.confirm=m=>{preguntas.push(m);return true;};
 await h.click('#ad-ok');await tick();
 assert.equal(adelantos(h),1,'confirmado: se registra');
 globalThis.confirm=()=>true;
},base));

test('B1 adelanto: dentro del efectivo disponible se registra sin preguntar',()=>withSystem(async h=>{
 await abrirAdelanto(h);
 let preguntas=0;globalThis.confirm=()=>{preguntas++;return true;};
 h.$('#ad-monto').value='5000';await h.click('#ad-ok');await tick();
 assert.equal(preguntas,0);assert.equal(adelantos(h),1);assert.equal(h.data.tables.adelantos_sueldo[0].monto,5000);
 globalThis.confirm=()=>true;
},base));

async function abrirPago(h){
 await h.nav('proveedores');
 await h.click([...document.querySelectorAll('#content button')].find(b=>/Estado de cuenta/.test(b.textContent)));
 await h.click([...document.querySelectorAll('#content button')].find(b=>/Registrar pago/.test(b.textContent)));
}
const pagos=h=>h.data.tables.movimientos_proveedor.filter(m=>m.tipo==='pago').length;

test('B2 pago a proveedor: importes inválidos no se registran y se explica el motivo',()=>withSystem(async h=>{
 await abrirPago(h);
 for(const [valor,patron] of [['-100',/mayor a 0/],['0',/mayor a 0/],['60000000',/superar/]]){
  h.$('#pp-monto').value=valor;await h.click('#pp-ok');await tick();
  assert.equal(pagos(h),0,'no se guarda '+valor);
  assert.match(document.getElementById('form-error').textContent,patron);
 }
 assert.equal(h.commits.length,0);
},base));

test('B2 pago a proveedor: pagar más que la deuda exige confirmación y queda registrado como saldo a favor solo si se confirma',()=>withSystem(async h=>{
 await abrirPago(h);
 const preguntas=[];globalThis.confirm=m=>{preguntas.push(m);return false;};
 h.$('#pp-monto').value='99999';await h.click('#pp-ok');await tick();
 assert.equal(preguntas.length,1);assert.match(preguntas[0],/supera la deuda/i);
 assert.equal(pagos(h),0);assert.equal(h.commits.length,0);
 h.$('#pp-monto').value='6050';await h.click('#pp-ok');await tick();
 assert.equal(preguntas.length,1,'el pago exacto no pregunta');
 assert.equal(pagos(h),1);assert.equal(h.data.tables.movimientos_proveedor.find(m=>m.tipo==='pago').total,6050);
 globalThis.confirm=()=>true;
},base));

test('B4 si el servidor rechaza el guardado el formulario NO se cierra, conserva lo cargado y el mensaje no es técnico',()=>withSystem(async h=>{
 await abrirAdelanto(h);
 h.$('#ad-monto').value='5000';h.$('#ad-obs').value='Adelanto de quincena';
 h.rejectNextCommit('new row for relation "adelantos_sueldo" violates check constraint "adelantos_sueldo_monto_check"');
 await h.click('#ad-ok');await tick();await tick();
 assert.equal(h.rejected.length,1);
 assert.ok(document.getElementById('ad-ok'),'el formulario sigue abierto');
 assert.equal(h.$('#ad-obs').value,'Adelanto de quincena','conserva lo cargado');
 const visible=document.getElementById('form-error').textContent+' '+(document.getElementById('toast-wrap').textContent||'');
 assert.doesNotMatch(visible,/relation|constraint|adelantos_sueldo_monto_check/);
 assert.match(document.getElementById('form-error').textContent,/importe/i);
 // la persona corrige y vuelve a intentar sin reingresar todo
 await h.click('#ad-ok');await tick();await tick();
 assert.equal(adelantos(h),1,'el segundo intento se guarda');
},base));

// Contrato con el servidor: un pago que deja al proveedor con saldo a favor solo se acepta si la persona lo confirmó.
const ultimoContexto=h=>h.commits.at(-1)?.operation_context??{};

test('B2 servidor: el sobrepago confirmado viaja declarado y el pago exacto no lo declara',()=>withSystem(async h=>{
 await abrirPago(h);
 globalThis.confirm=()=>true;
 h.$('#pp-monto').value='99999';await h.click('#pp-ok');await tick();await tick();
 assert.equal(h.commits.at(-1).operation,'provider.pay');
 assert.equal(ultimoContexto(h).sobrepagoConfirmado,true);
},base));

test('B2 servidor: el pago exacto no declara sobrepago',()=>withSystem(async h=>{
 await abrirPago(h);
 h.$('#pp-monto').value='6050';await h.click('#pp-ok');await tick();await tick();
 assert.equal(pagos(h),1);
 assert.notEqual(ultimoContexto(h).sobrepagoConfirmado,true);
},base));

test('B2 cheque propio a proveedor: pasar la deuda exige confirmar, sin confirmar no se emite y confirmado lo declara al servidor',()=>withSystem(async h=>{
 await h.nav('cheques');await h.click('[data-chtab="propios"]');
 await h.click([...document.querySelectorAll('#content button')].find(b=>/Emitir cheque propio/.test(b.textContent)));
 h.$('#cp-prov').value='prov';h.$('#cp-num').value='9001';h.$('#cp-banco').value='Banco QA';
 h.$('#cp-monto-ch').value='60000000';await h.click('#cp-ok');await tick();
 assert.equal(h.data.tables.cheques.length,0,'tope: no se emite');
 assert.match(document.getElementById('form-error').textContent,/superar/);
 const preguntas=[];globalThis.confirm=m=>{preguntas.push(m);return false;};
 h.$('#cp-monto-ch').value='20000';await h.click('#cp-ok');await tick();
 assert.equal(preguntas.length,1);assert.match(preguntas[0],/supera la deuda/i);
 assert.equal(h.data.tables.cheques.length,0);assert.equal(h.commits.length,0);
 globalThis.confirm=()=>true;
 await h.click('#cp-ok');await tick();await tick();
 assert.equal(h.data.tables.cheques.length,1);assert.equal(ultimoContexto(h).sobrepagoConfirmado,true);
},base));
