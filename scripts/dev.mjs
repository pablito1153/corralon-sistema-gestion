import { spawn } from 'node:child_process';
import {fileURLToPath} from 'node:url';
const children=['sistema','catalogo'].map((app,index)=>spawn(process.execPath,['../../scripts/next.mjs','dev',String(3000+index)],{cwd:fileURLToPath(new URL('../apps/'+app+'/',import.meta.url)),stdio:'inherit',windowsHide:true}));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>children.forEach(child=>child.kill(signal)));
children.forEach(child=>child.on('exit',code=>{if(code){children.forEach(c=>c.kill());process.exitCode=code;}}));
