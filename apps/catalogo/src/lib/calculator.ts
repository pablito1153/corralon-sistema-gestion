import type {CalculationMode} from '@peuser/shared/material-calculator';
export {calculateCustom,calculateMaterials,categoryMaterials,CUSTOM_BASES,productCalculator,readCalculatorSettings} from '@peuser/shared/material-calculator';
export type {CalculationMode,CalculationInput,MaterialEstimate,CalculationResult,CalculatorSettings,ProductCalculator} from '@peuser/shared/material-calculator';

const plain=(text:string)=>text.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
/** Valores del formulario que se pueden leer de la presentación del producto: litros por envase o m² por caja. */
export function presentationDefaults(mode:CalculationMode,presentation:string):{packSize?:string;rate?:string}{
 const text=plain(presentation).replace(',','.').replace('²','2');
 if(mode==='pintura'){const litres=text.match(/(\d+(?:\.\d+)?)\s*(?:l|lt|lts|litros?)\b/);return litres?{packSize:litres[1]}:{};}
 if(mode==='piso'){const area=text.match(/(\d+(?:\.\d+)?)\s*(?:m2|mts2)\b/);return area?{rate:area[1]}:{};}
 return {};
}
