'use client';
import {useEffect,useRef,type ReactNode} from 'react';
import {Icon} from './icons';
export function Dialog({open,onClose,title,children,className=''}:{open:boolean;onClose:()=>void;title:string;children:ReactNode;className?:string}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const dialog=ref.current;if(!dialog||!open)return;const previous=document.activeElement as HTMLElement|null;dialog.showModal();const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{dialog.close();document.body.style.overflow=old;if(previous?.isConnected)previous.focus();};},[open]);
 return <dialog ref={ref} className={'peuser-dialog '+className} aria-label={title} onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget){const box=e.currentTarget.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)onClose();}}}><div className="dialog-heading"><span className="eyebrow">{title}</span><button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar"><Icon name="close"/></button></div>{children}</dialog>;
}
