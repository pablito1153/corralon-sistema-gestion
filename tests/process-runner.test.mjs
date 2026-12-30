
import test from 'node:test';
import assert from 'node:assert/strict';
import {runProcess} from '../scripts/lib/process.mjs';
const node=(code,options={})=>runProcess(process.execPath,['-e',code],{timeoutMs:5000,...options});
test('captures stdout/stderr and rejects a nonzero exit once',async()=>{
 const events=[];
 await assert.rejects(node("console.log('out');console.error('err');process.exit(7)",{log:e=>events.push(e)}),e=>e.code==='PROCESS_FAILED'&&e.output.includes('out')&&e.output.includes('err'));
 assert.equal(events.filter(e=>e.event==='exit').length,1);
});
test('ignored stdin produces EOF rather than an interactive wait',async()=>{
 const r=await node("process.stdin.resume();process.stdin.on('end',()=>console.log('EOF'))");
 assert.match(r.output,/EOF/);
});
test('spawn errors reject rather than leaving a pending promise',async()=>{
 await assert.rejects(runProcess('peuser-missing-executable-qa',[],{timeoutMs:2000}),/ENOENT/);
});
test('a timed out child is terminated within the command deadline plus cleanup grace',async()=>{
 const started=Date.now();let pid;
 await assert.rejects(node('setInterval(()=>{},1000)',{timeoutMs:200,log:e=>{if(e.event==='spawn')pid=e.pid;}}),e=>e.code==='PROCESS_TIMEOUT');
 assert.ok(Date.now()-started<5000);
 assert.ok(pid);assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});
});

test('daemon lifecycle output goes to a file without inherited pipe waits',async()=>{
 const fs=await import('node:fs/promises');const os=await import('node:os');const path=await import('node:path');
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'peuser-process-')),file=path.join(folder,'daemon.log');
 try{
  const result=await node("console.log('lifecycle output');console.error('lifecycle error')",{stdioFile:file,onOutput:()=>assert.fail('file output must not use pipes')});
  assert.equal(result.code,0);assert.equal(result.output,'');
  const content=await fs.readFile(file,'utf8');assert.match(content,/lifecycle output/);assert.match(content,/lifecycle error/);
 }finally{await fs.rm(folder,{recursive:true,force:true});}
});
test('abort cancels an active foreground command',async()=>{
 const controller=new AbortController();setTimeout(()=>controller.abort(),150);
 await assert.rejects(node('setInterval(()=>{},1000)',{signal:controller.signal}),e=>e.code==='PROCESS_ABORTED');
});
test('an exited parent does not wait indefinitely for inherited pipes held by a descendant',async()=>{
 const events=[];
 const source="const {spawn}=require('node:child_process');const c=spawn(process.execPath,['-e','setTimeout(()=>{},1500)'],{stdio:['ignore',1,2],windowsHide:true});c.unref();setTimeout(()=>process.exit(0),50)";
 const result=await node(source,{drainMs:100,log:e=>events.push(e)});
 assert.equal(result.code,0);assert.ok(result.elapsedMs<1300,JSON.stringify(events));
 // On Windows Node may close inherited handles itself; both paths must finish promptly.
});

test('exit without close is bounded even when a descendant never closes the pipes',async()=>{
 const {EventEmitter}=await import('node:events');const {PassThrough}=await import('node:stream');
 const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.pid=123;child.kill=()=>true;
 const promise=runProcess('fake-child',[],{timeoutMs:1000,drainMs:40,spawnImpl:()=>{setTimeout(()=>{child.emit('spawn');child.stdout.write('last bytes');child.emit('exit',0,null);},5);return child;}});
 const result=await promise;assert.equal(result.output,'last bytes');assert.ok(result.elapsedMs<900);assert.ok(child.stdout.destroyed);
});
