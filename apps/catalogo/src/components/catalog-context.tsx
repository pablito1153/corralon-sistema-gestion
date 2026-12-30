'use client';
import {createContext,useContext,useEffect,useState,type ReactNode} from 'react';
import {fetchCatalog,type CatalogData} from '@peuser/shared/catalog';
import type {CatalogProduct,CatalogCategory,CatalogBranch,CatalogBusiness} from '@peuser/shared/types';
import {whatsappUrl as contactUrl,parseQuote,QUOTE_KEY,type QuoteItem} from '../lib/catalog';
interface CatalogContextValue{contact:{phone:string;email:string;location:string};whatsappUrl:(message:string)=>string;products:CatalogProduct[];categories:CatalogCategory[];branches:CatalogBranch[];business?:CatalogBusiness|null;loading:boolean;source:'unavailable'|'supabase';quote:QuoteItem[];quoteOpen:boolean;openQuote:()=>void;closeQuote:()=>void;addItem:(codigo:string,cantidad?:number)=>void;setQuantity:(codigo:string,cantidad:number)=>void;removeItem:(codigo:string)=>void;clearQuote:()=>void;notify:(message:string)=>void}
const CatalogContext=createContext<CatalogContextValue|null>(null);
export function CatalogProvider({children,initialCatalog,configured=false}:{children:ReactNode;initialCatalog?:CatalogData|null;configured?:boolean}){
 const [catalog,setCatalog]=useState<CatalogData>(initialCatalog??{products:[],categories:[],branches:[]});
 const [loading,setLoading]=useState(!initialCatalog),[source,setSource]=useState<'unavailable'|'supabase'>(initialCatalog?'supabase':'unavailable');
 const [unavailable,setUnavailable]=useState(configured&&!initialCatalog);
 const [quote,setQuote]=useState<QuoteItem[]>([]),[hydrated,setHydrated]=useState(false),[quoteOpen,setQuoteOpen]=useState(false),[notice,setNotice]=useState('');
 useEffect(()=>{
  let alive=true,running=false;
  async function refresh(initial=false){if(running||(!initial&&document.visibilityState==='hidden'))return;running=true;try{
   const data=await fetchCatalog();if(!alive)return;
   if(data){setCatalog(data);setSource('supabase');setUnavailable(false);}
  }catch{if(alive)setUnavailable(true);}finally{running=false;if(alive)setLoading(false);}}
  void refresh(true);const id=setInterval(()=>void refresh(),15000);
  const focus=()=>void refresh();window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
  return()=>{alive=false;clearInterval(id);window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);};
 },[]);
 useEffect(()=>{try{setQuote(parseQuote(localStorage.getItem(QUOTE_KEY)));}catch{}setHydrated(true);const listener=(event:StorageEvent)=>{if(event.key===QUOTE_KEY)setQuote(parseQuote(event.newValue));};window.addEventListener('storage',listener);return()=>window.removeEventListener('storage',listener);},[]);
 useEffect(()=>{if(hydrated)try{localStorage.setItem(QUOTE_KEY,JSON.stringify(quote));}catch{}},[quote,hydrated]);
 useEffect(()=>{if(!notice)return;const id=setTimeout(()=>setNotice(''),2800);return()=>clearTimeout(id);},[notice]);
 useEffect(()=>{if(source==='supabase')setQuote(items=>items.filter(item=>catalog.products.some(product=>product.codigo===item.codigo&&product.visible)));},[catalog.products,source]);
 function addItem(codigo:string,cantidad=1){if(!Number.isFinite(cantidad)||cantidad<=0||!catalog.products.some(p=>p.codigo===codigo&&p.visible))return;setQuote(items=>{const found=items.find(i=>i.codigo===codigo);return found?items.map(i=>i.codigo===codigo?{...i,cantidad:Math.min(100000,Math.round((i.cantidad+cantidad)*100)/100)}:i):items.length<100?[...items,{codigo,cantidad:Math.min(100000,cantidad)}]:items;});setNotice('Material agregado a tu lista.');}
 function setQuantity(codigo:string,cantidad:number){if(!Number.isFinite(cantidad)||cantidad<=0||cantidad>100000)return;setQuote(items=>items.map(i=>i.codigo===codigo?{...i,cantidad}:i));}
 return <CatalogContext.Provider value={{...catalog,contact:{phone:catalog.business?.telefono??'',email:catalog.business?.email??'',location:catalog.branches[0]?.localidad||catalog.business?.direccion||'Materiales para tu obra'},whatsappUrl:message=>contactUrl(message,catalog.business?.whatsapp||catalog.business?.telefono||''),loading,source,quote,quoteOpen,openQuote:()=>setQuoteOpen(true),closeQuote:()=>setQuoteOpen(false),addItem,setQuantity,removeItem:codigo=>setQuote(items=>items.filter(i=>i.codigo!==codigo)),clearQuote:()=>setQuote([]),notify:setNotice}}>{unavailable&&<p role="status" style={{margin:0,padding:'12px 24px',background:'#fff2c6',textAlign:'center',fontSize:13}}>No pudimos actualizar los materiales. Reintentamos la conexión automáticamente.</p>}{children}<div className={'catalog-toast '+(notice?'is-visible':'')} role="status" aria-live="polite">{notice}</div></CatalogContext.Provider>;
}
export function useCatalog(){const value=useContext(CatalogContext);if(!value)throw new Error('El catálogo debe estar dentro de CatalogProvider.');return value;}
