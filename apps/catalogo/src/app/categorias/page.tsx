import type {Metadata} from 'next';
import {CategoryDirectory} from '../../components/category-directory';
export const metadata:Metadata={title:'Rubros y categorías',description:'Explorá materiales por rubro: cementos, ladrillos, áridos, hierros, construcción en seco, adhesivos, impermeabilización, pinturas y herramientas.'};
export default function Page(){return <CategoryDirectory/>;}
