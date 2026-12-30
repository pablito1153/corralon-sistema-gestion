import type {Metadata} from 'next';
import {Suspense} from 'react';
import {ProductListing} from '../../components/product-listing';
export const metadata:Metadata={title:'Materiales para tu obra',description:'Cementos, ladrillos, áridos, hierros y terminaciones. Elegí tus materiales y armá tu lista para pedir un presupuesto a Don Peuser.'};
export default function Page(){return <Suspense fallback={<main id="main" className="page-loading">Preparando los materiales…</main>}><ProductListing/></Suspense>;}
