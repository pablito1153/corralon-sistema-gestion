import test from 'node:test';import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
const {auditChanges,auditTableLabel,auditOperationLabel}=createTsLoader()(root+'/packages/shared/src/audit-log.ts');
test('un cambio lista solo los campos modificados y oculta metadatos',()=>{
 const changes=auditChanges({operacion:'UPDATE',antes:{costo:100,nombre:'A',version:1},despues:{costo:120,nombre:'A',version:2}});
 assert.deepEqual(changes,[{campo:'costo',antes:'100',despues:'120'}]);
});
test('una baja o un alta muestran los datos del registro',()=>{
 assert.deepEqual(auditChanges({operacion:'INSERT',antes:null,despues:{nombre:'Cal',nota:'',x:null}}),[{campo:'nombre',antes:'',despues:'Cal'}]);
 assert.equal(auditChanges({operacion:'DELETE',antes:{nombre:'Cal'},despues:null})[0].despues,'Cal');
});
test('etiquetas con respaldo para tablas desconocidas',()=>{
 assert.equal(auditTableLabel('productos'),'Artículos');assert.equal(auditTableLabel('tabla_nueva'),'tabla nueva');
 assert.equal(auditOperationLabel('UPDATE'),'Cambio');
});
