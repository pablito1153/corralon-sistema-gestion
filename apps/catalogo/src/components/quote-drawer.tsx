'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {useCatalog} from './catalog-context';
import {Dialog} from './dialog';
import {Icon} from './icons';
import {MaterialArt} from './material-art';
import {materialCategory} from '../lib/material-category';
import {InquiryForm} from './inquiry-form';
import {quoteText} from '../lib/catalog';
function QuoteQuantity({quantity,onCommit,label}:{quantity:number;onCommit:(quantity:number)=>void;label:string}){const [draft,setDraft]=useState(String(quantity));useEffect(()=>setDraft(String(quantity)),[quantity]);return <input aria-label={label} type="number" min="0.01" step="any" max="100000" value={draft} onChange={e=>{setDraft(e.target.value);const value=Number(e.target.value);if(Number.isFinite(value)&&value>0&&value<=100000)onCommit(value);}} onBlur={()=>{const value=Number(draft);if(!Number.isFinite(value)||value<=0||value>100000)setDraft(String(quantity));}}/>;}
export function QuoteDrawer(){
 const {quote,products,categories,quoteOpen,closeQuote,setQuantity,removeItem,clearQuote,whatsappUrl,contact:CONTACT}=useCatalog();
 const message=quoteText(quote,products);
 return <Dialog open={quoteOpen} onClose={closeQuote} title="Mi lista de materiales" className="quote-drawer"><div className="drawer-body"><h2>Empecemos<br/>tu próxima obra<span>.</span></h2><p className="muted">Armá tu lista. Nosotros te ayudamos con precios, disponibilidad y entrega.</p>{quote.length?<><div className="quote-items">{quote.map(item=>{const p=products.find(p=>p.codigo===item.codigo);return <div className="quote-item" key={item.codigo}><div className="quote-item-art"><MaterialArt category={materialCategory(p?.categoria??'',categories)} compact/></div><div className="quote-item-info"><strong>{p?.nombre??item.codigo}</strong><small>{p?.unidad??'Material'} · Cód. {item.codigo}</small><label className="quantity-small">Cantidad<QuoteQuantity label={'Cantidad de '+(p?.nombre??item.codigo)} quantity={item.cantidad} onCommit={value=>setQuantity(item.codigo,value)}/></label></div><button className="icon-button" aria-label={'Quitar '+(p?.nombre??item.codigo)} onClick={()=>removeItem(item.codigo)}><Icon name="close"/></button></div>;})}</div><a className="button button-yellow button-wide" href={whatsappUrl('Hola, quiero consultar por estos materiales:\n\n'+message)} target="_blank" rel="noopener noreferrer"><Icon name="whatsapp"/> Consultar por WhatsApp <Icon name="upRight"/></a><div className="divider-label"><span>o dejános tu consulta acá</span></div></>:<div className="quote-empty"><Icon name="bag"/><p>Tu lista todavía está vacía.</p><Link href="/productos" className="text-button" onClick={closeQuote}>Explorar materiales <Icon name="arrow"/></Link></div>}<InquiryForm origin={quote.length?'producto':'contacto'} context={message} compact onSuccess={clearQuote}/></div></Dialog>;
}
