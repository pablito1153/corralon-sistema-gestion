export function supplierMessage(state:any,oc:any):string{
 if(!oc||oc.estado==='cancelada'||oc.estado==='recibida'||oc.reemplazadaPor)throw new Error('Esta orden no está pendiente de avisar al proveedor.');
 const branch=state.sucursales?.find((s:any)=>s.id===oc.sucursal),business=(typeof state.configuracion?.empresa==='string'?state.configuracion.empresa:state.configuracion?.empresa?.nombre)||'Corralón Peuser';
 return ['Hola, necesitamos solicitar los siguientes artículos para '+business+'.','Orden de compra OC-'+oc.numero,...(oc.items||[]).map((i:any)=>'- '+i.nombre+' (código '+i.codigo+'): '+Number(i.cantidad).toLocaleString('es-AR',{useGrouping:true,minimumFractionDigits:0,maximumFractionDigits:2})+' '+(state.productos?.find((p:any)=>p.codigo===i.codigo)?.unidad||'unidad(es)')), 'Sucursal de recepción: '+(branch?.nombre||oc.sucursal)+(branch?.direccion?' · '+branch.direccion:''),'Por favor confirmar disponibilidad y fecha estimada de entrega.'].join('\n');
}
export function supplierWhatsapp(phone:any,message:string):string{
 const raw=String(phone||'').trim();let digits=raw.replace(/\D/g,'');if(raw.startsWith('00'))digits=digits.slice(2);
 if(!/^\d{10,15}$/.test(digits)||/^0/.test(digits)||(!/^(\+|00)/.test(raw)&&!(digits.startsWith('54')&&digits.length>=12)))throw new Error('Completá el teléfono del proveedor con código de país y área (ej.: 549…).');
 return 'https://wa.me/'+digits+'?text='+encodeURIComponent(message);
}
