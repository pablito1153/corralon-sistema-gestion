import type {Metadata,Viewport} from 'next';
import {CatalogProvider} from '../components/catalog-context';
import {Header,Footer,SiteOverlays} from '../components/site-chrome';
import {Analytics} from '@vercel/analytics/next';
import './globals.css';
import {loadPublicCatalog} from '../lib/server-catalog';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:{default:'Don Peuser · Materiales para construir tu sueño',template:'%s · Don Peuser'},description:'Materiales para la construcción en Villa Ojo de Agua, Santiago del Estero. Explorá el catálogo, calculá tus materiales y pedinos un presupuesto.',robots:{index:true,follow:true},openGraph:{title:'Don Peuser · Tu obra. Nuestro compromiso.',description:'Del primer ladrillo a la última terminación. Encontrá los materiales para tu próxima obra.',locale:'es_AR',type:'website'},icons:{icon:'/favicon.svg'}};
export const viewport:Viewport={themeColor:'#f4bd19'};
export default async function Layout({children}:{children:React.ReactNode}){const initialCatalog=await loadPublicCatalog().catch(()=>null);const configured=!!process.env.NEXT_PUBLIC_SUPABASE_URL;return <html lang="es-AR" data-scroll-behavior="smooth"><head><link rel="preconnect" href="https://fonts.googleapis.com"/><link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous"/><link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Oswald:wght@400;500;600;700&display=swap" rel="stylesheet"/></head><body id="top"><CatalogProvider initialCatalog={initialCatalog} configured={configured}><Header/>{children}<Footer/><SiteOverlays/></CatalogProvider><Analytics/></body></html>;}
