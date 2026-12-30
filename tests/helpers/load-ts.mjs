import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {fileURLToPath} from 'node:url';
export const root=fileURLToPath(new URL('../..',import.meta.url));
const nativeRequire=createRequire(import.meta.url);
export function createTsLoader(mocks={}){
 const cache=new Map();
 function load(filename){
  filename=path.resolve(filename);
  if(cache.has(filename))return cache.get(filename).exports;
  const module={exports:{}};cache.set(filename,module);
  const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  const require=(id)=>{
   if(id in mocks)return mocks[id];
   let target=id.startsWith('@peuser/shared/')?path.join(root,'packages/shared/src',id.slice('@peuser/shared/'.length)):id.startsWith('.')?path.resolve(path.dirname(filename),id):null;
   if(!target)return nativeRequire(id);
   if(!path.extname(target))target+=fs.existsSync(target+'.ts')?'.ts':'.tsx';
   const sharedRoot=path.join(root,'packages/shared/src')+path.sep;
   if(target.startsWith(sharedRoot)){const alias='@peuser/shared/'+path.relative(sharedRoot,target).replace(/\.tsx?$/,'');if(alias in mocks)return mocks[alias];}
   return load(target);
  };
  vm.runInThisContext('(function(require,module,exports){'+code+'\n})',{filename})(require,module,module.exports);
  return module.exports;
 }
 return load;
}
