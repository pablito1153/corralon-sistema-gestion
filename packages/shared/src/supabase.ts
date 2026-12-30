import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
let client: SupabaseClient<Database> | undefined;
const browserCache=globalThis as typeof globalThis & {__peuserSupabase?:{url:string;key:string;client:SupabaseClient<Database>}};
export function getSupabase(): SupabaseClient<Database> | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  if(typeof window!=='undefined'&&browserCache.__peuserSupabase?.url===url&&browserCache.__peuserSupabase.key===key)return browserCache.__peuserSupabase.client;
  client ??= createClient<Database>(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },global:{fetch:(input,options)=>fetch(input,{...options,signal:options?.signal?AbortSignal.any([options.signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000)})} });
  if(typeof window!=='undefined')browserCache.__peuserSupabase={url,key,client};
  return client;
}
