// P0 · pruebas de concurrencia real con sesiones psql independientes (testing-correcciones).
// Solo contra una base descartable y local. Lo invoca scripts/test-security-sql.mjs al final de la suite, o se puede
// correr a mano:  node scripts/p0-concurrency.mjs --port 54329 --database peuser_p0dev
//
// Cada escenario deja datos confirmados (commit) porque las sesiones concurrentes necesitan verse entre sí;
// por eso corre en último lugar y la base se elimina al terminar.
import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
const arg=name=>{const i=process.argv.indexOf('--'+name);return i>0?process.argv[i+1]:undefined;};
const port=arg('port'),database=arg('database');
if(!/^\d+$/.test(port||'')||!/^peuser_(security_[a-f0-9]{32}|p0dev)$/.test(database||''))throw new Error('Uso: --port N --database peuser_security_<hex> | peuser_p0dev (solo bases descartables locales)');
const bin=name=>(process.env.PEUSER_PG_BIN?path.join(process.env.PEUSER_PG_BIN,name):name)+(process.platform==='win32'&&process.env.PEUSER_PG_BIN?'.exe':'');
const helpers='tests/sql/p0-helpers.sql'; // relativa a la raíz del repositorio (psql corre con cwd=root; la ruta absoluta tiene espacios)

/** Ejecuta un script SQL en una sesión nueva. Devuelve {code,out,err,state} (state = SQLSTATE del primer error). */
function session(sql){
  return new Promise(resolve=>{
    const child=spawn(bin('psql'),['-X','-w','-q','-A','-t','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-h','127.0.0.1','-p',port,'-U','postgres','-d',database],{cwd:root,windowsHide:true});
    let out='',err='';
    child.stdout.on('data',d=>out+=d);child.stderr.on('data',d=>err+=d);
    child.on('close',code=>resolve({code,out:out.trim(),err:err.trim(),state:(err.match(/ERROR:\s+([0-9A-Z]{5}):/)||[])[1]}));
    child.stdin.end('\\i '+helpers+'\n\\i tests/sql/p0-asserts.sql\n\\i tests/sql/p0-helpers-cierres.sql\n'+sql+'\n');
  });
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const results=[];
let failed=0;
function check(name,condition,detail){results.push({name,ok:!!condition,detail});if(!condition){failed++;console.error('FALLA '+name+': '+detail);}else console.log('OK    '+name);}
const ok=r=>r.code===0;
const balance=async client=>Number((await session(`select pg_temp.cc_balance('${client}')`)).out.split('\n').pop());

// Datos base (confirmados): administrador general ficticio y cuatro clientes de prueba.
await session(`
insert into auth.users(id,email) values('00000000-0000-0000-0000-000000000006','admgen@qa.invalid') on conflict do nothing;
insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values('00000000-0000-0000-0000-000000000006','Admin general QA','admgen@qa.invalid','admin_general',true,true) on conflict do nothing;
select pg_temp.seed_cc('k1',200,8101,150);select pg_temp.seed_cc('k1',200,8102,150);
select pg_temp.seed_cc('k2',1000,8201,500);
select pg_temp.seed_cc('k3',100,8301,150);select pg_temp.seed_cc('k3',100,8302,150);`);

// C1 · dos ventas simultáneas a cuenta corriente del mismo cliente que juntas superan el límite.
{
  const a=session(`begin;select pg_temp.login(1);select public.commit_business_operation('sale.collect',pg_temp.cc_collect_changes('k1',8101,150),pg_temp.rev(),gen_random_uuid(),'{}');select pg_sleep(2.5);commit;`);
  await sleep(700);
  const b=session(`begin;select pg_temp.login(1);select public.commit_business_operation('sale.collect',pg_temp.cc_collect_changes('k1',8102,150),(select revision from public.business_revision where id),gen_random_uuid(),'{}');commit;`);
  const [ra,rb]=await Promise.all([a,b]);
  const final=await balance('k1');
  check('C1 una sola venta a CC se confirma y el saldo no supera el límite',final<=200&&final===150,`saldo final ${final}; A=${ra.code}/${ra.state} B=${rb.code}/${rb.state}`);
  check('C1 la segunda recibe un rechazo de negocio (42501 o PT409), nunca 40001',ok(ra)&&!ok(rb)&&((rb.state==='42501'&&/límite/.test(rb.err))||(rb.state==='PT409'&&/revision_conflict/.test(rb.err))),`B=${rb.state} ${rb.err.slice(0,160)}`);
}

// C3 · modificación del límite durante un cobro: el cobro concurrente ve el límite nuevo.
{
  const a=session(`begin;select pg_temp.login(1);select public.commit_business_operation('data.edit',jsonb_build_object('clientes',jsonb_build_object('upsert',jsonb_build_array((select to_jsonb(c)||'{"limite_credito":100}'::jsonb from public.clientes c where id='k2')),'delete','[]'::jsonb)),pg_temp.rev(),gen_random_uuid(),'{}');select pg_sleep(2.5);commit;`);
  await sleep(700);
  const b=session(`begin;select pg_temp.login(1);select public.commit_business_operation('sale.collect',pg_temp.cc_collect_changes('k2',8201,500),(select revision from public.business_revision where id),gen_random_uuid(),'{}');commit;`);
  const [ra,rb]=await Promise.all([a,b]);
  const final=await balance('k2');
  check('C3 el cobro concurrente no supera el límite recién reducido',final===0&&!ok(rb)&&ok(ra)&&((rb.state==='42501'&&/límite/.test(rb.err))||rb.state==='PT409'),`saldo ${final}; A=${ra.code} B=${rb.code}/${rb.state} ${rb.err.slice(0,120)}`);
}

// C4 · desde el 17/12/2026 nadie supera el límite de cuenta corriente: ni el Dueño ni el Administrador general, aunque
//      envíen el contexto de autorización viejo y lo hagan al mismo tiempo. Ninguna se confirma ni queda autorización.
{
  const ctx=`jsonb_build_object('ccExceso',jsonb_build_object('clienteId','k3','motivo','Autorización de prueba concurrente'))`;
  const a=session(`begin;select pg_temp.login(1);select public.commit_business_operation('sale.collect',pg_temp.cc_collect_changes('k3',8301,150),pg_temp.rev(),gen_random_uuid(),${ctx});select pg_sleep(2.5);commit;`);
  await sleep(700);
  const b=session(`begin;select pg_temp.login(6);select public.commit_business_operation('sale.collect',pg_temp.cc_collect_changes('k3',8302,150),(select revision from public.business_revision where id),gen_random_uuid(),${ctx});commit;`);
  const [ra,rb]=await Promise.all([a,b]);
  const count=Number((await session(`select count(*) from public.cc_excesos_autorizados where cliente_id='k3'`)).out);
  const final=await balance('k3');
  const rechazo=r=>!ok(r)&&((r.state==='42501'&&/límite/.test(r.err))||r.state==='PT409');
  check('C4 ninguna venta concurrente supera el límite',count===0&&final===0&&rechazo(ra)&&rechazo(rb),`autorizaciones ${count}, saldo ${final}; A=${ra.state} B=${rb.state} ${rb.err.slice(0,200)}`);
}


// Datos de cierres y transferencias para C5-C7 (confirmados).
await session(`
select pg_temp.seed_transfer('tmc1',8401,'kc1',1000);select pg_temp.seed_transfer('tmc2',8402,'kc2',500);select pg_temp.seed_transfer('tmc3',8403,'kc3',300);
select pg_temp.seed_cierre('kz1','pendiente_control',1000,1000,array['tmc1']);
select pg_temp.seed_cierre('kz2','controlado',1000,1000,array[]::text[]);
select pg_temp.seed_cierre('kz3','pendiente_control',300,300,array['tmc3']);`);
const events=async id=>JSON.parse((await session(`select pg_temp.cierre_events('${id}')`)).out.split(String.fromCharCode(10)).pop()||'[]');

// C5 · una transferencia se acredita mientras el dueño controla el cierre: no se duplica nada y el estado final es coherente.
{
  const a=session(`begin;select pg_temp.login(1);select public.commit_business_operation('cash.approve',qa.change('cierres_caja','kz1',jsonb_build_object('estado','controlado','recontado',1000)),pg_temp.rev(),gen_random_uuid(),'{}');select pg_sleep(2.5);commit;`);
  await sleep(700);
  const b=session(`begin;select pg_temp.login(6);select public.commit_business_operation('transfer.verify',qa.change('movimientos_caja','tmc1',jsonb_build_object('acreditacion','acreditada'))||pg_temp.cierre_event('kz1',jsonb_build_object('tipo','conciliacion','movimientoId','tmc1')),(select revision from public.business_revision where id),gen_random_uuid(),'{}');commit;`);
  const [ra,rb]=await Promise.all([a,b]);
  const ev=await events('kz1');
  const estado=(await session(`select estado from public.cierres_caja where id='kz1'`)).out;
  const conciliados=ev.filter(e=>e.tipo==='conciliacion').length;
  check('C5 el control se confirma y la conciliación concurrente queda una sola vez o se rechaza con PT409',ok(ra)&&estado==='controlado'&&((ok(rb)&&conciliados===1)||(!ok(rb)&&rb.state==='PT409'&&conciliados===0)),`A=${ra.state} B=${rb.state} eventos=${conciliados} estado=${estado} ${rb.err.slice(0,160)}`);
}

// C6 · dos ajustes simultáneos sobre el mismo cierre: el historial es una cadena coherente (cada «anterior» es el «nuevo» previo).
{
  const adj=(who,nuevo,motivo)=>`begin;select pg_temp.login(${who});select public.commit_business_operation('cash.adjust',pg_temp.cierre_event('kz2',jsonb_build_object('tipo','ajuste_rendicion','campo','efectivo','nuevo',${nuevo},'motivo','${motivo}')),(select revision from public.business_revision where id),gen_random_uuid(),'{}');`;
  const a=session(adj(1,900,'Primer ajuste concurrente de prueba')+`select pg_sleep(2.5);commit;`);
  await sleep(700);
  const b=session(adj(6,950,'Segundo ajuste concurrente de prueba')+`commit;`);
  const [ra,rb]=await Promise.all([a,b]);
  const ev=(await events('kz2')).filter(e=>e.tipo==='ajuste_rendicion');
  const chain=ev.every((e,i)=>Number(e.anterior)===(i===0?1000:Number(ev[i-1].nuevo)));
  const confirmed=[ra,rb].filter(ok).length;
  check('C6 los ajustes confirmados forman una cadena coherente y el rechazado es PT409',ev.length===confirmed&&chain&&(ok(rb)||rb.state==='PT409'),`eventos=${ev.length} confirmados=${confirmed} cadena=${chain} A=${ra.state} B=${rb.state} ${rb.err.slice(0,160)}`);
}

// C7 · la misma transferencia se acredita dos veces a la vez: una sola acreditación y un solo evento de conciliación.
{
  const ver=who=>`begin;select pg_temp.login(${who});select public.commit_business_operation('transfer.verify',qa.change('movimientos_caja','tmc3',jsonb_build_object('acreditacion','acreditada'))||pg_temp.cierre_event('kz3',jsonb_build_object('tipo','conciliacion','movimientoId','tmc3')),(select revision from public.business_revision where id),gen_random_uuid(),'{}');`;
  const a=session(ver(2)+`select pg_sleep(2.5);commit;`);
  await sleep(700);
  const b=session(ver(6)+`commit;`);
  const [ra,rb]=await Promise.all([a,b]);
  const ev=(await events('kz3')).filter(e=>e.tipo==='conciliacion');
  check('C7 una sola acreditación y una sola conciliación; la segunda se rechaza sin duplicar',ok(ra)&&!ok(rb)&&ev.length===1&&['PT409','22023','23505'].includes(rb.state),`A=${ra.state} B=${rb.state} eventos=${ev.length} ${rb.err.slice(0,160)}`);
}

// C8 · venta simultánea de la última unidad disponible (retiro inmediato): solo una se confirma.
{
  await session(`select pg_temp.logout();update public.ventas set estado='cancelado' where estado='esperando_cobro';update public.stock_sucursal set cantidad=1 where producto_codigo='QA' and sucursal='qa';select pg_temp.seed_cc('k8',1000000,8801,100);select pg_temp.seed_cc('k8b',1000000,8802,100);`);
  const a=session(`begin;select pg_temp.login(1);select public.commit_business_operation('sale.collect',pg_temp.cc_collect_changes('k8',8801,100),pg_temp.rev(),gen_random_uuid(),'{}');select pg_sleep(2.5);commit;`);
  await sleep(700);
  const b=session(`begin;select pg_temp.login(1);select public.commit_business_operation('sale.collect',pg_temp.cc_collect_changes('k8b',8802,100),(select revision from public.business_revision where id),gen_random_uuid(),'{}');commit;`);
  const [ra,rb]=await Promise.all([a,b]);
  const vendidas=Number((await session(`select coalesce(sum(cantidad),0) from public.movimientos_stock where id in('ms_qa_8801','ms_qa_8802')`)).out.split(String.fromCharCode(10)).pop());
  check('C8 la última unidad se vende una sola vez; la otra venta se rechaza por stock o conflicto',ok(ra)&&!ok(rb)&&vendidas===1&&((rb.state==='42501'&&/stock/i.test(rb.err))||rb.state==='PT409'),`vendidas=${vendidas} A=${ra.state} B=${rb.state} ${rb.err.slice(0,160)}`);
}

// C9 · el mismo faltante se reclama dos veces a la vez (distinto request_id): un solo reclamo y un solo cargo.
{
  await session(`select pg_temp.seed_transfer('tmc4',8404,'kc4',500);begin;select pg_temp.login(2);select public.commit_business_operation('transfer.verify',qa.change('movimientos_caja','tmc4',jsonb_build_object('acreditacion','acreditada','metadata',jsonb_build_object('diferencia',jsonb_build_object('recibido',450,'motivo','Comisión bancaria descontada')))),(select revision from public.business_revision where id),gen_random_uuid(),'{}');commit;`);
  const rec=n=>`begin;select pg_temp.login(1);select public.commit_business_operation('transfer.resolve',qa.change('movimientos_caja','tmc4',jsonb_build_object('metadata',(select metadata||jsonb_build_object('diferencia',metadata->'diferencia'||jsonb_build_object('resolucion','en_reclamo','motivoResolucion','Se reclama el faltante al cliente')) from public.movimientos_caja where id='tmc4')))||jsonb_build_object('cuenta_corriente_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','["kc4",${n}]','cliente_id','kc4','tipo','venta','monto',50,'fecha',current_date,'comprobante','#8404','observacion','Reclamo de diferencia de transferencia','usuario','QA')),'delete','[]'::jsonb)),(select revision from public.business_revision where id),gen_random_uuid(),'{}');`;
  const a=session(rec(900)+`select pg_sleep(2.5);commit;`);
  await sleep(700);
  const b=session(rec(901)+`commit;`);
  const [ra,rb]=await Promise.all([a,b]);
  const cargos=Number((await session(`select count(*) from public.cuenta_corriente_movimientos where cliente_id='kc4' and observacion like 'Reclamo%'`)).out.split(String.fromCharCode(10)).pop());
  check('C9 un solo reclamo y un solo cargo; el segundo se rechaza sin duplicar',ok(ra)&&!ok(rb)&&cargos===1&&['PT409','22023'].includes(rb.state),`A=${ra.state} B=${rb.state} cargos=${cargos} ${rb.err.slice(0,160)}`);
}

console.log(JSON.stringify({scenarios:results.length,failed},null,0));
process.exit(failed?1:0);
