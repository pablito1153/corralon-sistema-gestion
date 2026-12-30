import 'server-only';
import {createClient} from '@supabase/supabase-js';
import {fetchCatalog} from '@peuser/shared/catalog';
import type {Database} from '@peuser/shared/database.types';
/** Always anonymous: an administrator visiting the public site sees public products only. */
export async function loadPublicCatalog(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!url||!key)return null;
 const client=createClient<Database>(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store'})}});
 return fetchCatalog(client);
}
