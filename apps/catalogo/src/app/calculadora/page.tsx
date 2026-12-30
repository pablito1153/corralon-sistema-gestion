import type {Metadata} from 'next';
import {Calculator} from '../../components/calculator';
export const metadata:Metadata={title:'Calculadora de materiales',description:'Estimá cemento, áridos, ladrillos, revestimientos y pintura para tu obra. Una referencia práctica para armar tu próximo presupuesto.'};
export default function Page(){return <Calculator/>;}
