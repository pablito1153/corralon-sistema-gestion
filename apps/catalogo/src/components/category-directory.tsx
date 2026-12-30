'use client';
import Link from 'next/link';
import {useCatalog} from './catalog-context';
import {MaterialArt} from './material-art';
import {materialCategory} from '../lib/material-category';
import {Icon} from './icons';
export function CategoryDirectory(){const {categories,products}=useCatalog();return <main id="main" className="container category-directory"><div className="breadcrumb"><Link href="/">Inicio</Link><Icon name="chevron"/><span>Rubros</span></div><div className="eyebrow"><span className="tiny-square"/> CADA ETAPA TIENE SUS MATERIALES</div><h1>DE LOS CIMIENTOS<br/>A LA ÚLTIMA CAPA<span>.</span></h1><p className="directory-intro">Encontrá lo que buscás por rubro. Si necesitás una mano para elegir, estamos del otro lado.</p><div className="directory-grid">{categories.map((category,index)=><Link href={'/productos?categoria='+category.id} className="directory-card" key={category.id}><div className="directory-number"><span>0{index+1}</span><span>{products.filter(p=>p.visible&&p.categoria===category.id).length} MATERIALES</span></div><MaterialArt category={materialCategory(category.id,categories)}/><div className="directory-title"><h2>{category.nombre}</h2><Icon name="upRight"/></div></Link>)}</div></main>;}
