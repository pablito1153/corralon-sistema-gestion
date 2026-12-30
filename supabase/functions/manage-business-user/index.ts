import {createClient} from 'npm:@supabase/supabase-js@2.90.0';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,x-client-info,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}});

Deno.serve(async request=>{
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(request.method!=='POST')return reply({error:'Método no permitido.'},405);
 const authorization=request.headers.get('Authorization')??'';
 if(!authorization.startsWith('Bearer '))return reply({error:'Iniciá sesión para administrar usuarios.'},401);
 const url=Deno.env.get('SUPABASE_URL')!,anonKey=Deno.env.get('SUPABASE_ANON_KEY')!,serviceKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
 const caller=createClient(url,anonKey,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
 // Verify the bearer with the Auth server; the gateway may use asymmetric JWTs.
 const authenticated=await caller.auth.getUser(authorization.slice(7));
 if(authenticated.error||!authenticated.data.user)return reply({error:'Tu sesión no es válida. Volvé a ingresar.'},401);
 const access=await caller.rpc('get_business_identity');
 if(access.error||access.data?.roleId==='chofer'||(!access.data?.actions?.includes('gestionarUsuarios')&&access.data?.role!=='owner'))return reply({error:'No tenés permiso para administrar usuarios.'},403);
 const identity=access.data;
 const admin=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
 let createdId:string|null=null;let emailChange=false,emailMotive='',emailApplied:{id:string;from:string;to:string}|null=null;let warning:string|undefined;
 try{
  const text=await request.text();if(text.length>20000)return reply({error:'La solicitud es demasiado grande.'},400);
  const input=JSON.parse(text);
  const email=String(input.email??'').trim().toLowerCase(),name=String(input.nombre??'').trim(),role=String(input.rol??'');
  const password=String(input.password??''),allBranches=input.sucursales==='todas';
  const branchIds=allBranches?[]:[...new Set(Array.isArray(input.sucursales)?input.sucursales.filter((id:unknown)=>typeof id==='string'):[])] as string[];
  const active=input.activo===true,pos=Number(input.comision?.pos??0),orders=Number(input.comision?.pedidos??0);
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||!name||name.length>160)return reply({error:'Completá nombre y correo válidos.'},400);
  if((!input.id||password)&& (password.length<6||new TextEncoder().encode(password).length>72))return reply({error:'Usá una contraseña de 6 a 72 caracteres.'},400);
  if(![pos,orders].every(value=>Number.isFinite(value)&&value>=0&&value<=100))return reply({error:'Las comisiones deben estar entre 0 y 100%.'},400);
  if(!allBranches&&!branchIds.length)return reply({error:'Asignale al menos una sucursal.'},400);
  if(!identity.allBranches&&(allBranches||branchIds.some(id=>!identity.branchIds.includes(id))))return reply({error:'No podés asignar sucursales fuera de tu alcance.'},403);
  const roleCheck=await admin.from('roles').select('id,acciones,modulos').eq('id',role).maybeSingle();if(roleCheck.error||!roleCheck.data)return reply({error:'El rol elegido no existe.'},400);
  if(identity.role!=='owner'&&(roleCheck.data.acciones.some((a:string)=>!identity.actions.includes(a))||roleCheck.data.modulos.some((m:string)=>!identity.modules.includes(m))))return reply({error:'No podés conceder permisos que no tenés.'},403);
  const branches=await admin.from('sucursales').select('id').eq('activa',true).in('id',branchIds);
  if(branches.error||(!allBranches&&branches.data?.length!==branchIds.length))return reply({error:'Revisá las sucursales asignadas.'},400);
  let id=input.id as string|undefined;
  let previous:any=null;
  if(id){
   if(!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id))return reply({error:'Usuario inválido.'},400);
   const existing=await admin.from('perfiles').select('*').eq('id',id).maybeSingle();if(existing.error||!existing.data)return reply({error:'El usuario no existe.'},404);previous=existing.data;
   if(!identity.allBranches){
    const assigned=await admin.from('usuario_sucursales').select('sucursal_id').eq('usuario_id',id);
    if(assigned.error||previous.todas_sucursales||assigned.data?.some((s:any)=>!identity.branchIds.includes(s.sucursal_id)))return reply({error:'No podés administrar una cuenta fuera de tus sucursales.'},403);
   }
   if(identity.role!=='owner'){
    const priorRole=await admin.from('roles').select('acciones,modulos').eq('id',previous.rol_id).maybeSingle();
    if(priorRole.error||!priorRole.data||priorRole.data.acciones.some((a:string)=>!identity.actions.includes(a))||priorRole.data.modulos.some((m:string)=>!identity.modules.includes(m)))return reply({error:'No podés administrar una cuenta con permisos superiores a los tuyos.'},403);
   }
   if(id===authenticated.data.user.id&&(!active||role!==previous.rol_id))return reply({error:'No podés desactivar tu cuenta ni cambiar tu propio rol.'},400);
   if(String(previous.email??'').toLowerCase()!==email){
    // R4 · cambio administrativo de correo: solo Dueño o Administrador general, nunca el propio, con motivo; queda auditado.
    if(identity.role!=='owner'&&identity.roleId!=='admin_general')return reply({error:'Solo el Dueño o el Administrador general pueden cambiar el correo de una cuenta.'},403);
    if(id===authenticated.data.user.id)return reply({error:'No podés cambiar tu propio correo desde acá.'},400);
    emailMotive=String(input.motivoCorreo??'').trim();
    if(emailMotive.length<10||emailMotive.length>500)return reply({error:'Indicá el motivo del cambio de correo (10 a 500 caracteres).'},400);
    const taken=await admin.from('perfiles').select('id').eq('email',email).neq('id',id).maybeSingle();
    if(taken.error)return reply({error:'No se pudo verificar el correo.'},500);
    if(taken.data)return reply({error:'Ese correo ya pertenece a otra cuenta.'},400);
    emailChange=true;
   }
  }
  if(identity.role!=='owner'&&(['dueno','admin_general'].includes(role)||['dueno','admin_general'].includes(previous?.rol_id)))return reply({error:'Solo el propietario administra cuentas con acceso completo.'},403);
  if(!id){
   const created=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name:name}});
   if(created.error)return reply({error:created.error.message},400);id=created.data.user.id;createdId=id;
  }
  if(emailChange){
   // Orden: Auth primero, auditoría después (si la auditoría falla se revierte), así el registro nunca afirma un cambio que no ocurrió.
   const changed=await admin.auth.admin.updateUserById(id,{email,email_confirm:true});
   if(changed.error)return reply({error:'No se pudo cambiar el correo: '+changed.error.message},400);
   emailApplied={id:id!,from:previous.email,to:email};
   const audit=await admin.from('auditoria').insert({tabla:'perfiles',registro:id,operacion:'UPDATE',usuario_id:authenticated.data.user.id,antes:{email:previous.email},despues:{email,motivo:emailMotive},accion:'usuario.email'});
   if(audit.error)throw new Error('No se pudo registrar la auditoría del cambio de correo; el cambio se revirtió.');
  }
  const profile=await admin.rpc('save_business_user_with_driver',{actor_user_id:authenticated.data.user.id,target_user_id:id,user_email:email,user_name:name,role_id:role,all_branches:allBranches,branch_ids:branchIds,is_active:active,commission_pos:pos,commission_orders:orders,driver_employee_id:role==='chofer'?String(input.choferId??''):null});
  if(profile.error)throw new Error(profile.error.message);
  if(previous){
   const updated=await admin.auth.admin.updateUserById(id,{...(password?{password}:{}),user_metadata:{full_name:name},ban_duration:active?'none':'876000h'});
   if(updated.error)return reply({error:'El perfil se guardó, pero no se pudo actualizar la contraseña o el estado de acceso: '+updated.error.message},500);
  }
  // Cierre de sesiones tras el cambio de correo: se reutiliza business_archive_user (archivar y reactivar enseguida) con la sesión de quien llama,
  // que borra las sesiones de Auth. Si falla, el correo ya cambió y se avisa (no se deshace). Los tokens de acceso ya emitidos vencen solos (≤1 h).
  if(emailChange&&previous.activo!==false&&active){
   const out=await caller.rpc('business_archive_user',{target:id,reason:'Cambio de correo: cierre de las sesiones abiertas',archive:true});
   if(out.error)warning='El correo se cambió, pero no se pudieron cerrar las sesiones abiertas: '+out.error.message;
   else{const back=await caller.rpc('business_archive_user',{target:id,reason:'Cambio de correo: reactivación inmediata',archive:false});
    if(back.error)warning='ATENCIÓN: la cuenta quedó archivada al cerrar sus sesiones; reactivala desde Usuarios ('+back.error.message+').';}
  }
  // 21/12/2026 · El Dueño puede consultar la contraseña: se guarda cifrada en Vault (migración contrasenas_visibles_dueno).
  if(password){
   const stored=await admin.rpc('business_store_user_password',{target_user_id:id,user_password:password});
   if(stored.error)warning=(warning?warning+' ':'')+'La contraseña se asignó, pero no se pudo guardar para consultarla después: '+stored.error.message;
  }
  createdId=null;return reply(warning?{id,advertencia:warning}:{id});
 }catch(error){
  if(createdId)await admin.auth.admin.deleteUser(createdId);
  let revertFailed=false;
  if(emailApplied){
   const back=await admin.auth.admin.updateUserById(emailApplied.id,{email:emailApplied.from,email_confirm:true});
   revertFailed=!!back.error;
   await admin.from('auditoria').insert({tabla:'perfiles',registro:emailApplied.id,operacion:'UPDATE',usuario_id:authenticated.data.user.id,antes:{email:emailApplied.to},despues:{email:emailApplied.from},accion:revertFailed?'usuario.email.reversion_fallida':'usuario.email.revertido'});
  }
  const message=error instanceof Error?error.message:'No se pudo guardar la cuenta.';
  return reply({error:message+(revertFailed?' ATENCIÓN: no se pudo restaurar el correo anterior en Auth; revisá la cuenta manualmente.':'')},revertFailed?500:400);
 }
});
