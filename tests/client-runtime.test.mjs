import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
const {startClientRuntime}=createTsLoader()(root+'/packages/shared/src/client-runtime.ts');
test('una navegación durante una carga libera el controlador anterior antes de montar otro',async()=>{
 const events=[],errors=[];let release;
 const gate=new Promise(resolve=>{release=resolve;});
 const stopFirst=startClientRuntime('test-navigation',async()=>{events.push('mount1');await gate;return ()=>{events.push('dispose1');};},error=>errors.push(error));
 await new Promise(resolve=>setImmediate(resolve));stopFirst();
 const stopSecond=startClientRuntime('test-navigation',async()=>{events.push('mount2');return ()=>{events.push('dispose2');};},error=>errors.push(error));
 release();await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(events,['mount1','dispose1','mount2']);stopSecond();await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(events,['mount1','dispose1','mount2','dispose2']);assert.deepEqual(errors,[]);
});
