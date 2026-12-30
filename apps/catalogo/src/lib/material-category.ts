import type {CatalogCategory} from '@peuser/shared/types';
import {normalize} from './catalog';

/** Category IDs are opaque; choose the illustration from the public category name. */
export function materialCategory(id:string,categories:CatalogCategory[]):string {
 const name=normalize(categories.find(category=>category.id===id)?.nombre??id);
 const kinds:[string,RegExp][]=[
  ['cementos',/\bcementos?\b/],
  ['adhesivos',/\b(adhesivos?|pegamentos?)\b/],
  ['aridos',/\b(aridos?|arenas?|piedras?|gravas?|ripio)\b/],
  ['ladrillos',/\b(ladrillos?|bloques?)\b/],
  ['hierros',/\b(hierros?|aceros?)\b/],
  ['pinturas',/\bpinturas?\b/],
  ['seco',/\b(seco|yeso|placas?)\b/],
  ['revestimientos',/\b(revestimientos?|pisos?|ceramicos?|porcelanatos?)\b/],
  ['imper',/\b(imper|impermeabilizantes?|membranas?)\b/],
  ['herramientas',/\b(herramientas?|ferreteria)\b/],
 ];
 return kinds.find(([,pattern])=>pattern.test(name))?.[0]??'general';
}
