
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';

/** No shell, no proxy process and no stdin. A daemon must never inherit a pipe we await. */
export async function runProcess(command,args,options={}){
 const {cwd,env,timeoutMs=30000,drainMs=750,signal,log=()=>{},onOutput=()=>{},stdioFile,spawnImpl=spawn}=options;
 if(signal?.aborted)throw new Error('Command aborted before spawn: '+command);
 const file=stdioFile?await fs.open(stdioFile,'a'):null;
 try{return await new Promise((resolve,reject)=>{
  const started=Date.now();let output='',settled=false,exited=false,exitCode=null,exitSignal=null,drainTimer,timeoutTimer,killTimer,timingOut=false,abortReason;
  const child=spawnImpl(command,args,{cwd,env,windowsHide:true,shell:false,stdio:['ignore',file?file.fd:'pipe',file?file.fd:'pipe']});
  const event=(name,extra={})=>{if(!settled)log({event:name,command,args,pid:child.pid,elapsedMs:Date.now()-started,...extra});};
  const append=(stream,chunk)=>{const value=chunk.toString();output=(output+value).slice(-200000);onOutput(value,stream);};
  child.stdout?.on('data',b=>append('stdout',b));child.stderr?.on('data',b=>append('stderr',b));
  const finish=()=>{
   if(settled)return;settled=true;clearTimeout(timeoutTimer);clearTimeout(drainTimer);clearTimeout(killTimer);signal?.removeEventListener('abort',abort);
   child.stdout?.destroy();child.stderr?.destroy();
   const result={pid:child.pid,code:exitCode,signal:exitSignal,output,elapsedMs:Date.now()-started};
   if(timingOut||abortReason||exitCode!==0){
    const error=new Error((timingOut?'Timeout after '+timeoutMs+' ms':abortReason||'Exit '+exitCode+' / '+exitSignal)+': '+command+'\n'+output);
    Object.assign(error,result,{code:timingOut?'PROCESS_TIMEOUT':abortReason?'PROCESS_ABORTED':'PROCESS_FAILED'});reject(error);
   }else resolve(result);
  };
  const terminate=async reason=>{
   if(settled)return;event('terminate',{reason});abortReason??=reason;
   // Kill only this foreground command and its descendants, never all postgres/node processes.
   if(child.pid&&!exited){
    if(process.platform==='win32'){
     const killer=spawn('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,shell:false,stdio:'ignore'});
     const forceChild=()=>{if(!exited)child.kill('SIGKILL');};
     const killerTimeout=setTimeout(()=>{killer.kill();forceChild();},500);killer.once('exit',code=>{clearTimeout(killerTimeout);if(code!==0)forceChild();});killer.on('error',()=>{clearTimeout(killerTimeout);forceChild();});
    }else child.kill('SIGKILL');
   }
   killTimer=setTimeout(()=>{event('termination-deadline');finish();},4000);
  };
  const abort=()=>void terminate('Aborted');
  child.on('spawn',()=>event('spawn'));
  child.on('error',error=>{event('error',{message:error.message});exitCode=-1;output+='\n'+error.message;finish();});
  child.on('exit',(code,sig)=>{
   if(settled)return;
   exited=true;exitCode=code;exitSignal=sig;event('exit',{code,signal:sig});
   // Windows descendants can keep inherited pipe handles open AFTER the child exits.
   drainTimer=setTimeout(()=>{event('inherited-pipe-drain-timeout');finish();},drainMs);
  });
  child.on('close',(code,sig)=>{event('close',{code,signal:sig});if(!exited){exitCode=code;exitSignal=sig;}finish();});
  timeoutTimer=setTimeout(()=>{timingOut=true;event('timeout',{timeoutMs});void terminate('Command timeout');},timeoutMs);
  signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted)abort();
 });}finally{await file?.close();}
}
