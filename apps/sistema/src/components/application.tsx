'use client';
import {useEffect,useState} from 'react';
import {Shell} from './shell';
import {SyncStatusIndicator} from './sync-status';
import {startClientRuntime} from '@peuser/shared/client-runtime';
import {useBusinessIdentity} from './business-session';
export function Application(){
 const identity=useBusinessIdentity();const [error,setError]=useState('');
 useEffect(()=>startClientRuntime('system',async()=>{const runtime=await import('../engine/runtime');return runtime.mountSystem(identity);},error=>setError(error instanceof Error?error.message:'No se pudo iniciar el sistema.')),[identity]);
 return <><Shell/><SyncStatusIndicator/>{error&&<div role="alert" className="business-runtime-error"><strong>No se pudo cargar el sistema</strong><p>{error}</p><button onClick={()=>location.reload()}>Reintentar</button></div>}</>;
}
