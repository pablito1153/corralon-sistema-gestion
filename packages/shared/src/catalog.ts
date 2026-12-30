import { getSupabase } from './supabase';
import type { CatalogCategory, CatalogProduct, CatalogBranch, CatalogBusiness, Inquiry, Json } from './types';
import type {SupabaseClient} from '@supabase/supabase-js';
import type {Database} from './database.types';
export interface CatalogData{products:CatalogProduct[];categories:CatalogCategory[];branches:CatalogBranch[];business?:CatalogBusiness|null}
export async function fetchCatalog(client:SupabaseClient<Database>|null=getSupabase()): Promise<CatalogData | null> {
  if (!client) return null;
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),8000);
  try {
  const [products, categories, branches,business] = await Promise.all([
    client.from('catalog_products').select('codigo,nombre,categoria,presentacion,unidad,descripcion,usos,observaciones,destacado,visible,disponibilidad,tiempo_entrega,imagen').eq('visible',true).order('codigo').abortSignal(controller.signal),
    client.from('catalog_categories').select('id,nombre,icono').order('orden').abortSignal(controller.signal),
    client.from('catalog_branches').select('id,nombre,direccion,localidad,telefono,activa').eq('activa',true).order('nombre').abortSignal(controller.signal),
    client.from('catalog_business').select('*').eq('id','empresa').abortSignal(controller.signal).maybeSingle(),
  ]);
  if (products.error) throw products.error;
  if (categories.error) throw categories.error;
  if (branches.error) throw branches.error;
  if (business.error) throw business.error;
  return {products: products.data as CatalogProduct[], categories: categories.data as CatalogCategory[], branches: branches.data as CatalogBranch[],business:business.data as unknown as CatalogBusiness|null};
  } finally { clearTimeout(timeout); }
}
export async function submitInquiry(inquiry: Inquiry): Promise<void> {
  const client = getSupabase();
  if (!client) throw new Error('La conexión con Supabase no está configurada.');
  const { error } = await client.rpc('submit_catalog_inquiry', { payload: inquiry as unknown as Json });
  if (error) throw new Error(error.message);
}
