import {parseAmount,parseCsv} from './csv-import';
/** Toma de inventario: el stock físico contado reemplaza al del sistema y cada diferencia queda como un ajuste con motivo. */
export interface CountProduct{codigo:string;nombre:string;unidad?:string;costo?:number;categoria?:string;estado?:string;porEncargo?:boolean;stock:Record<string,number>}
export interface CountChange{codigo:string;nombre:string;antes:number;contado:number;diferencia:number;costo:number}
const round=(n:number)=>Math.round(n*100)/100;

/** Artículos que se cuentan en un depósito: activos y que se mantienen en stock. */
export function countableProducts<T extends CountProduct>(products:T[]):T[]{
 return products.filter(p=>p.estado!=='inactivo'&&!p.porEncargo);
}
/** Diferencias entre lo contado y el sistema. Lo que no se contó (vacío) no se toca. */
export function stockCountChanges(products:CountProduct[],counts:Record<string,number|null|undefined>,branch:string):CountChange[]{
 const changes:CountChange[]=[];
 for(const p of products){
  const counted=counts[p.codigo];if(counted===undefined||counted===null||!Number.isFinite(counted)||counted<0)continue;
  const before=round(Number(p.stock?.[branch])||0),now=round(counted);
  if(before===now)continue;
  changes.push({codigo:p.codigo,nombre:p.nombre,antes:before,contado:now,diferencia:round(now-before),costo:Number(p.costo)||0});
 }
 return changes;
}
/** Valor a costo de las diferencias: positivo = sobrante, negativo = faltante. */
export function stockCountValue(changes:CountChange[]):{sobrante:number;faltante:number;neto:number}{
 const sobrante=round(changes.filter(c=>c.diferencia>0).reduce((n,c)=>n+c.diferencia*c.costo,0));
 const faltante=round(changes.filter(c=>c.diferencia<0).reduce((n,c)=>n+c.diferencia*c.costo,0));
 return {sobrante,faltante,neto:round(sobrante+faltante)};
}
/** Planilla para imprimir o llenar en Excel. */
export function stockCountSheet(products:CountProduct[],branch:string,undelivered:Record<string,number>={}):string{
 const extra=products.some(p=>undelivered[p.codigo]>0);
 const cell=(v:unknown)=>'"'+String(v??'').replace(/"/g,'""')+'"';
 const rows=[['codigo','nombre','unidad','sistema',...(extra?['cobrado sin entregar (no contar)']:[]),'contado'],...products.map(p=>[p.codigo,p.nombre,p.unidad??'',round(Number(p.stock?.[branch])||0),...(extra?[undelivered[p.codigo]||'']:[]),''])];
 return '﻿'+rows.map(r=>r.map(cell).join(';')).join('\r\n')+'\r\n';
}
/** Lee una planilla con columnas codigo y contado. */
export function readStockCountFile(text:string):{counts:Record<string,number>;errors:string[]}{
 const table=parseCsv(text);const header=(table[0]??[]).map(h=>h.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]/g,''));
 const code=header.findIndex(h=>['codigo','cod','sku'].includes(h)),counted=header.findIndex(h=>['contado','conteo','fisico','stockfisico','cantidad'].includes(h));
 if(code<0||counted<0)return {counts:{},errors:['El archivo necesita las columnas “codigo” y “contado”.']};
 const counts:Record<string,number>={},errors:string[]=[];
 table.slice(1).forEach((row,index)=>{
  const key=(row[code]??'').trim(),raw=(row[counted]??'').trim();if(!key||raw==='')return;
  const value=parseAmount(raw);
  if(value===null||value<0)errors.push('Fila '+(index+2)+': la cantidad contada de “'+key+'” no es válida.');else counts[key]=value;
 });
 return {counts,errors};
}
