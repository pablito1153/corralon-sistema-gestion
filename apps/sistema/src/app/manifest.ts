import type {MetadataRoute} from 'next';

/* PWA del sistema interno (no del catálogo público): se instala en el celular o la PC del negocio. */
export default function manifest():MetadataRoute.Manifest{
  return {
    id:'/',
    name:'Corralón Don Peuser · Sistema',
    short_name:'Don Peuser',
    description:'Gestión del corralón: ventas, caja, despacho, cheques, proveedores y personal.',
    lang:'es-AR',
    start_url:'/',
    scope:'/',
    display:'standalone',
    orientation:'any',
    background_color:'#252920',
    theme_color:'#f4bd19',
    categories:['business','productivity'],
    icons:[
      {src:'/icons/icon-192.png',sizes:'192x192',type:'image/png',purpose:'any'},
      {src:'/icons/icon-512.png',sizes:'512x512',type:'image/png',purpose:'any'},
      {src:'/icons/icon-maskable-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'}
    ]
  };
}
