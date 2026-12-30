'use client';
import {createContext,useContext,useEffect,useState,type ReactNode,type FormEvent} from 'react';
import {getSupabase} from '@peuser/shared/supabase';
import type {BusinessIdentity} from '@peuser/shared/types';
import {logoSvg} from '@peuser/shared/brand-logo';
import {loginEmail,isUsernameAccount} from '@peuser/shared/account-name';
const LOGIN_LOGO=logoSvg('business-logo');
const SETUP_LOGO=logoSvg('business-setup-logo',{compact:true});

const IdentityContext=createContext<BusinessIdentity|null>(null);
export function useBusinessIdentity(){const identity=useContext(IdentityContext);if(!identity)throw new Error('Iniciá sesión para abrir el sistema.');return identity;}

export function BusinessSession({children}:{children:ReactNode}){
 const [recovering,setRecovering]=useState(false),[identity,setIdentity]=useState<BusinessIdentity|null>(null),[checking,setChecking]=useState(true),[error,setError]=useState(''),[hasStoredSession,setHasStoredSession]=useState(false);
 async function verify(){
  const client=getSupabase();if(!client){setChecking(false);setError('No está configurada la conexión del sistema.');return;}
  try{
   const session=await client.auth.getSession();if(session.error)throw session.error;
   if(!session.data.session){setIdentity(null);return;}
   const result=await client.rpc('get_business_identity');if(result.error)throw result.error;
   /* Supabase repite SIGNED_IN cada vez que se vuelve a la pestaña. Si la identidad es la misma se conserva el objeto,
      porque un objeto nuevo remonta todo el sistema y se pierde lo que se estaba haciendo. */
   const next=result.data as unknown as BusinessIdentity;
   setIdentity(previous=>previous&&JSON.stringify(previous)===JSON.stringify(next)?previous:next);setError('');
  }catch(error){setError(error instanceof Error?error.message:'No se pudo verificar tu acceso.');setIdentity(null);}
  finally{setChecking(false);}
 }
 useEffect(()=>{
  let active=true;
  // Con una sesión guardada no se muestra el formulario de ingreso mientras se la verifica.
  try{setHasStoredSession(Object.keys(localStorage).some(key=>/^sb-.+-auth-token$/.test(key)));}catch{/* sin almacenamiento local */}
  void verify();const client=getSupabase();
  const subscription=client?.auth.onAuthStateChange((event)=>{
   if(!active)return;if(event==='PASSWORD_RECOVERY')setRecovering(true);if(event==='SIGNED_OUT'){setIdentity(null);setError('');setChecking(false);}
   if(event==='SIGNED_IN'||event==='USER_UPDATED')setTimeout(()=>{if(active)void verify();},0);
  }).data.subscription;
  return()=>{active=false;subscription?.unsubscribe();};
 },[]);
 if(recovering)return <RecoveryScreen onDone={()=>{setRecovering(false);void verify();}}/>;
 if(!identity&&checking&&hasStoredSession)return <main className="business-setup" aria-busy="true"><section><div dangerouslySetInnerHTML={{__html:SETUP_LOGO}}/><p role="status">Verificando tu sesión…</p></section></main>;
 if(!identity)return <LoginScreen checking={checking} error={error} onSignedIn={verify}/>;
 return <IdentityContext.Provider value={identity}>{!identity.businessConfigured?<BusinessSetup onSaved={verify}/>:identity.branchCount===0&&identity.role!=='owner'?<main className="business-setup"><section><h1>Sin sucursal asignada</h1><p>Pedile al propietario que te asigne una sucursal activa para comenzar a operar.</p><button className="business-signout-link" onClick={()=>void getSupabase()?.auth.signOut({scope:'local'})}>Cerrar sesión</button></section></main>:children}</IdentityContext.Provider>;
}

export function LoginScreen({checking=false,error='',onSignedIn}:{checking?:boolean;error?:string;onSignedIn:()=>Promise<void>}){
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[showPassword,setShowPassword]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[recover,setRecover]=useState(false),[sent,setSent]=useState(false);
 async function sendRecovery(event:FormEvent){event.preventDefault();setBusy(true);setMessage('');try{
  // Las cuentas con nombre de usuario no tienen correo: la clave nueva la asigna el Dueño o el Administrador general.
  if(!email.includes('@')||isUsernameAccount(email))throw new Error('Si ingresás con nombre de usuario, tu cuenta no tiene correo: pedile al Dueño que te asigne una contraseña nueva.');
  const client=getSupabase();if(!client)throw new Error('No está configurada la conexión del sistema.');
  const result=await client.auth.resetPasswordForEmail(email.trim(),{redirectTo:window.location.origin+'/'});
  if(result.error)throw new Error(result.error.status===429?'Esperá un momento antes de pedir otro correo.':'No se pudo enviar el correo. Probá de nuevo en unos minutos.');
  setSent(true);
 }catch(error){setMessage(error instanceof Error?error.message:'No se pudo enviar el correo.');}finally{setBusy(false);}}
 async function submit(event:FormEvent){event.preventDefault();setBusy(true);setMessage('');try{
  const client=getSupabase();if(!client)throw new Error('No está configurada la conexión del sistema.');
  const result=await client.auth.signInWithPassword({email:loginEmail(email),password});
  if(result.error)throw new Error(result.error.message==='Invalid login credentials'?'Usuario o contraseña incorrectos.':result.error.message);
  await onSignedIn();
 }catch(error){setMessage(error instanceof Error?error.message:'No se pudo ingresar.');}finally{setBusy(false);}}
 if(recover)return <main className="business-login"><section className="business-login-brand" aria-hidden="true"><div className="business-wordmark" dangerouslySetInnerHTML={{__html:LOGIN_LOGO}}/></section><section className="business-login-panel"><div className="business-login-form"><div className="business-login-eyebrow">DON PEUSER / SISTEMA</div><h1>Recuperar contraseña</h1>{sent?<p className="business-login-intro" role="status">Si el correo está registrado, en unos minutos te llega un enlace para elegir una contraseña nueva. Revisá también la carpeta de spam.</p>:<><p className="business-login-intro">Escribí tu correo y te enviamos un enlace para elegir una contraseña nueva. Si ingresás con nombre de usuario, pedile al Dueño que te asigne una contraseña nueva.</p><form onSubmit={sendRecovery}><label htmlFor="auth-recover-email">Correo electrónico</label><input id="auth-recover-email" type="email" required autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} placeholder="tu@correo.com"/>{message&&<p role="alert" className="business-auth-error">{message}</p>}<button className="business-auth-submit" disabled={busy}>{busy?'Enviando…':'Enviar enlace'}<span aria-hidden="true">↗</span></button></form></>}<button type="button" className="business-signout-link" onClick={()=>{setRecover(false);setSent(false);setMessage('');}}>Volver a ingresar</button></div></section></main>;
 return <main className="business-login"><section className="business-login-brand" aria-hidden="true"><div className="business-wordmark" dangerouslySetInnerHTML={{__html:LOGIN_LOGO}}/><div className="business-login-motto">Todo empieza<br/>con una buena base<span>.</span></div><p>GESTIÓN · INVENTARIO · VENTAS</p></section><section className="business-login-panel"><div className="business-login-form"><div className="business-login-eyebrow">DON PEUSER / SISTEMA</div><h1>Bienvenido.</h1><p className="business-login-intro">Ingresá con tu cuenta para comenzar a trabajar.</p><form onSubmit={submit}><label htmlFor="auth-email">Usuario o correo</label><input id="auth-email" type="text" required autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={email} onChange={e=>setEmail(e.target.value)} placeholder="Tu usuario"/><label htmlFor="auth-password">Contraseña</label><div className="business-password"><input id="auth-password" type={showPassword?'text':'password'} required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Tu contraseña"/><button type="button" onClick={()=>setShowPassword(value=>!value)} aria-label={showPassword?'Ocultar contraseña':'Mostrar contraseña'}>{showPassword?'Ocultar':'Mostrar'}</button></div>{(message||error)&&<p role="alert" className="business-auth-error">{message||error}</p>}<button className="business-auth-submit" disabled={busy||checking}>{busy?'Ingresando…':checking?'Verificando sesión…':'Ingresar al sistema'}<span aria-hidden="true">↗</span></button><button type="button" className="business-signout-link" onClick={()=>{setRecover(true);setMessage('');}}>¿Olvidaste tu contraseña?</button></form><p className="business-login-footer">Acceso exclusivo para el equipo de Don Peuser.<br/><a className="business-credit" href="https://trioni.net" target="_blank" rel="noopener noreferrer">Desarrollado por <b>Trioni</b></a></p></div></section></main>;
}

function BusinessSetup({onSaved}:{onSaved:()=>Promise<void>}){
 const identity=useBusinessIdentity();const [name,setName]=useState('Corralón Don Peuser'),[branch,setBranch]=useState(''),[address,setAddress]=useState(''),[phone,setPhone]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(event:FormEvent){event.preventDefault();setBusy(true);setError('');try{
  const result=await getSupabase()!.rpc('initialize_business',{company_name:name.trim(),branch_name:branch.trim(),branch_address:address.trim(),branch_phone:phone.trim()});if(result.error)throw result.error;await onSaved();
 }catch(error){setError(error instanceof Error?error.message:'No se pudo guardar la configuración.');}finally{setBusy(false);}}
 return <main className="business-setup"><section><div dangerouslySetInnerHTML={{__html:SETUP_LOGO}}/><div className="business-login-eyebrow">PRIMER INGRESO</div><h1>Configuremos tu negocio.</h1><p>La base está vacía. Cargá tu primera sucursal para comenzar con tus productos y operaciones reales.</p>{identity.role==='owner'?<form onSubmit={submit}><label>Nombre de la empresa<input required maxLength={160} value={name} onChange={e=>setName(e.target.value)}/></label><label>Nombre de la sucursal<input required maxLength={160} placeholder="Nombre de tu sucursal" value={branch} onChange={e=>setBranch(e.target.value)}/></label><label>Dirección<input required maxLength={300} value={address} onChange={e=>setAddress(e.target.value)}/></label><label>Teléfono<input maxLength={80} value={phone} onChange={e=>setPhone(e.target.value)}/></label>{error&&<p role="alert" className="business-auth-error">{error}</p>}<button disabled={busy} className="business-auth-submit">{busy?'Guardando…':'Crear sucursal y comenzar'}<span aria-hidden="true">↗</span></button></form>:<p>El propietario debe configurar la primera sucursal para habilitar la operación.</p>}<button className="business-signout-link" onClick={()=>void getSupabase()?.auth.signOut({scope:'local'})}>Cerrar sesión</button></section></main>;
}

/** Pantalla a la que llega quien abre el enlace del correo de recuperación: ya tiene una sesión temporal y solo falta elegir la clave. */
function RecoveryScreen({onDone}:{onDone:()=>void}){
 const [password,setPassword]=useState(''),[repeat,setRepeat]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function submit(event:FormEvent){event.preventDefault();setMessage('');
  if(password.length<8){setMessage('La contraseña tiene que tener al menos 8 caracteres.');return;}
  if(password!==repeat){setMessage('Las dos contraseñas no coinciden.');return;}
  setBusy(true);try{
   const client=getSupabase();if(!client)throw new Error('No está configurada la conexión del sistema.');
   const result=await client.auth.updateUser({password});if(result.error)throw new Error(result.error.message);
   onDone();
  }catch(error){setMessage(error instanceof Error?error.message:'No se pudo cambiar la contraseña.');}finally{setBusy(false);}}
 return <main className="business-login"><section className="business-login-brand" aria-hidden="true"><div className="business-wordmark" dangerouslySetInnerHTML={{__html:LOGIN_LOGO}}/></section><section className="business-login-panel"><div className="business-login-form"><div className="business-login-eyebrow">DON PEUSER / SISTEMA</div><h1>Nueva contraseña</h1><p className="business-login-intro">Elegí la contraseña con la que vas a ingresar de ahora en más.</p><form onSubmit={submit}><label htmlFor="auth-new-password">Contraseña nueva</label><input id="auth-new-password" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/><label htmlFor="auth-new-repeat">Repetila</label><input id="auth-new-repeat" type="password" required minLength={8} autoComplete="new-password" value={repeat} onChange={e=>setRepeat(e.target.value)}/>{message&&<p role="alert" className="business-auth-error">{message}</p>}<button className="business-auth-submit" disabled={busy}>{busy?'Guardando…':'Guardar y entrar'}<span aria-hidden="true">↗</span></button></form></div></section></main>;
}
