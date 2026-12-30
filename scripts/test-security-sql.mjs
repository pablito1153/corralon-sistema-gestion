
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import net from 'node:net';
import os from 'node:os';
import {runProcess} from './lib/process.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),cache=path.join(root,'.cache');
const binary=name=>process.env.PEUSER_PG_BIN?path.join(process.env.PEUSER_PG_BIN,name+(process.platform==='win32'?'.exe':'')):name;
const now=()=>new Date().toISOString(),log=text=>console.log('['+now()+'] '+text);
const controller=new AbortController();let interrupted=false;
const interrupt=()=>{if(!interrupted){interrupted=true;log('Interrupción recibida; cancelando comando y limpiando recursos propios.');controller.abort();}};
process.on('SIGINT',interrupt);process.on('SIGTERM',interrupt);
const args=process.argv.slice(2);
if(args.length&&!(args.length===2&&args[0]==='--cluster-dir'))throw new Error('Uso: node scripts/test-security-sql.mjs [--cluster-dir RUTA_TEMPORAL_LOCAL]');
let folder,dbdir,port,serverMayRun=false,ownsServer=false,databaseCreated=false,journal,journalWrites=Promise.resolve(),journalError,primaryError,stageName='preflight',results=[];
const database='peuser_security_'+randomUUID().replaceAll('-','');
const cleanEnv=Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^PG/i.test(key)));
function journalLine(entry){const line=JSON.stringify({at:now(),stage:stageName,...entry})+'\n';if(journal)journalWrites=journalWrites.then(()=>journal.write(line)).catch(error=>{journalError??=error;});}
async function run(name,argv,{timeoutMs=30000,daemon=false,cleanup=false,quiet=false}={}){
 try{
  return await runProcess(binary(name),argv,{cwd:root,env:{...cleanEnv,PGCONNECT_TIMEOUT:'5',PGAPPNAME:'peuser-security-sql',PGCLIENTENCODING:'UTF8',PGOPTIONS:'-c statement_timeout=15000 -c lock_timeout=5000 -c idle_in_transaction_session_timeout=15000'},timeoutMs,signal:cleanup?undefined:controller.signal,stdioFile:daemon?path.join(folder,'pg-ctl.log'):undefined,
   log:event=>{journalLine(event);if(event.event!=='close')log(name+' '+event.event+(event.pid?' pid='+event.pid:'')+(event.code!==undefined?' code='+event.code:'')+(event.message?' '+event.message:''));},
   onOutput:(chunk,stream)=>{journalLine({stream,output:chunk});if(!quiet)process.stdout.write(chunk);}});
 }catch(error){
  if(daemon)error.message+='\n'+(await fs.readFile(path.join(folder,'pg-ctl.log'),'utf8').catch(()=>'' )).slice(-4000);
  throw error;
 }
}
async function stage(name,work){
 stageName=name;const started=Date.now();log('INICIO '+name);
 try{const value=await work();results.push({name,status:'passed',elapsedMs:Date.now()-started});log('OK '+name+' ('+(Date.now()-started)+' ms)');return value;}
 catch(error){results.push({name,status:'failed',elapsedMs:Date.now()-started,error:error.message});log('ERROR '+name+': '+error.message);throw error;}
}
const connection=db=>['-X','-w','-q','-P','pager=off','-v','ON_ERROR_STOP=1','-v','VERBOSITY=verbose','-h','127.0.0.1','-p',String(port),'-U','postgres','-d',db];
const admin=(sql,cleanup=false)=>run('psql',[...connection('postgres'),'-A','-t','-c',sql],{cleanup,quiet:true});
async function verifyExistingCluster(input){
 dbdir=await fs.realpath(input);
 const parent=path.dirname(dbdir),realCache=await fs.realpath(cache);
 if(path.dirname(parent).toLowerCase()!==realCache.toLowerCase()||!/^security-pg-test-[A-Za-z0-9]+$/.test(path.basename(parent))||path.basename(dbdir)!=='data')throw new Error('Solo se admite un data directory temporal de este workspace.');
 const pid=(await fs.readFile(path.join(dbdir,'postmaster.pid'),'utf8')).trim().split(/\r?\n/);
 if(path.resolve(pid[1]).toLowerCase()!==path.resolve(dbdir).toLowerCase()||pid[5]!=='127.0.0.1'||!Number.isInteger(Number(pid[3]))||Number(pid[3])<1024||Number(pid[3])>65535)throw new Error('postmaster.pid no corresponde a un cluster local temporal válido.');
 port=Number(pid[3]);
 const proof=await admin("select json_build_object('directory',current_setting('data_directory'),'listen',current_setting('listen_addresses'),'database',current_database())::text;");
 const value=JSON.parse(proof.output.trim());
 if(path.resolve(value.directory).toLowerCase()!==path.resolve(dbdir).toLowerCase()||value.listen!=='127.0.0.1'||value.database!=='postgres')throw new Error('La identidad del servidor no coincide con el cluster temporal.');
 log('Cluster temporal verificado: '+dbdir+' puerto='+port+'. Se creará y eliminará únicamente '+database);
}
async function main(){
 try{
  for(const n of ['initdb','pg_ctl','psql'])await stage('Versión '+n,()=>run(n,['--version'],{timeoutMs:10000}));
  await fs.mkdir(cache,{recursive:true});
  folder=await fs.mkdtemp(path.join(cache,'security-pg-test-'));journal=await fs.open(path.join(folder,'runner.jsonl'),'a');log('Artefactos: '+folder);
  if(args.length)await stage('Verificar cluster temporal existente',()=>verifyExistingCluster(args[1]));
  else{
   dbdir=path.join(folder,'data');ownsServer=true;
   const listener=net.createServer();
   port=await new Promise((resolve,reject)=>{listener.once('error',reject);listener.listen(0,'127.0.0.1',()=>resolve(listener.address().port));});
   await new Promise((resolve,reject)=>listener.close(error=>error?reject(error):resolve()));
   await stage('Crear cluster temporal',()=>run('initdb',['-D',dbdir,'-U','postgres','-A','trust','--no-locale','-E','UTF8'],{timeoutMs:60000}));
   serverMayRun=true;
   await stage('Arrancar 127.0.0.1:'+port,()=>run('pg_ctl',['start','-D',dbdir,'-l',path.join(folder,'postgres.log'),'-o','-h 127.0.0.1 -p '+port,'-w','-t','20'],{timeoutMs:30000,daemon:true}));
  }
  await stage('Crear base descartable '+database,async()=>{databaseCreated=true;await admin('CREATE DATABASE '+database);});
  const psql=file=>run('psql',[...connection(database),'-f',file],{timeoutMs:60000});
  await stage('Bootstrap de Auth ficticio',()=>psql(path.join(root,'tests/sql/bootstrap.sql')));
  const migrations=(await fs.readdir(path.join(root,'supabase/migrations'))).filter(n=>n.endsWith('.sql')).sort();
  for(const name of migrations.filter(n=>n<'20261016000000'))await stage('Base '+name,()=>psql(path.join(root,'supabase/migrations',name)));
  await stage('Fixtures ficticios',()=>psql(path.join(root,'tests/sql/fixtures.sql')));
  await stage('Reproducir vulnerabilidades originales / rollback',()=>psql(path.join(root,'tests/sql/before.sql')));
  for(const name of migrations.filter(n=>n>='20261016000000'))await stage('Seguridad '+name,()=>psql(path.join(root,'supabase/migrations',name)));
  await stage('Rechazos y operaciones legítimas / rollback',()=>psql(path.join(root,'tests/sql/after.sql')));
  await stage('P0 importes y sobrepagos / rollback',()=>psql(path.join(root,'supabase/tests/p0-importes-sobrepagos.sql')));
 await stage('P0 anulaciones auditadas / rollback',()=>psql(path.join(root,'supabase/tests/p0-anulaciones.sql')));
 await stage('P1 sincronización incremental / rollback',()=>psql(path.join(root,'supabase/tests/p1-sync-incremental.sql')));
 await stage('P1 Fase 2 equivalencia de la carga por conjuntos / rollback',()=>psql(path.join(root,'supabase/tests/p1-fase2-equivalencia.sql')));
 // P0 testing-correcciones: las rutas son relativas a la raíz porque algunos \i usan tests/sql/* (sin espacios).
 await stage('P0 R24 límite de cuenta corriente y excesos / rollback',()=>psql('supabase/tests/p0-cc-limite.sql'));
 await stage('P0 R32 pagos de cuenta corriente por sucursal / rollback',()=>psql('supabase/tests/p0-cc-sucursal.sql'));
 await stage('P0 R28/R30/R31 cierres, conciliación y transferencias / rollback',()=>psql('supabase/tests/p0-cierres-transferencias.sql'));
 await stage('P0 R2 venta sin stock por modalidad / rollback',()=>psql('supabase/tests/p0-venta-sin-stock.sql'));
 await stage('P0 idempotencia de las operaciones nuevas / rollback',()=>psql('supabase/tests/p0-idempotencia.sql'));
 await stage('P4 R33 numeración de cuenta corriente / rollback',()=>psql('supabase/tests/p4-cc-numero.sql'));
  await stage('P3 R5 archivado de usuarios / rollback',()=>psql('supabase/tests/p3-archivar-usuarios.sql'));
  await stage('P3 R6 vínculo usuario-empleado / rollback',()=>psql('supabase/tests/p3-empleado-usuario.sql'));
  await stage('P1 R19 archivado de zonas / rollback',()=>psql('supabase/tests/p1-zonas-archivado.sql'));
 await stage('P2 precios, ofertas, combos y venta bajo costo / rollback',()=>psql('supabase/tests/p2-precios-ofertas-combos.sql'));
 await stage('Presupuestos a mejorar por el Dueño / rollback',()=>psql('supabase/tests/presupuestos-mejora.sql'));
 await stage('Asistencia por hora y red del corralón / rollback',()=>psql('supabase/tests/asistencia-por-hora.sql'));
 await stage('Horas extra con recargo / rollback',()=>psql('supabase/tests/horas-extra.sql'));
 await stage('Reserva al enviar a Caja y descuento al cobrar / rollback',()=>psql('supabase/tests/reserva-en-caja.sql'));
 await stage('Proveedor con deuda anterior al sistema / rollback',()=>psql('supabase/tests/proveedores-deuda.sql'));
 await stage('Stock inicial y compra con ingreso inmediato / rollback',()=>psql('supabase/tests/stock-compras.sql'));
 await stage('Descuento por pagar una compra a tiempo / rollback',()=>psql('supabase/tests/descuento-compras.sql'));
 await stage('Pago a proveedor por monto / rollback',()=>psql('supabase/tests/pago-proveedor-reparto.sql'));
 await stage('El costo se actualiza desde Compras / rollback',()=>psql('supabase/tests/costo-compras.sql'));
 await stage('Cantidades con decimales / rollback',()=>psql('supabase/tests/cantidades-decimales.sql'));
 await stage('Reparto de ganancias entre socios / rollback',()=>psql('supabase/tests/reparto-ganancias.sql'));
 await stage('Módulo Gastos / rollback',()=>psql('supabase/tests/modulo-gastos.sql'));
 await stage('Dueño de solo lectura / rollback',()=>psql('supabase/tests/dueno-solo-lectura.sql'));
 await stage('Avisos del Dueño a los empleados / rollback',()=>psql('supabase/tests/avisos-del-dueno.sql'));
 await stage('Corregir una venta cobrada / rollback',()=>psql('supabase/tests/corregir-venta.sql'));
 await stage('Transferencias mal cargadas: anular o cambiar el medio / rollback',()=>psql('supabase/tests/corregir-transferencia.sql'));
 await stage('POSNET TOBA como medio de pago propio / rollback',()=>psql('supabase/tests/toba-posnet.sql'));
 await stage('Rollback NO destructivo del paquete: datos conservados y compatibilidad funcional / rollback',async()=>{
  // El script de rollback lleva su propio begin/commit; se quita para ejecutarlo dentro de una transacción de prueba que se revierte.
  const text=await fs.readFile(path.join(root,'supabase/rollback/paquete-p1-p4-rollback-no-destructivo.sql'),'utf8');
  const body=text.split(/\r?\n/).filter(l=>!/^(begin|commit);\s*$/i.test(l)).join('\n');
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'peuser-rb-')),rb=path.join(dir,'rollback.sql'),wrapper=path.join(dir,'wrapper.sql'),unix=f=>f.split(path.sep).join('/');
  await fs.writeFile(rb,body);
  const lines=['\\i tests/sql/p0-helpers.sql','\\i tests/sql/p0-asserts.sql','begin;','\\i '+unix(rb),'\\i supabase/tests/p2-rollback-compat.sql','rollback;',"select 'rollback-no-destructivo: OK' as resultado;",''];
  await fs.writeFile(wrapper,lines.join('\n'));
  try{await psql(wrapper);}finally{await fs.rm(dir,{recursive:true,force:true});}
 });
 // La concurrencia real va al final: deja datos confirmados en la base descartable, que se elimina al terminar.
 await stage('P0 concurrencia real (sesiones psql independientes)',()=>runProcess(process.execPath,[path.join(root,'scripts/p0-concurrency.mjs'),'--port',String(port),'--database',database],{cwd:root,env:{...cleanEnv,PEUSER_PG_BIN:process.env.PEUSER_PG_BIN||''},timeoutMs:120000,
   log:event=>{journalLine(event);},onOutput:(chunk,stream)=>{journalLine({stream,output:chunk});process.stdout.write(chunk);}}));
 }catch(error){primaryError=error;throw error;}
 finally{
  let cleanupError;
  try{
   if(databaseCreated)await stage('Eliminar exclusivamente base descartable',async()=>{
    if(!/^peuser_security_[a-f0-9]{32}$/.test(database))throw new Error('Nombre de base temporal inválido.');
    await admin('DROP DATABASE IF EXISTS '+database+' WITH (FORCE)',true);
   });
  }catch(error){cleanupError=error;}
  try{
   if(ownsServer&&serverMayRun){
    const pidExists=await fs.access(path.join(dbdir,'postmaster.pid')).then(()=>true,error=>{if(error.code==='ENOENT')return false;throw error;});
    if(pidExists)await stage('Detener exclusivamente cluster temporal',async()=>{
     try{await run('pg_ctl',['stop','-D',dbdir,'-m','fast','-w','-t','15'],{timeoutMs:20000,daemon:true,cleanup:true});}
     catch{log('Stop fast falló; intentando immediate únicamente sobre '+dbdir);await run('pg_ctl',['stop','-D',dbdir,'-m','immediate','-w','-t','10'],{timeoutMs:15000,daemon:true,cleanup:true});}
     const remains=await fs.access(path.join(dbdir,'postmaster.pid')).then(()=>true,()=>false);if(remains)throw new Error('El cluster conserva postmaster.pid: '+dbdir);
    });else log('Limpieza: no existe postmaster.pid; no quedó un servidor iniciado.');
   }else if(dbdir)log('Cluster preexistente conservado; la base creada por este ensayo fue eliminada.');
  }catch(error){cleanupError??=error;}
  finally{
   await journalWrites;
   if(folder)await fs.writeFile(path.join(folder,'result.json'),JSON.stringify({localOnly:true,database,dbdir,port,ownsServer,interrupted,success:!primaryError&&!cleanupError&&!journalError,results,error:primaryError?.message,cleanupError:cleanupError?.message,journalError:journalError?.message},null,2)+'\n');
   await journal?.close();process.removeListener('SIGINT',interrupt);process.removeListener('SIGTERM',interrupt);
  }
  if(cleanupError)throw new AggregateError([primaryError,cleanupError].filter(Boolean),'Error de limpieza: '+cleanupError.message+(primaryError?'\nError original: '+primaryError.message:''));
  if(journalError)throw journalError;
 }
}
main().then(()=>log('SUITE SQL COMPLETA Y LIMPIEZA: PASS')).catch(error=>{console.error('FALLO DEL RUNNER: '+error.message);if(folder)console.error('Ver runner.jsonl, result.json, pg-ctl.log y postgres.log en '+folder);process.exitCode=interrupted?130:1;});
