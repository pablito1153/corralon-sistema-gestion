import {BusinessSession} from '../components/business-session';
import {PwaRegister} from '../components/pwa';
import type {Metadata,Viewport} from 'next';
import {Inter,Oswald} from 'next/font/google';
import './globals.css';
import './print.css';
/* Tipografías servidas desde el propio sistema (sin pedidos a Google): Inter para la interfaz y los datos;
   Oswald, la condensada de la marca, solo para los títulos principales. */
const inter=Inter({subsets:['latin'],variable:'--font-ui',display:'swap'});
const oswald=Oswald({subsets:['latin'],weight:['500','600','700'],variable:'--font-oswald',display:'swap'});
export const metadata:Metadata={title:"Corralón Don Peuser · Sistema",description:'Materiales para la construcción · Corralón Don Peuser',applicationName:'Don Peuser',appleWebApp:{capable:true,title:'Don Peuser',statusBarStyle:'default'},icons:{apple:'/icons/apple-touch-icon.png'},formatDetection:{telephone:false}};
export const viewport:Viewport={themeColor:[{media:'(prefers-color-scheme: light)',color:'#f4bd19'},{media:'(prefers-color-scheme: dark)',color:'#252920'}],width:'device-width',initialScale:1,viewportFit:'cover'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="es-AR" className={inter.variable+' '+oswald.variable} suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:"try{var t=localStorage.getItem('peuser_tema');if(!t)t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.setAttribute('data-theme',t);}catch(e){document.documentElement.setAttribute('data-theme','light');}"}}/></head><body><PwaRegister/><BusinessSession>{children}</BusinessSession></body></html>;}
