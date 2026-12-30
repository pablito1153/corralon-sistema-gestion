/** Tope para detectar errores de tipeo (un cero de más), no para limitar la operación normal. */
export const IMPORTE_MAXIMO = 50_000_000;

export type ResultadoImporte = {ok:true;valor:number} | {ok:false;mensaje:string};

/** Valida un importe tipeado por una persona antes de enviarlo al servidor. El mensaje empieza con `etiqueta`. */
export function validarImporte(entrada:unknown,opciones:{etiqueta:string;permitirCero?:boolean;maximo?:number}):ResultadoImporte{
  const {etiqueta,permitirCero=false,maximo=IMPORTE_MAXIMO}=opciones;
  const texto=typeof entrada==='string'?entrada.trim():entrada;
  if(texto===''||texto===null||texto===undefined)return {ok:false,mensaje:etiqueta+' es obligatorio.'};
  const valor=typeof texto==='number'?texto:Number(texto);
  if(!Number.isFinite(valor))return {ok:false,mensaje:etiqueta+' tiene que ser un número.'};
  if(valor<0)return {ok:false,mensaje:etiqueta+(permitirCero?' no puede ser negativo.':' tiene que ser mayor a 0 (no se admiten importes negativos).')};
  if(valor===0&&!permitirCero)return {ok:false,mensaje:etiqueta+' tiene que ser mayor a 0.'};
  if(valor>maximo)return {ok:false,mensaje:etiqueta+' no puede superar $ '+new Intl.NumberFormat('es-AR').format(maximo)+'. Revisá que no haya un cero de más.'};
  return {ok:true,valor};
}

const REGLAS:[RegExp,string|((m:RegExpMatchArray)=>string)][]=[
  [/violates check constraint "[a-z_]*costo[a-z_]*"/i,'El costo no puede ser negativo.'],
  [/violates check constraint "[a-z_]*(precio|importe|monto|total)[a-z_]*"/i,'El importe no es válido: revisá que no sea negativo.'],
  [/violates check constraint "[a-z_]*(cantidad|stock)[a-z_]*"/i,'La cantidad no es válida: revisá que no sea negativa.'],
  [/Importe inválido en/i,'El importe no es válido: revisá que no sea negativo ni demasiado grande.'],
  [/violates check constraint/i,'Algún dato no cumple las reglas del sistema. Revisá los importes, cantidades y fechas.'],
  [/duplicate key|violates unique constraint/i,'Ya existe un registro con ese dato. Revisá que no esté repetido.'],
  [/violates foreign key constraint/i,'El dato está vinculado a otro registro que ya no existe o que lo usa. Actualizá la pantalla e intentá de nuevo.'],
  [/violates not-null constraint/i,'Falta completar un dato obligatorio.'],
  [/value too long|out of range|numeric field overflow/i,'Un valor es demasiado grande. Revisá los importes.'],
];

/** Traduce errores crudos de Postgres a un texto para el usuario. Los mensajes de negocio (ya en castellano) pasan sin cambios. */
export function mensajeAmigableServidor(crudo:string|null|undefined):string{
  const texto=(crudo??'').trim();
  if(!texto)return 'No se pudo completar la operación. Intentá de nuevo.';
  for(const [patron,salida] of REGLAS){const m=texto.match(patron);if(m)return typeof salida==='function'?salida(m):salida;}
  return texto;
}
