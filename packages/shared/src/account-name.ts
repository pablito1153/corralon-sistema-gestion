/** Cuentas sin correo: Supabase Auth exige un correo, así que el nombre de usuario se guarda como «usuario@USERNAME_DOMAIN».
    Ese dominio no recibe correo y la cuenta se crea confirmada, así que nunca se envía nada. Las cuentas viejas siguen con su correo real. */
export const USERNAME_DOMAIN='usuarios.corralondonpeuser.com.ar';
export const USERNAME_PATTERN=/^[a-z0-9][a-z0-9._-]{2,39}$/;
export const normalizeUsername=(value:string):string=>String(value??'').trim().toLowerCase();
/** Lo que se escribe para ingresar (usuario o correo) → correo de Auth. */
export function loginEmail(value:string):string{const v=normalizeUsername(value);return !v||v.includes('@')?v:v+'@'+USERNAME_DOMAIN;}
export const isUsernameAccount=(email:string):boolean=>normalizeUsername(email).endsWith('@'+USERNAME_DOMAIN);
/** Lo que se muestra: el nombre de usuario de las cuentas sin correo, o el correo de las anteriores. */
export function accountLabel(email:string):string{const v=normalizeUsername(email);return isUsernameAccount(v)?v.slice(0,-(USERNAME_DOMAIN.length+1)):v;}
/** Valida lo escrito en el formulario de usuarios: un nombre de usuario (o un correo, solo para cuentas que ya lo tenían). */
export function accessError(value:string,{allowEmail=false}:{allowEmail?:boolean}={}):string{
 const v=normalizeUsername(value);if(!v)return 'Escribí el nombre de usuario.';
 if(v.includes('@')){
  if(!allowEmail)return 'Usá un nombre de usuario, sin correo (por ejemplo maria.lopez).';
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)?'':'El correo no es válido.';
 }
 return USERNAME_PATTERN.test(v)?'':'El usuario lleva de 3 a 40 caracteres: letras sin acentos, números, punto, guion o guion bajo, sin espacios.';
}
