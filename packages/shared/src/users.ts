import {getSupabase} from './supabase';
import {isUsernameAccount} from './account-name';
export * from './account-name';
/** R4 (cambio de correo) y R5 (archivado de usuarios): ACTIVAS desde el 02/12/2026 (autorización del cliente, aceptando el riesgo residual de no haberse probado contra
    Supabase Auth real). La bandera queda como interruptor de emergencia: apagarla oculta ambas opciones en la interfaz sin tocar el servidor. */
export const SENSITIVE_USER_OPS_ENABLED=true;
export const sensitiveUserOps=():boolean=>SENSITIVE_USER_OPS_ENABLED||(globalThis as any).__PEUSER_ENABLE_SENSITIVE_USER_OPS__===true;
export interface BusinessUserInput{id?:string;nombre:string;email:string;password?:string;motivoCorreo?:string;rol:string;choferId?:string|null;sucursales:'todas'|string[];activo:boolean;comision:{pos:number;pedidos:number}}
export async function saveBusinessUser(input:BusinessUserInput){
 const client=getSupabase();if(!client)throw new Error('No está configurada la conexión.');
 const result=await client.functions.invoke('manage-business-user',{body:input});
 if(result.error){
  let message=result.error.message;try{const body=await result.error.context?.json();if(body?.error)message=body.error;}catch{}
  throw new Error(message);
 }
 if(result.data?.error)throw new Error(result.data.error);
 if(!result.data?.id)throw new Error('No se confirmó el guardado del usuario.');
 return result.data as {id:string;advertencia?:string};
}

/** R5 · archivado y reactivación (función del servidor: solo Dueño y Administrador general; motivo obligatorio; sesiones revocadas; auditada). */
export async function archiveBusinessUser(target:string,reason:string,archive:boolean){
 const client=getSupabase();if(!client)throw new Error('No está configurada la conexión.');
 const result=await client.rpc('business_archive_user',{target,reason,archive});
 if(result.error)throw new Error(result.error.message);
 return result.data as {userId:string;archivado:boolean};
}
/** 21/12/2026 · Solo el Dueño: contraseña guardada (cifrada en Vault) de una cuenta; null si se asignó antes de guardarlas. Cada consulta queda auditada. */
export async function viewUserPassword(target:string):Promise<string|null>{
 const client=getSupabase();if(!client)throw new Error('No está configurada la conexión.');
 const result=await client.rpc('business_view_user_password',{target});
 if(result.error)throw new Error(result.error.message);
 return (result.data as string|null)??null;
}
/** R3 · enlace seguro de recuperación de Supabase Auth: el usuario elige su propia contraseña; nunca se muestra ni se guarda ninguna. */
export async function sendPasswordResetLink(email:string){
 if(isUsernameAccount(email))throw new Error('Esta cuenta no tiene correo: asignale una contraseña nueva desde Editar usuario.');
 const client=getSupabase();if(!client)throw new Error('No está configurada la conexión.');
 const result=await client.auth.resetPasswordForEmail(email.trim(),{redirectTo:(typeof window!=='undefined'?window.location.origin:'')+'/'});
 if(result.error)throw new Error(result.error.message);
}
