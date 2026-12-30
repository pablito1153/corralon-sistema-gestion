import test from 'node:test';
import assert from 'node:assert/strict';
import {withSystem} from './helpers/system-harness.mjs';

// P0 · R28 + R30 + R31 (D13, D14): la interfaz propone ajustes, conciliaciones y estados de transferencia;
// el servidor (pruebas SQL) los valida y calcula. Acá se verifica lo que el cliente envía y lo que muestra.
const transfer=(id,monto,extra={})=>({id,tipo:'venta',canal:'pos',sucursal:'qa',medio_pago:'Transferencia',monto,fecha:'2026-11-23',hora:'08:04',usuario:'Cajera QA',acreditacion:'pendiente',pedido_numero:1,pedido_venta_numero:null,metadata:{},...extra});
const cierre=(id,estado,eventos=[],extra={})=>({
  id,canal:'pos',sucursal:'qa',fecha:'2026-11-23',usuario:'Cajera QA',turno:'mañana',estado,esperado:1000,contado:1000,diferencia:0,monto_inicial:0,fondo_siguiente:0,otros_medios:{},
  controlado_por:estado==='controlado'?'Dueño QA':null,fecha_control:estado==='controlado'?'2026-11-23':null,recontado:estado==='controlado'?1000:null,
  metadata:{rendidoEn:'2026-11-23T12:00:00Z',fechaCierre:'23/11/2026',horaCierre:'09:00',horaApertura:'08:00',sesionId:'s-'+id,eventos,
    detalleCierre:{version:1,totals:{medios:[],efectivo:{fondo:0,ingresos:1000,egresos:0,esperado:1000},cheques:{}},rows:[{id:'r1',sourceId:'tm1',source:'cobro',medio:'Transferencia',estado:'A acreditar',direccion:'ingreso',monto:1000,hora:'08:04',fecha:'2026-11-23',descripcion:'Venta #1'}]},...extra}});
function seed(data,{rol='dueno',estado='controlado',eventos=[],mov=transfer('tm1',1000)}={}){
  data.profiles[0].rol_id=rol;
  data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
  data.tables.clientes=[{id:'cli',nombre:'Cliente QA',limite_credito:0}];
  data.tables.ventas=[{numero:1,cliente_id:'cli',vendedor:'QA',sucursal:'qa',subtotal:1000,descuento:0,total:1000,descuento_pct:0,estado:'pagado',condicion:'contado',modalidad:'retiro',fecha:'2026-11-23',hora:'08:00',entrega:{tipo:'retiro'},metadata:{}}];
  data.tables.cajas=[{id:'["pos","qa"]',canal:'pos',sucursal:'qa',abierta:false,monto_inicial:0}];
  data.tables.movimientos_caja=[mov];
  data.tables.cierres_caja=[cierre('cz1',estado,eventos)];
}
const ev=(over)=>({id:'e1',tipo:'ajuste_rendicion',campo:'efectivo',anterior:1000,nuevo:900,diferencia:-100,motivo:'Se contó mal el sobre',usuario:'Dueño QA',fecha:'23/11/2026',hora:'12:00',...over});
const verTransferencias=async({nav,click})=>{await nav('cajadiaria');await click('[data-ctab="transferencias"]');};
const llenar=(id,value)=>{const e=document.getElementById(id);e.value=value;e.dispatchEvent(new window.Event('input',{bubbles:true}));};
const toasts=()=>document.getElementById('toast-wrap').textContent;

test('R31 · acreditar con el importe declarado crea un evento de conciliación en el cierre y no una diferencia',()=>withSystem(async h=>{
  await verTransferencias(h);await h.click('.trf-confirmar');await h.click('#trf-ok');
  assert.equal(h.commits.length,1);
  const c=h.commits[0];
  assert.equal(c.operation,'transfer.verify');
  assert.equal(c.changes.movimientos_caja.upsert[0].acreditacion,'acreditada');
  assert.equal(c.changes.movimientos_caja.upsert[0].metadata.diferencia,undefined);
  assert.deepEqual(c.changes.cierres_caja.upsert[0].metadata.eventos,[{tipo:'conciliacion',movimientoId:'tm1'}]);
  assert.equal(c.changes.cierres_caja.upsert[0].contado,1000,'la rendición original no cambia');
},d=>seed(d)));

test('R31 · un importe distinto exige motivo, queda acreditada con diferencia y NO genera deuda',()=>withSystem(async h=>{
  await verTransferencias(h);await h.click('.trf-confirmar');
  llenar('trf-recibido','450');await h.click('#trf-ok');
  assert.equal(h.commits.length,0,'sin motivo no se envía');assert.match(document.getElementById('trf-err').textContent,/motivo de la diferencia/);
  llenar('trf-dif-motivo','Comisión bancaria descontada');await h.click('#trf-ok');
  assert.equal(h.commits.length,1);
  const m=h.commits[0].changes.movimientos_caja.upsert[0];
  assert.equal(m.acreditacion,'acreditada');assert.deepEqual(m.metadata.diferencia,{recibido:450,motivo:'Comisión bancaria descontada'});
  assert.equal(m.monto,1000,'el importe declarado original se conserva');
  assert.equal(h.commits[0].changes.cuenta_corriente_movimientos,undefined,'una diferencia no genera deuda automática');
  assert.equal(h.commits[0].changes.cierres_caja.upsert[0].metadata.eventos[0].tipo,'conciliacion');
},d=>seed(d)));

test('R31 · rechazar exige motivo y conserva la lógica de deuda existente (una sola vez)',()=>withSystem(async h=>{
  await verTransferencias(h);await h.click('.trf-rechazar');{const q=document.querySelector('.trf-que[value="deuda"]');q.checked=true;await q.onchange.call(q,{target:q});await h.click('#trf-que-ok');}await h.click('#trf-ok');
  assert.equal(h.commits.length,0);assert.match(document.getElementById('trf-err').textContent,/motivo/);
  llenar('trf-motivo','El banco informó que no llegó');await h.click('#trf-ok');
  assert.equal(h.commits.length,1);
  const c=h.commits[0];
  assert.equal(c.changes.movimientos_caja.upsert[0].acreditacion,'rechazada');assert.equal(c.changes.movimientos_caja.upsert[0].metadata.motivoRechazo,'El banco informó que no llegó');
  assert.equal(c.changes.cuenta_corriente_movimientos.upsert.length,1,'la deuda por la transferencia rechazada se registra una sola vez');
  assert.equal(c.changes.cuenta_corriente_movimientos.upsert[0].monto,1000);
},d=>seed(d)));

test('R31 · una transferencia ya resuelta no ofrece acreditar ni rechazar otra vez',()=>withSystem(async h=>{
  await verTransferencias(h);
  assert.equal(document.querySelectorAll('.trf-confirmar').length,0);assert.equal(document.querySelectorAll('.trf-rechazar').length,0);
},d=>seed(d,{mov:transfer('tm1',1000,{acreditacion:'acreditada'})})));

test('R31 · el Dueño resuelve una diferencia abierta; Administración no ve el botón',async()=>{
  const dif={declarado:1000,recibido:450,diferencia:-550,motivo:'Comisión bancaria descontada',estado:'abierta',historial:[]};
  await withSystem(async h=>{
    await verTransferencias(h);await h.change('#trf-filtro','acreditada');
    assert.match(document.getElementById('content').textContent,/Acreditada con diferencia/);
    await h.click('.trf-resolver');
    llenar('trd-motivo','El cliente confirmó la comisión');document.getElementById('trd-res').value='aceptada';await h.click('#trd-ok');
    assert.equal(h.commits.length,1);assert.equal(h.commits[0].operation,'transfer.resolve');
    const d=h.commits[0].changes.movimientos_caja.upsert[0].metadata.diferencia;
    assert.equal(d.resolucion,'aceptada');assert.equal(d.motivoResolucion,'El cliente confirmó la comisión');assert.equal(d.recibido,450,'los importes registrados no cambian');
  },d=>seed(d,{mov:transfer('tm1',1000,{acreditacion:'acreditada',metadata:{diferencia:dif}})}));
  await withSystem(async h=>{
    await verTransferencias(h);await h.change('#trf-filtro','acreditada');
    assert.equal(document.querySelectorAll('.trf-resolver').length,0);
  },d=>seed(d,{rol:'administrativo',mov:transfer('tm1',1000,{acreditacion:'acreditada',metadata:{diferencia:dif}})}));
});

test('R30 · el Dueño ajusta una rendición controlada: se envía un evento, el original no cambia y queda pendiente de nuevo control',()=>withSystem(async h=>{
  await h.nav('cajadiaria');await h.click('[data-ctab="control"]');
  await h.click('.cc-ajustar');
  document.getElementById('caj-ok').click();
  await new Promise(r=>setTimeout(r,50));
  assert.equal(h.commits.length,0,'sin motivo ni cambio no se envía');
  llenar('caj-nuevo','900');llenar('caj-motivo','Se contó mal el efectivo del sobre');await h.click('#caj-ok');
  assert.equal(h.commits.length,1);
  const c=h.commits[0];assert.equal(c.operation,'cash.adjust');
  const row=c.changes.cierres_caja.upsert[0];
  assert.equal(row.contado,1000,'la rendición original se conserva');assert.equal(row.esperado,1000,'el esperado nunca cambia');
  assert.deepEqual(row.metadata.eventos,[{tipo:'ajuste_rendicion',campo:'efectivo',nuevo:900,motivo:'Se contó mal el efectivo del sobre'}]);
  assert.equal(row.estado,'pendiente_control');assert.equal(Object.keys(c.changes).length,1,'un ajuste solo toca el cierre');
},d=>seed(d)));

test('R30 · Administración no ve la acción de ajustar rendiciones',()=>withSystem(async h=>{
  await h.nav('cajadiaria');
  assert.equal(document.querySelector('[data-ctab="control"]'),null,'Administración no accede al control de cierres');
  assert.equal(document.querySelectorAll('.cc-ajustar').length,0);
},d=>seed(d,{rol:'administrativo'})));

test('R30 · la lista muestra la rendición corregida con el esperado intacto y el desglose el historial de ajustes',()=>withSystem(async h=>{
  await h.nav('cajadiaria');await h.click('[data-ctab="control"]');
  const fila=document.querySelector('#content tbody tr');
  const celdas=[...fila.cells].map(c=>c.textContent.replace(/\s+/g,' ').trim());
  assert.ok(celdas.some(t=>/\$\s?1\.000/.test(t)),'esperado $1.000');assert.ok(celdas.some(t=>/\$\s?900.*ajustado/.test(t)),'contado corregido $900 marcado como ajustado: '+celdas.join(' | '));
  assert.ok(celdas.some(t=>/\$\s?-100|-\s?\$\s?100/.test(t)),'diferencia corregida -$100: '+celdas.join(' | '));
  // El historial completo se ve al controlar el turno (modal real): original, ajuste, motivo, responsable, corregido, diferencia y estado.
  await h.click('.cc-controlar');
  const aj=document.getElementById('cierre-ajustes');assert.ok(aj,'el modal de control muestra el historial de ajustes');
  const txt=aj.textContent.replace(/\s+/g,' ');
  assert.match(txt,/Efectivo contado original.*\$\s?1\.000/);assert.match(txt,/Efectivo contado corregido.*\$\s?900/);assert.match(txt,/Diferencia corregida.*100/);
  assert.match(txt,/Se contó mal el sobre/);assert.match(txt,/Dueño QA/);assert.match(txt,/23\/11\/2026/);assert.match(txt,/Ajuste de rendición/);
},d=>seed(d,{estado:'pendiente_control',eventos:[ev()]})));

test('R28 · el cierre no muestra «sin impactar» cuando la transferencia se acreditó después: muestra que fue conciliada',()=>withSystem(async h=>{
  await h.nav('cajadiaria');await h.click('[data-ctab="control"]');
  const texto=document.getElementById('content').textContent;
  assert.match(texto,/1 acreditada después del cierre/);assert.doesNotMatch(texto,/transf\. sin impactar/);
},d=>seed(d,{mov:transfer('tm1',1000,{acreditacion:'acreditada'})})));

test('R28 · una transferencia que sigue pendiente se informa como «sin impactar»',()=>withSystem(async h=>{
  await h.nav('cajadiaria');await h.click('[data-ctab="control"]');
  assert.match(document.getElementById('content').textContent,/1 transf\. sin impactar/);
},d=>seed(d)));

test('R31 · reclamar un faltante carga exactamente esa diferencia en la cuenta corriente del cliente',()=>withSystem(async h=>{
  await verTransferencias(h);await h.change('#trf-filtro','acreditada');
  await h.click('.trf-resolver');
  llenar('trd-motivo','Se reclama el faltante al cliente');document.getElementById('trd-res').value='en_reclamo';await h.click('#trd-ok');
  assert.equal(h.commits.length,1);assert.equal(h.commits[0].operation,'transfer.resolve');
  const cc=h.commits[0].changes.cuenta_corriente_movimientos.upsert;
  assert.equal(cc.length,1);assert.equal(cc[0].cliente_id,'cli');assert.equal(cc[0].monto,550);assert.equal(cc[0].tipo,'venta');
},d=>seed(d,{mov:transfer('tm1',1000,{acreditacion:'acreditada',metadata:{diferencia:{declarado:1000,recibido:450,diferencia:-550,motivo:'Comisión bancaria descontada',estado:'abierta',historial:[]}}})})));

// 21/12/2026 · Revertir una acreditación: solo el Dueño, con motivo; vuelve a pendiente y el cierre recibe un evento de reversión.
const acreditada=(extra={})=>transfer('tm1',1000,{acreditacion:'acreditada',metadata:{verificadoPor:'Cajera QA',fechaVerificacion:'23/11/2026',horaVerificacion:'10:00',...extra}});
test('Revertir acreditación: el Dueño la devuelve a pendiente con motivo y el cierre conciliado recibe la reversión',()=>withSystem(async h=>{
  await verTransferencias(h);await h.change('#trf-filtro','acreditada');
  globalThis.__motivoConfirmacion='El banco devolvió la transferencia';
  await h.click('.trf-revertir');
  delete globalThis.__motivoConfirmacion;
  assert.equal(h.commits.length,1);
  const c=h.commits[0];
  assert.equal(c.operation,'transfer.revert');
  const m=c.changes.movimientos_caja.upsert[0];
  assert.equal(m.acreditacion,'pendiente');
  assert.equal(m.metadata.verificadoPor,undefined);
  assert.equal(m.metadata.reversiones.length,1);assert.match(m.metadata.reversiones[0].motivo,/devolvió/);
  assert.deepEqual(c.changes.cierres_caja.upsert[0].metadata.eventos.map(e=>e.tipo),['conciliacion','reversion']);
},d=>seed(d,{mov:acreditada(),eventos:[{id:'k1',tipo:'conciliacion',movimientoId:'tm1',estado:'acreditada'}]})));
test('Revertir acreditación: si el Dueño cancela no se envía nada',()=>withSystem(async h=>{
  await verTransferencias(h);await h.change('#trf-filtro','acreditada');
  const antes=globalThis.confirm;globalThis.confirm=()=>false;
  try{await h.click('.trf-revertir');}finally{globalThis.confirm=antes;}
  assert.equal(h.commits.length,0);
},d=>seed(d,{mov:acreditada()})));
test('Revertir acreditación: acreditada antes del corte (sin conciliación) no agrega evento al cierre',()=>withSystem(async h=>{
  await verTransferencias(h);await h.change('#trf-filtro','acreditada');
  globalThis.__motivoConfirmacion='Se marcó por error, todavía no llegó';
  await h.click('.trf-revertir');
  delete globalThis.__motivoConfirmacion;
  assert.equal(h.commits[0].operation,'transfer.revert');
  assert.equal(h.commits[0].changes.cierres_caja,undefined);
},d=>seed(d,{mov:acreditada()})));
test('Revertir acreditación: solo la ve el Dueño y nunca en una acreditada con diferencia',async()=>{
  await withSystem(async h=>{await verTransferencias(h);await h.change('#trf-filtro','acreditada');assert.equal(document.querySelector('.trf-revertir'),null);},d=>seed(d,{rol:'admin_general',mov:acreditada()}));
  await withSystem(async h=>{await verTransferencias(h);await h.change('#trf-filtro','acreditada');assert.equal(document.querySelector('.trf-revertir'),null);},d=>seed(d,{mov:acreditada({diferencia:{recibido:900,motivo:'Comisión bancaria'}})}));
});
test('Revertida: la fila pendiente muestra quién la revirtió y por qué',()=>withSystem(async h=>{
  await verTransferencias(h);await h.change('#trf-filtro','pendiente');
  assert.match(document.querySelector('#content tbody').textContent,/Acreditación revertida por Dueño QA · 24\/11\/2026: El banco la devolvió/);
},d=>seed(d,{mov:transfer('tm1',1000,{metadata:{reversiones:[{motivo:'El banco la devolvió',usuario:'Dueño QA',fecha:'24/11/2026'}]}})})));
