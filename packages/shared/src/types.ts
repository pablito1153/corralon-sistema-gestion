/** Stable boundary between the faithful demo engine and the persistence layer. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json | undefined };
export interface CatalogCategory { id: string; nombre: string; icono?: string }
export interface CatalogProduct {
  codigo: string; nombre: string; categoria: string; presentacion: string; unidad: string;
  descripcion: string; usos: string; observaciones: string; destacado: boolean;
  visible: boolean; disponibilidad?: string; tiempo_entrega?: string; imagen?: string;
}
export interface Inquiry {
  nombre: string; telefono: string; email?: string; mensaje: string;
  producto_codigo?: string; cantidad?: string; origen: 'contacto' | 'producto' | 'calculadora';
}
export interface Snapshot { data: Record<string, Json>; revision: number; updated_at: string;rowVersions?:Record<string,Record<string,number|null>> }
export interface BusinessIdentity {userId:string;email:string;name:string;role:'owner'|'admin'|'staff';roleId:string;branchCount:number;partner?:boolean;businessConfigured:boolean;branchIds:string[];allBranches:boolean;modules:string[];actions:string[]}
export interface SyncStatus { state: 'local' | 'loading' | 'saved' | 'saving' | 'error' | 'conflict'; message: string }
export interface EngineState extends Record<string, any> {
  productos: Array<Record<string, any>>;
  categorias: Array<Record<string, any>>;
  usuarios: Array<Record<string, any>>;
  sesion: { usuarioId: string | null };
  ui: { sucursal: string; seccion: string };
}

export interface CatalogBranch { id: string; nombre: string; direccion: string; localidad: string; telefono: string; activa: boolean }
export interface CatalogBusiness{id:string;nombre:string;telefono:string;whatsapp:string;email:string;direccion:string;horarios:Record<string,string|number>;calculadoras?:unknown}
