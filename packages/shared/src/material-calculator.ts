/** Cálculo de materiales por superficie: lo comparten el catálogo web y el punto de venta.
    Las cantidades por m² / m³ y el rubro de cada material se ajustan en Configuración del sistema y viajan al catálogo con los datos de la empresa. */
export type CalculationMode='contrapiso'|'pared'|'piso'|'pintura';
export type MaterialId='cemento'|'cal'|'arena'|'piedra'|'ladrillos'|'revestimiento'|'adhesivo'|'pintura';
export interface CalculationInput{mode:CalculationMode;area:number;thickness?:number;rate?:number;packSize?:number;waste?:number;coats?:number}
export interface MaterialEstimate{material:string;nombre:string;cantidad:number;unidad:string;nota?:string}
export interface CalculationResult{summary:string;items:MaterialEstimate[]}
export interface CalculatorSettings{
 contrapiso:{cementoPorM3:number;arenaPorM3:number;piedraPorM3:number;espesor:number};
 pared:{ladrillosPorM2:number;desperdicio:number;cementoPorM2:number;calPorM2:number};
 piso:{m2PorCaja:number;desperdicio:number;adhesivoKgPorM2:number;kgPorBolsaAdhesivo:number};
 pintura:{m2PorLitro:number;manos:number;litrosPorEnvase:number};
 /** Materiales de cada rubro, por nombre de rubro. Sin definir: se deducen del nombre del rubro. */
 rubros?:Record<string,MaterialId[]>;
 /** Cálculos que agregan el dueño o el administrador general desde Configuración. */
 personalizadas?:CustomCalculator[];
}
/** Medida que se ingresa en un cálculo personalizado. "m2cm": superficie y espesor; las cantidades son por m³. */
export type CustomBase='m2'|'m3'|'ml'|'u'|'m2cm';
export const CUSTOM_BASES:Record<CustomBase,{label:string;unidad:string;por:string}>={
 m2:{label:'Superficie',unidad:'m²',por:'por m²'},
 m2cm:{label:'Superficie con espesor',unidad:'m²',por:'por m³'},
 m3:{label:'Volumen',unidad:'m³',por:'por m³'},
 ml:{label:'Metros lineales',unidad:'m',por:'por metro'},
 u:{label:'Cantidad de unidades',unidad:'unidades',por:'por unidad'},
};
/** En "superficie con espesor", `por` dice cómo se cargó la cantidad: 'espesor' = para 1 m² con el espesor de referencia (se ajusta
    en proporción si se usa otro); 'm2' = para 1 m² con cualquier espesor (una malla). Sin `por`: por m³ de mezcla (anteriores al 23/12). */
export interface CustomMaterial{nombre:string;cantidad:number;unidad:string;desperdicio:number;redondear:boolean;por?:'espesor'|'m2'}
/** Cómo se venden los materiales: opciones de la pantalla de Configuración (también se puede escribir otra). */
export const MATERIAL_UNITS=['m³','m²','metros','kg','litros','bolsas de 50 kg','bolsas de 25 kg','unidades'];
/** Lo que se vende a granel o por medida admite decimales (2,4 m³); bolsas, cajas y unidades van enteras. */
export function unitAllowsDecimals(unit:string):boolean{
 return /^(m[³²23]?|ml|mts?\.?|metros?( (c[uú]bicos?|cuadrados?|lineal(es)?))?|kg|kgs|kilos?|kilogramos?|l|lts?\.?|litros?|tn|toneladas?)$/i.test(unit.trim());
}
/** Material cargado por m³ de mezcla pasado a "por 1 m² con el espesor de referencia": da el mismo resultado. */
export function materialPerSquareMeter(m:CustomMaterial,espesor:number):CustomMaterial{return m.por?m:{...m,cantidad:Number((m.cantidad*espesor/100).toPrecision(12)),por:'espesor'};}
export interface CustomCalculator{id:string;nombre:string;base:CustomBase;espesor:number;materiales:CustomMaterial[];activa:boolean;nota:string}
const text=(value:unknown,max:number)=>typeof value==='string'?value.trim().slice(0,max):'';
/** Cálculos personalizados guardados, descartando los que vienen rotos o sin materiales. */
export function readCustomCalculators(raw:unknown):CustomCalculator[]{
 if(!Array.isArray(raw))return [];
 const out:CustomCalculator[]=[];
 for(const item of raw.slice(0,50)){
  if(!item||typeof item!=='object')continue;const c:any=item;
  const nombre=text(c.nombre,60),id=text(c.id,80);const base:CustomBase=c.base in CUSTOM_BASES?c.base:'m2';
  const espesor=Number(c.espesor);
  const materiales:CustomMaterial[]=(Array.isArray(c.materiales)?c.materiales:[]).slice(0,20).map((m:any)=>({nombre:text(m?.nombre,60),cantidad:Number(m?.cantidad),unidad:text(m?.unidad,40)||'unidades',desperdicio:Number.isFinite(Number(m?.desperdicio))&&Number(m?.desperdicio)>=0&&Number(m?.desperdicio)<=100?Number(m.desperdicio):0,redondear:m?.redondear!==false,...(base==='m2cm'&&(m?.por==='espesor'||m?.por==='m2')?{por:m.por}:{})})).filter((m:CustomMaterial)=>m.nombre&&Number.isFinite(m.cantidad)&&m.cantidad>0&&m.cantidad<=100000);
  if(!nombre||!id||!materiales.length)continue;
  out.push({id,nombre,base,espesor:Number.isFinite(espesor)&&espesor>0&&espesor<=100?espesor:10,materiales,activa:c.activa!==false,nota:text(c.nota,200)});
 }
 return out;
}
/** Materiales de un cálculo personalizado: medida × cantidad por unidad × (1 + desperdicio). */
export function calculateCustom(calc:CustomCalculator,medida:number,espesor?:number):CalculationResult{
 const base=CUSTOM_BASES[calc.base];
 if(!Number.isFinite(medida)||medida<=0||medida>100000)throw new Error('Ingresá '+(calc.base==='u'?'una cantidad':'una medida')+' entre 0 y 100.000 '+base.unidad+'.');
 const round=(value:number)=>Math.round(value*100)/100;
 let factor=medida,proporcion=1,summary=formatQuantity(medida)+' '+base.unidad;
 if(calc.base==='m2cm'){
  const e=espesor??calc.espesor;if(!Number.isFinite(e)||e<=0||e>100)throw new Error('Ingresá un espesor mayor a 0 y hasta 100 cm.');
  factor=medida*e/100;proporcion=e/calc.espesor;summary+=' · '+formatQuantity(e)+' cm de espesor · '+formatQuantity(round(factor))+' m³';
 }
 return {summary:calc.nombre+': '+summary,items:calc.materiales.map((m,i)=>{const veces=m.por==='m2'?medida:m.por==='espesor'?medida*proporcion:factor;const raw=round(veces*m.cantidad*(1+m.desperdicio/100));return {material:'custom-'+i,nombre:m.nombre,cantidad:m.redondear?Math.ceil(raw):raw,unidad:m.unidad,...(m.desperdicio?{nota:'Incluye '+formatQuantity(m.desperdicio)+'% de desperdicio'}:{})};})};
}
export const DEFAULT_CALCULATOR_SETTINGS:CalculatorSettings={
 contrapiso:{cementoPorM3:7,arenaPorM3:.5,piedraPorM3:.5,espesor:10},
 pared:{ladrillosPorM2:60,desperdicio:5,cementoPorM2:.06,calPorM2:.03},
 piso:{m2PorCaja:2,desperdicio:10,adhesivoKgPorM2:4.5,kgPorBolsaAdhesivo:30},
 pintura:{m2PorLitro:10,manos:2,litrosPorEnvase:20},
};
/** Campos editables de cada calculadora, con su rango válido. Los usa la pantalla de Configuración. */
export const CALCULATOR_FIELDS:Record<CalculationMode,{label:string;fields:{key:string;label:string;min:number;max:number}[]}>={
 contrapiso:{label:'Contrapiso',fields:[{key:'cementoPorM3',label:'Bolsas de cemento (50 kg) por m³',min:0,max:100},{key:'arenaPorM3',label:'m³ de arena por m³',min:0,max:10},{key:'piedraPorM3',label:'m³ de piedra por m³',min:0,max:10},{key:'espesor',label:'Espesor sugerido (cm)',min:.1,max:100}]},
 pared:{label:'Pared de ladrillos',fields:[{key:'ladrillosPorM2',label:'Ladrillos por m² (sugerido)',min:.01,max:10000},{key:'desperdicio',label:'Desperdicio de ladrillos (%)',min:0,max:100},{key:'cementoPorM2',label:'Bolsas de cemento (50 kg) por m²',min:0,max:10},{key:'calPorM2',label:'Bolsas de cal (25 kg) por m²',min:0,max:10}]},
 piso:{label:'Piso o revestimiento',fields:[{key:'m2PorCaja',label:'m² por caja (sugerido)',min:.01,max:10000},{key:'desperdicio',label:'Desperdicio por cortes (%, sugerido)',min:0,max:100},{key:'adhesivoKgPorM2',label:'kg de adhesivo por m²',min:0,max:100},{key:'kgPorBolsaAdhesivo',label:'kg por bolsa de adhesivo',min:.01,max:1000}]},
 pintura:{label:'Pintura',fields:[{key:'m2PorLitro',label:'m² por litro y mano (sugerido)',min:.01,max:10000},{key:'manos',label:'Manos (sugerido)',min:1,max:10},{key:'litrosPorEnvase',label:'Litros por envase (sugerido)',min:.01,max:1000}]},
};
/** Materiales que se le pueden asignar a un rubro, con las calculadoras en las que aparecen. */
export const CALCULATOR_MATERIALS:{id:MaterialId;nombre:string;modes:CalculationMode[];pattern:RegExp}[]=[
 {id:'cemento',nombre:'Cemento',modes:['contrapiso','pared'],pattern:/\bcementos?\b/},
 {id:'cal',nombre:'Cal',modes:['pared'],pattern:/\bcal\b/},
 {id:'arena',nombre:'Arena',modes:['contrapiso'],pattern:/\barenas?\b/},
 {id:'piedra',nombre:'Piedra',modes:['contrapiso'],pattern:/\b(piedras?|grava|ripio|canto)/},
 {id:'ladrillos',nombre:'Ladrillos',modes:['pared'],pattern:/\b(ladrillos?|bloques?)\b/},
 {id:'revestimiento',nombre:'Revestimiento',modes:['piso'],pattern:/\b(revestimientos?|pisos?|ceramic[oa]s?|porcelanatos?)\b/},
 {id:'adhesivo',nombre:'Adhesivo',modes:['piso'],pattern:/\b(adhesivos?|pegamentos?)\b/},
 {id:'pintura',nombre:'Pintura',modes:['pintura'],pattern:/\b(pinturas?|latex|esmaltes?)\b/},
];
const plain=(text:string)=>text.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const MATERIAL_IDS=new Set<string>(CALCULATOR_MATERIALS.map(m=>m.id));
/** Configuración guardada (puede venir incompleta o vieja) completada con los valores de fábrica. */
export function readCalculatorSettings(raw:unknown):CalculatorSettings{
 const source:any=raw&&typeof raw==='object'?raw:{};const settings:any={};
 for(const [mode,{fields}] of Object.entries(CALCULATOR_FIELDS)){
  settings[mode]={...(DEFAULT_CALCULATOR_SETTINGS as any)[mode]};
  for(const {key,min,max} of fields){const value=Number(source[mode]?.[key]);if(source[mode]?.[key]!==undefined&&source[mode]?.[key]!==''&&Number.isFinite(value)&&value>=min&&value<=max)settings[mode][key]=value;}
 }
 if(source.rubros&&typeof source.rubros==='object'&&!Array.isArray(source.rubros)){
  settings.rubros={};
  for(const [name,materials] of Object.entries(source.rubros))if(Array.isArray(materials))settings.rubros[name]=[...new Set(materials.filter(m=>MATERIAL_IDS.has(m)))];
 }
 const personalizadas=readCustomCalculators(source.personalizadas);if(personalizadas.length)settings.personalizadas=personalizadas;
 return settings;
}
/** Materiales que se deducen del nombre del rubro, para cuando todavía no se asignaron a mano. */
export function guessCategoryMaterials(categoryName:string):MaterialId[]{
 const name=plain(categoryName);
 if(/\bcementos?\b/.test(name))return ['cemento','cal'];
 if(/\b(aridos?|arenas?|piedras?|gravas?|ripio)\b/.test(name))return ['arena','piedra'];
 if(/\b(ladrillos?|bloques?)\b/.test(name))return ['ladrillos'];
 if(/\b(adhesivos?|pegamentos?)\b/.test(name))return ['adhesivo'];
 if(/\bpinturas?\b/.test(name))return ['pintura'];
 if(/\b(revestimientos?|pisos?|ceramicos?|porcelanatos?)\b/.test(name))return ['revestimiento'];
 return [];
}
export function categoryMaterials(categoryName:string,settings:CalculatorSettings=DEFAULT_CALCULATOR_SETTINGS):MaterialId[]{
 return settings.rubros?settings.rubros[categoryName]??[]:guessCategoryMaterials(categoryName);
}
export interface ProductCalculator{modes:CalculationMode[];material:MaterialId}
/** Calculadoras y material del cálculo de un producto según su rubro; null si el rubro no tiene calculadora (hierros, sanitarios…).
    Si el rubro tiene varios materiales (cemento y cal), el nombre del producto decide; si no coincide con ninguno, va el primero. */
export function productCalculator(categoryName:string,productName:string,settings:CalculatorSettings=DEFAULT_CALCULATOR_SETTINGS):ProductCalculator|null{
 const materials=categoryMaterials(categoryName,settings);if(!materials.length)return null;
 const text=plain(productName);
 const id=materials.length===1?materials[0]:materials.find(m=>CALCULATOR_MATERIALS.find(x=>x.id===m)!.pattern.test(text))??materials[0];
 return {modes:CALCULATOR_MATERIALS.find(m=>m.id===id)!.modes,material:id};
}
/** Cantidades al estilo argentino: coma decimal y hasta dos decimales (1,5 m³; 1.000 unidades). */
export function formatQuantity(value:number):string{return Number(value).toLocaleString('es-AR',{maximumFractionDigits:2});}
export function calculateMaterials(input:CalculationInput,settings:CalculatorSettings=DEFAULT_CALCULATOR_SETTINGS):CalculationResult{
 const {mode,area}=input;if(!Number.isFinite(area)||area<=0||area>100000)throw new Error('Ingresá una superficie entre 0 y 100.000 m².');
 const round=(value:number)=>Math.round(value*100)/100;
 if(mode==='contrapiso'){
  const c=settings.contrapiso;
  const thickness=input.thickness??c.espesor;if(!Number.isFinite(thickness)||thickness<=0||thickness>100)throw new Error('Ingresá un espesor mayor a 0 y hasta 100 cm.');
  const volume=area*thickness/100;
  return {summary:formatQuantity(area)+' m² · '+formatQuantity(thickness)+' cm de espesor · '+formatQuantity(volume)+' m³',items:[{material:'cemento',nombre:'Cemento',cantidad:Math.ceil(round(volume*c.cementoPorM3)),unidad:'bolsas de 50 kg'},{material:'arena',nombre:'Arena',cantidad:round(volume*c.arenaPorM3),unidad:'m³'},{material:'piedra',nombre:'Piedra',cantidad:round(volume*c.piedraPorM3),unidad:'m³'}]};
 }
 const rate=input.rate??(mode==='pared'?settings.pared.ladrillosPorM2:mode==='piso'?settings.piso.m2PorCaja:settings.pintura.m2PorLitro);
 if(!Number.isFinite(rate)||rate<=0||rate>10000)throw new Error('Ingresá un rendimiento válido para el material.');
 if(mode==='pared'){
  const p=settings.pared;
  return {summary:formatQuantity(area)+' m² de pared · incluye '+formatQuantity(p.desperdicio)+'% de desperdicio',items:[{material:'ladrillos',nombre:'Ladrillos',cantidad:Math.ceil(round(area*rate*(1+p.desperdicio/100))),unidad:'unidades'},{material:'cemento',nombre:'Cemento',cantidad:Math.ceil(round(area*p.cementoPorM2)),unidad:'bolsas de 50 kg',nota:'Mortero de asiento'},{material:'cal',nombre:'Cal',cantidad:Math.ceil(round(area*p.calPorM2)),unidad:'bolsas de 25 kg',nota:'Mortero de asiento'}]};
 }
 if(mode==='piso'){
  const p=settings.piso;
  const waste=input.waste??p.desperdicio;if(!Number.isFinite(waste)||waste<0||waste>100)throw new Error('Ingresá un desperdicio entre 0 y 100%.');
  return {summary:formatQuantity(area)+' m² · '+formatQuantity(waste)+'% adicional para cortes',items:[{material:'revestimiento',nombre:'Revestimiento',cantidad:Math.ceil(round(area*(1+waste/100)/rate)),unidad:'cajas de '+formatQuantity(rate)+' m²'},{material:'adhesivo',nombre:'Adhesivo',cantidad:Math.ceil(round(area*p.adhesivoKgPorM2/p.kgPorBolsaAdhesivo)),unidad:'bolsas de '+formatQuantity(p.kgPorBolsaAdhesivo)+' kg'}]};
 }
 const coats=input.coats??settings.pintura.manos;if(!Number.isInteger(coats)||coats<1||coats>10)throw new Error('Ingresá entre 1 y 10 manos.');
 const packSize=input.packSize??settings.pintura.litrosPorEnvase;if(!Number.isFinite(packSize)||packSize<=0||packSize>1000)throw new Error('Ingresá los litros por envase.');
 const litres=Math.ceil(area*coats/rate*10)/10;
 return {summary:formatQuantity(area)+' m² · '+coats+' manos de pintura',items:[{material:'pintura',nombre:'Pintura',cantidad:Math.ceil(litres/packSize),unidad:'envases de '+formatQuantity(packSize)+' L',nota:formatQuantity(litres)+' litros estimados'}]};
}
