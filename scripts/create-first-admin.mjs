import {createClient} from '@supabase/supabase-js';
import nextEnv from '@next/env';
const {loadEnvConfig}=nextEnv;
import {randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('..',import.meta.url));
loadEnvConfig(root);
const email=process.env.ADMIN_EMAIL;
if(!email)throw new Error('Falta ADMIN_EMAIL.');
const credentialsPath=root+'/.cache/first-admin-credentials.json';
const showPassword=process.argv.includes('--show-password');
function displayCredentials(credentials){console.log('Usuario: '+credentials.email);if(showPassword)console.log('Contraseña: '+credentials.password);else console.log('Contraseña guardada en .cache/first-admin-credentials.json (archivo privado, excluido de Git).');}
await fs.mkdir(root+'/.cache',{recursive:true});
let saved;try{saved=JSON.parse(await fs.readFile(credentialsPath,'utf8'));}catch{}
if(saved?.status==='created'){console.log('La cuenta ya se creó en una ejecución anterior.');displayCredentials(saved);process.exit(0);}
const password=saved?.email===email&&typeof saved.password==='string'?saved.password:'P!'+randomBytes(18).toString('base64url');
await fs.writeFile(credentialsPath,JSON.stringify({email,password,status:'pending'},null,2));
const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if(!url||!key)throw new Error('Falta la configuración de Supabase.');
const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,options)=>fetch(input,{...options,signal:AbortSignal.timeout(15000)})}});
try{
 const {data,error}=await client.auth.signUp({email,password,options:{emailRedirectTo:'http://localhost:3000/'}});
 if(error)throw error;
 if(!data.user||data.user.identities?.length===0)throw new Error('La cuenta ya existe o Supabase no confirmó la creación. No se modificó ninguna contraseña existente.');
 await fs.writeFile(credentialsPath,JSON.stringify({email,password,status:'created',userId:data.user.id,confirmationRequired:!data.session,ownerActivation:'Apply supabase/migrations/20261015020400_first_owner.sql in Supabase SQL Editor.'},null,2));
 console.log('Cuenta creada. '+(!data.session?'Confirmá el correo desde tu casilla. ':'')+'Las credenciales están en .cache/first-admin-credentials.json.');
 displayCredentials({email,password});
 console.log('La habilitación como administrador requiere aplicar supabase/migrations/20261015020400_first_owner.sql y confirmar el correo.');
}catch(error){await fs.writeFile(credentialsPath,JSON.stringify({email,password,status:'failed',error:error instanceof Error?error.message:String(error)},null,2));console.error('No se pudo crear la cuenta: '+(error instanceof Error?error.message:String(error)));process.exitCode=1;}
