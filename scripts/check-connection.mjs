import nextEnv from '@next/env';
import {createClient} from '@supabase/supabase-js';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));nextEnv.loadEnvConfig(root);
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(15000)})}};
const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if(!url||!key)throw new Error('Falta configurar Supabase.');
const anonymous=createClient(url,key,options);
const publicProducts=await anonymous.from('catalog_products').select('codigo',{count:'exact'}).eq('visible',true);
if(publicProducts.error)throw new Error(publicProducts.error.message);
const privateAccess=await anonymous.rpc('load_business_data');
if(!privateAccess.error)throw new Error('El estado privado quedó accesible sin iniciar sesión.');
const credentials=JSON.parse(await fs.readFile(root+'/.cache/first-admin-credentials.json','utf8'));
const client=createClient(url,key,options);
try{
 const login=await client.auth.signInWithPassword({email:credentials.email,password:credentials.password});if(login.error)throw new Error(login.error.message);
 const user=login.data.user;
 const member=await client.from('business_members').select('role').eq('user_id',user.id).single();if(member.error)throw new Error(member.error.message);
 const state=await client.rpc('load_business_data');if(state.error)throw new Error(state.error.message);
 await fs.writeFile(root+'/.cache/business-data-check.json',JSON.stringify(state.data,null,2));
 const identity=await client.rpc('get_business_identity');if(identity.error)throw new Error(identity.error.message);
 console.log(JSON.stringify({authenticated:true,emailConfirmed:!!user.email_confirmed_at,role:member.data.role,relationalTables:Object.keys(state.data.tables).length,privateProducts:state.data.tables.productos.length,publicProducts:publicProducts.count,branchCount:identity.data.branchCount,anonymousPrivateAccess:'denied'},null,2));
}finally{await client.auth.signOut({scope:'local'});}
