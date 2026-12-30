'use client';
import { useEffect, useState } from 'react';
import { watchSync } from '@peuser/shared/persistence';
import type { SyncStatus } from '@peuser/shared/types';
import {getSupabase} from '@peuser/shared/supabase';
import {businessSnapshot} from '@peuser/shared/persistence';
export function SyncStatusIndicator() {
  const [status,setStatus] = useState<SyncStatus>({state:'loading',message:'Conectando con Supabase…'});
  const [online,setOnline]=useState(true);
  useEffect(()=>watchSync(setStatus),[]);
  // Sin internet no se puede confirmar nada: se avisa en grande para que nadie cierre la pestaña con operaciones sin guardar.
  useEffect(()=>{
   const update=()=>setOnline(navigator.onLine);update();
   window.addEventListener('online',update);window.addEventListener('offline',update);
   return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};
  },[]);
  async function downloadBackup(){
   const session=await getSupabase()?.auth.getSession();const id=session?.data.session?.user.id;if(!id)return;
   const raw=localStorage.getItem('peuser_pending_'+id);if(!raw)return;
   const url=URL.createObjectURL(new Blob([JSON.stringify(businessSnapshot(JSON.parse(raw)),null,2)],{type:'application/json'}));
   const link=document.createElement('a');link.href=url;link.download='peuser-copia-local-'+new Date().toISOString().slice(0,10)+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const banner=!online&&<div role="alert" className="fixed left-1/2 top-2 z-[700] w-[min(92vw,560px)] -translate-x-1/2 rounded border border-amber-400 bg-amber-50 px-3 py-2 text-center text-[13px] font-medium text-amber-900 shadow">Sin conexión a internet. Lo que cargues <b>no se guarda</b> hasta que vuelva la conexión: no cierres ni recargues esta pestaña. Se reintenta solo al reconectar.</div>;
  return <>{banner}<div role="status" title={status.message} className={'sync-chip fixed bottom-2 left-2 z-[600] max-w-[240px] rounded border px-2 py-1 text-[10px] shadow-sm '+(status.state==='error'||status.state==='conflict'?'border-red-300 bg-red-50 text-red-800':'border-neutral-300 bg-white text-neutral-600')}><span aria-hidden="true">{status.state==='saved'?'●':status.state==='saving'?'◌':'○'}</span> {status.message}{status.state==='error'&&<button className="ml-2 underline" onClick={()=>window.dispatchEvent(new Event('peuser:sync-retry'))}>Reintentar</button>}{status.state==='conflict'&&<><button className="ml-2 underline" onClick={()=>void downloadBackup()}>Descargar copia</button><button className="ml-2 underline" onClick={()=>location.reload()}>Recargar</button></>}</div></>;
}
