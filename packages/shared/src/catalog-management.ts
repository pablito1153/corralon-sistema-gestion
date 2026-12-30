import {getSupabase} from './supabase';
import type {Json,Snapshot} from './types';
import {inflateBusiness,diffBusiness,expectRowVersions,mergeRowVersions,type BusinessData} from './domain-data';
export interface ManagedProduct {
 codigo:string;nombre:string;categoria:string;estado:string;publicado:boolean;porEncargo?:boolean;tiempoEntrega?:string;
 presentacion?:string;descripcion?:string;usos?:string;observaciones?:string;destacado?:boolean;imagen?:string;
}
/** Misma regla que business_internal.catalog_image: solo https, sin espacios, comillas ni < >. Vacío quita la foto. */
export function catalogImageError(value:string):string|null{
 const text=value.trim();if(!text)return null;
 return /^https:\/\/[^\s"'<>]{1,990}$/.test(text)?null:'La foto tiene que ser una dirección https:// completa, sin espacios.';
}
export type CatalogEdit=Pick<ManagedProduct,'codigo'> & Partial<Pick<ManagedProduct,'publicado'|'presentacion'|'descripcion'|'usos'|'observaciones'|'destacado'|'imagen'>>;
export function managedProducts(snapshot:Snapshot):ManagedProduct[]{return snapshot.data.productos as unknown as ManagedProduct[];}
export function applyCatalogEdits(snapshot:Snapshot,edits:CatalogEdit[]):Record<string,Json>{
 const changes=new Map(edits.map(edit=>[edit.codigo,edit]));
 const products=managedProducts(snapshot).map(product=>{
  const edit=changes.get(product.codigo);if(!edit)return product;
  const result={...product};
  for(const key of ['publicado','destacado'] as const)if(typeof edit[key]==='boolean')result[key]=edit[key];
  for(const key of ['presentacion','descripcion','usos','observaciones'] as const)if(typeof edit[key]==='string')result[key]=edit[key].trim().slice(0,4000);
  if(typeof edit.imagen==='string'){if(catalogImageError(edit.imagen))throw new Error(catalogImageError(edit.imagen)!);result.imagen=edit.imagen.trim();}
  return result;
 });
 return {...snapshot.data,productos:products as unknown as Json};
}
export async function loadCatalogManagement():Promise<Snapshot|null>{
 const client=getSupabase();if(!client)throw new Error('Supabase no está configurado.');
 const {data,error}=await client.rpc('load_business_data');if(error)throw new Error(error.message);
 const row=inflateBusiness(data as unknown as BusinessData);
 if(!Array.isArray(row.data?.productos)||!Number.isSafeInteger(row.revision))throw new Error('El inventario compartido no tiene un formato válido.');
 return row;
}
export async function saveCatalogManagement(snapshot:Snapshot,edits:CatalogEdit[]):Promise<Snapshot>{
 const client=getSupabase();if(!client)throw new Error('Supabase no está configurado.');
 const data=applyCatalogEdits(snapshot,edits);
 const changes=expectRowVersions(diffBusiness(snapshot.data,data),snapshot.rowVersions??{});
 if(!Object.keys(changes).length)return snapshot;
 const result=await client.rpc('commit_business_changes',{changes:changes as unknown as Json,expected_revision:snapshot.revision,request_id:crypto.randomUUID()});
 if(result.error)throw new Error(result.error.message.includes('revision_conflict')?'Otra sesión cambió el inventario. Actualizá la lista antes de volver a guardar.':result.error.message);
 const reply=result.data as {revision:number;row_versions?:Snapshot['rowVersions']};
 return {data,revision:reply.revision,updated_at:new Date().toISOString(),rowVersions:mergeRowVersions(snapshot.rowVersions??{},reply.row_versions)};
}
