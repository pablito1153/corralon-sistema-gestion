import test from 'node:test';
import assert from 'node:assert/strict';
import {createTsLoader,root} from './helpers/load-ts.mjs';
const {inferBusinessOperation}=createTsLoader()(root+'/packages/shared/src/business-operations.ts');
const rows=(...r)=>({upsert:r,delete:[]});

test('crear una sucursal se informa como alta de sucursal y no como movimiento de caja',()=>{
 const changes={sucursales:rows({id:'suc-nueva',nombre:'Nueva'}),cajas:rows({id:'caja-1',sucursal:'suc-nueva',canal:'pos',abierta:false}),stock_sucursal:rows({id:'["0001","suc-nueva"]',cantidad:0})};
 assert.equal(inferBusinessOperation(changes,{sucursales:[],cajas:[]}).name,'branch.manage');
 assert.notEqual(inferBusinessOperation({sucursales:rows({id:'suc-1',nombre:'Renombrada'})},{sucursales:[{id:'suc-1',nombre:'Vieja'}]})?.name,'branch.manage');
});

test('depositar o acreditar un cheque se informa como gestión de cheque',()=>{
 const before={cheques:[{id:'ch1',estado:'en_cartera'}]};
 assert.equal(inferBusinessOperation({cheques:rows({id:'ch1',estado:'depositado'})},before).name,'cheque.manage');
 assert.equal(inferBusinessOperation({cheques:rows({id:'ch1',estado:'endosado'}),movimientos_proveedor:rows({id:'pm1',tipo:'pago'})},before).name,'provider.pay');
});
