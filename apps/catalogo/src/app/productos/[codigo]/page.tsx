import type {Metadata} from 'next';
import {ProductDetail} from '../../../components/product-detail';
import {loadPublicCatalog} from '../../../lib/server-catalog';
export async function generateMetadata({params}:{params:Promise<{codigo:string}>}):Promise<Metadata>{const {codigo}=await params;const data=await loadPublicCatalog().catch(()=>null);const product=data?.products.find(p=>p.codigo===codigo);return {title:product?.nombre??'Material de construcción',description:product?.descripcion??'Consultá precio y disponibilidad de este material en Don Peuser.',robots:product?undefined:{index:false,follow:true}};}
export default async function Page({params}:{params:Promise<{codigo:string}>}){const {codigo}=await params;return <ProductDetail code={codigo}/>;}
