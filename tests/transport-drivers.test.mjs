import fs from 'node:fs';
const projectionFixture=JSON.parse(fs.readFileSync(new URL('./fixtures/driver-projection.json',import.meta.url),'utf8'));
import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
import {withSystem} from './helpers/system-harness.mjs';
const load=createTsLoader();
const {transportTrips,transportDriverAmount,transportHours,driverPeriod,filterDriverPending,driverSettlementDetail,buildTransportReport}=load(root+'/packages/shared/src/transport-drivers.ts');
const {inflateBusiness,flattenBusiness}=load(root+'/packages/shared/src/domain-data.ts');
const sample=()=>({configuracion:{transporte:{pctChofer:10}},flota:[{id:'v1',nombre:'Camión uno',dominio:'AA001'},{id:'v2',nombre:'Camión dos',dominio:'AA002'}],transporte:{
 viajesCorralon:[{id:'a',fecha:'15/10/2026',choferId:'c1',vehiculoId:'v1',motivo:'Arena',pagoChofer:10000,km:100,litros:20,inicio:'20:00',llegada:'02:00',egresos:[{id:'e1',fecha:'16/10/2026',descripcion:'Peaje',abona:'chofer',cantidad:1,pu:500}]},{id:'b',fecha:'16/10/2026',choferId:'c1',vehiculoId:'v2',motivo:'Piedra',pagoChofer:20000,km:200,litros:40,egresos:[]},{id:'other',fecha:'15/10/2026',choferId:'c2',vehiculoId:'v1',motivo:'Otro',pagoChofer:5000,km:50,litros:10,egresos:[]}],
 fletes:[{id:'a',fecha:'15/10/2026',choferId:'c1',vehiculoId:'v1',detalle:'Cereal',netoTn:10,tarifa:10000,pctChofer:10,tramos:[{km:150,inicio:'20:00',llegada:'02:00'}],egresos:[]}],
 interno:[{id:'i',fecha:'15/10/2026',choferId:'c1',vehiculoId:'v2',detalle:'Planta',modo:'hora',tarifa:1000,pctChofer:10,marcas:[{ingreso:'20:00',salida:'02:00'}]}],
 pagosChofer:[],adelantos:[{id:'ad1',empleadoId:'c1',fecha:'14/10/2026',monto:1000},{id:'adFuture',empleadoId:'c1',fecha:'20/10/2026',monto:99999}]
}});
function pending(s){const trips=transportTrips(s).filter(t=>t.choferId==='c1');return {items:trips.filter(t=>!t.pagadoChofer),reint:trips.flatMap(t=>t.egresos.map(e=>({...e,viajeKey:t.key,monto:e.cantidad*e.pu}))),ads:s.transporte.adelantos};}
test('semana lunes a domingo cruza mes y año; fecha inválida no genera período',()=>{
 assert.deepEqual(driverPeriod('semanal','01/01/2027'),{desde:'2026-12-28',hasta:'2027-01-03'});
 assert.deepEqual(driverPeriod('diario','15/10/2026'),{desde:'2026-10-15',hasta:'2026-10-15'});
 assert.deepEqual(driverPeriod('semanal','31/02/2026'),{desde:'',hasta:''});
});
test('día filtra viajes y reintegros por fecha, semana reúne ambos días, adelantos futuros quedan fuera',()=>{
 const p=pending(sample()),day=filterDriverPending(p,'diario','2026-10-15',''),week=filterDriverPending(p,'semanal','2026-10-15','');
 assert.equal(day.items.length,3);assert.equal(day.reint.length,0);assert.equal(day.ads.length,1);
 assert.equal(week.items.length,4);assert.equal(week.reint.length,1);assert.equal(week.ads.length,1);
});
test('por viaje distingue IDs repetidos entre tablas e incluye el reintegro de ese viaje',()=>{
 const p=pending(sample()),r=filterDriverPending(p,'viaje','2026-10-15','viaje:a');
 assert.deepEqual(r.items.map(i=>i.tipo),['viaje']);assert.equal(r.reint[0].id,'e1');
 assert.equal(filterDriverPending(p,'viaje','2026-10-15','flete:a').reint.length,0);
});
test('remuneración con porcentaje guardado y jornadas nocturnas no cambia con la configuración',()=>{
 const s=sample();s.configuracion.transporte.pctChofer=90;
 assert.equal(transportHours('20:00','02:00'),6);
 assert.equal(transportDriverAmount(s,'interno',s.transporte.interno[0]),600);
 assert.equal(transportDriverAmount(s,'flete',s.transporte.fletes[0]),10000);
});
test('detalle de pago conserva bases, vehículos, reintegros y descuentos y se mantiene tras cambiar tarifas',()=>{
 const s=sample(),detail=driverSettlementDetail(s,'c1',[{tipo:'flete',id:'a'},{tipo:'viaje',id:'a'},{tipo:'reint',id:'e1'},{tipo:'adelanto',id:'ad1'}],{modo:'semanal',...driverPeriod('semanal','2026-10-15')});
 assert.equal(detail.total,19500);assert.equal(detail.items[0].base,100000);assert.equal(detail.items[0].vehiculoNombre,'Camión uno · AA001');
 s.transporte.pagosChofer.push({id:'pay',empleadoId:'c1',fecha:'17/10/2026',neto:19500,detalle:detail});s.transporte.fletes[0].pagadoChofer='pay';s.transporte.fletes[0].tarifa=999999;
 assert.equal(transportTrips(s).find(t=>t.key==='flete:a').monto,10000);
 assert.throws(()=>driverSettlementDetail(s,'c2',[{tipo:'flete',id:'a'}],{}),/inválido/);
});
test('reportes de chofer y camión tienen alcances independientes y no duplican el pago entre camiones',()=>{
 const s=sample();s.transporte.pagosChofer=[{id:'pay',empleadoId:'c1',fecha:'17/10/2026',neto:50000}];
 const d=buildTransportReport(s,'chofer','c1','2026-10-15','2026-10-16'),v=buildTransportReport(s,'camion','v1','2026-10-15','2026-10-16');
 assert.equal(d.rows.length,4);assert.equal(d.netoPagado,0);
 assert.equal(buildTransportReport(s,'chofer','c1','','').netoPagado,50000);
 assert.equal(v.rows.length,3);assert.equal(v.totals.devengado,25000);assert.equal(v.netoPagado,0);assert.equal(v.adelantado,0);
 assert.equal(buildTransportReport(s,'camion','v2','','').totals.devengado,20600);
});
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function setup(data){
 data.tables.sucursales=[{id:'qa',nombre:'Sucursal QA',activa:true}];
 data.tables.empleados=[{id:'c1',nombre:'Chofer uno',puesto:'Chofer',sucursal:'qa',activo:true},{id:'c2',nombre:'Chofer dos',puesto:'Chofer',sucursal:'qa',activo:true}];
 data.tables.vehiculos=[{id:'v1',nombre:'Camión uno',dominio:'AA001'},{id:'v2',nombre:'Camión dos',dominio:'AA002'}];
 data.tables.viajes_proveedor=[{id:'trip1',fecha:today,chofer_id:'c1',vehiculo_id:'v1',motivo:'Arena uno',pago_chofer:10000,km:100,litros:20,egresos:[{id:'reint1',fecha:today,descripcion:'Peaje',abona:'chofer',cantidad:1,pu:500}]},{id:'trip2',fecha:today,chofer_id:'c1',vehiculo_id:'v2',motivo:'Piedra dos',pago_chofer:20000,egresos:[]},{id:'tripOther',fecha:today,chofer_id:'c2',vehiculo_id:'v1',motivo:'Viaje ajeno',pago_chofer:30000,egresos:[]}];
 data.tables.roles.push({id:'chofer',nombre:'Chofer',sistema:true,modulos:['transporte'],acciones:[]});
}
test('flujo por viaje liquida solo el viaje y su reintegro, persiste detalle y muestra impresión',()=>withSystem(async({click,change,$,data,reload})=>{
 await click('[data-nav="transporte"]');await click('[data-trtab="sueldos"]');await change('#trs-modo','viaje');await change('#trs-viaje','viaje:trip1');
 assert.equal(document.querySelectorAll('.trs-item').length,2);
 await click('#trs-pagar');await click('#sp-confirmar');
 const p=data.tables.pagos_chofer[0];assert.equal(p.neto,10500);assert.equal(p.detalle.items.length,2);assert.equal(p.detalle.modo,'viaje');assert.equal(data.tables.viajes_proveedor.find(t=>t.id==='trip2').pagado_chofer??null,null);
 await reload();await click('[data-nav="transporte"]');await click('[data-trtab="sueldos"]');await click('.tr-pago-print');
 assert.match($('#content').textContent,/Arena uno/);assert.match($('#content').textContent,/10\.500/);assert.ok(document.getElementById('tr-imprimir'));
 await click('#tr-volver');assert.ok(document.getElementById('trs-modo'));
},setup));
test('reportes de gestión preservan filtros independientes al cambiar entre chofer y camión',()=>withSystem(async({nav,click,change,$})=>{
 await nav('transporte');await click('[data-trtab="reporte-chofer"]');await change('#trr-id','c1');assert.match($('#content').textContent,/Arena uno/);assert.doesNotMatch($('#content').textContent,/Viaje ajeno/);
 await click('[data-trtab="reporte-camion"]');await change('#trr-id','v1');assert.match($('#content').textContent,/Viaje ajeno/);assert.doesNotMatch($('#content').textContent,/Piedra dos/);
 await click('[data-trtab="reporte-chofer"]');assert.equal($('#trr-id').value,'c1');assert.ok(document.getElementById('trr-csv'));
},setup));
test('usuario chofer entra en transporte, consulta solo lo suyo y no tiene botones de administración',()=>withSystem(async({$,data})=>{
 assert.match($('#content').textContent,/Mis viajes y liquidaciones/);assert.match($('#content').textContent,/Arena uno/);assert.doesNotMatch($('#content').textContent,/Viaje ajeno/);
 assert.equal(document.querySelectorAll('[data-nav]:not(.hidden-role)').length,1);assert.equal(document.querySelector('[data-trtab="caja"]'),null);assert.equal(document.getElementById('trs-pagar'),null);
 assert.equal(inflateBusiness(data).data.usuarios[0].choferId,'c1');
},data=>{setup(data);Object.assign(data.profiles[0],{rol_id:'chofer',chofer_id:'c1',todas_sucursales:false,sucursales:['qa']});}));
test('formulario de usuario chofer exige vínculo y asigna sucursal de ese empleado',()=>withSystem(async({nav,click,change,$})=>{
 await nav('usuarios');await click('#usr-nuevo');await change('#uf-rol','chofer');await change('#uf-chofer','c1');
 assert.equal($('#uf-todas').checked,false);assert.equal($('#uf-todas').disabled,true);assert.equal($('.uf-suc[value="qa"]').checked,true);
 assert.equal($('#uf-chofer-wrap').style.display,'');
},setup));

test('arranque con proyección real de Supabase restringida conserva importes propios y no guarda cambios',()=>withSystem(async({$,commits})=>{
 assert.match($('#content').textContent,/Mis viajes y liquidaciones/);
 assert.match($('#content').textContent,/Mi viaje QA/);
 assert.match($('#content').textContent,/10\.000/);
 assert.doesNotMatch($('#content').textContent,/Viaje ajeno secreto|Cuenta bancaria privada|Costo secreto/);
 assert.equal(commits.length,0);
},data=>{const fixture=projectionFixture;for(const key of Object.keys(data))delete data[key];Object.assign(data,structuredClone(fixture));}));
test('gastos asignados se filtran por camión o chofer sin copiar egresos generales en cada vehículo',()=>{
 const s=sample();s.transporte.movimientos=[{fecha:'15/10/2026',tipo:'egreso',monto:1000,vehiculoId:'v1',choferId:'c1'},{fecha:'15/10/2026',tipo:'egreso',monto:2000,vehiculoId:'v2'},{fecha:'15/10/2026',tipo:'egreso',monto:3000}];
 assert.equal(buildTransportReport(s,'camion','v1','','').gastosAsignados,1000);
 assert.equal(buildTransportReport(s,'camion','v2','','').gastosAsignados,2000);
 assert.equal(buildTransportReport(s,'chofer','c1','','').gastosAsignados,1000);
 assert.equal(buildTransportReport(s,'camion','','','').gastosAsignados,6000);
});
test('reintegration con IDs repetidos conserva vínculo exacto al viaje',()=>{
 const s=sample();s.transporte.viajesCorralon[1].egresos=[{...s.transporte.viajesCorralon[0].egresos[0],pu:700}];
 const d=driverSettlementDetail(s,'c1',[{tipo:'reint',id:'e1',viajeKey:'viaje:b'}],{});
 assert.equal(d.total,700);assert.equal(d.items[0].vehiculoId,'v2');assert.equal(d.items[0].viajeKey,'viaje:b');
});
test('egreso asignado a un camión aparece solo en su reporte y conserva la vinculación al recargar',()=>withSystem(async({nav,click,$,enter,change,data,reload})=>{
 await nav('transporte');await click('[data-trtab="caja"]');await click([...document.querySelectorAll('#content button')].find(b=>b.textContent.includes('+ Egreso')));
 $('#tm-c').value='Reparación de cubierta';enter('#tm-m','5.000');$('#tm-vehiculo').value='v1';$('#tm-chofer').value='c1';await click('#tm-ok');
 assert.equal(data.tables.movimientos_transporte[0].metadata.vehiculoId,'v1');
 await reload();await nav('transporte');await click('[data-trtab="reporte-camion"]');await change('#trr-id','v1');assert.match($('#content').textContent,/Reparación de cubierta/);
 await change('#trr-id','v2');assert.doesNotMatch($('#content').textContent,/Reparación de cubierta/);
},setup));
