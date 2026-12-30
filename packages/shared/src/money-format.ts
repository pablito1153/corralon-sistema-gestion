const whole = new Intl.NumberFormat('es-AR', {useGrouping:true,maximumFractionDigits:0});
const decimal = new Intl.NumberFormat('es-AR', {useGrouping:true,maximumFractionDigits:2});
const cents = new Intl.NumberFormat('es-AR', {useGrouping:true,minimumFractionDigits:2,maximumFractionDigits:2});

/** Display amounts with dot grouping, independently of the browser's language. */
export function formatMoneyAmount(value:number,decimals=false):string{
  return Number.isFinite(value) ? (decimals?decimal:whole).format(value) : '';
}
export function formatMoney(value:number):string{
  if(!Number.isFinite(value))return '—';
  // Un cero negativo (por ejemplo el IVA de una nota de crédito sin esa alícuota) se muestra como cero.
  if(Math.abs(value)<0.005)value=0;
  return '$ '+(Number.isInteger(value)?whole:cents).format(value);
}

/** Programmatic input values use numeric strings (a dot is a decimal point).
 * Text entered by a person is handled separately by formatMoneyDraft.
 */
export function formatMoneyInput(value:string|number|null|undefined,decimals=false):string{
  if(value===null||value===undefined||value==='')return '';
  const text=String(value);
  const number=typeof value==='number'?value:Number(text.includes(',')?text.replace(/\./g,'').replace(',','.'):text);
  return formatMoneyAmount(number,decimals);
}
export function moneyInputValue(display:string):string{
  return display.replace(/\./g,'').replace(',','.');
}
export function formatMoneyDraft(display:string,decimals=false):string{
  const sign=display.trimStart().startsWith('-')?'-':'';
  const clean=display.replace(/[^\d,]/g,'');
  const comma=decimals?clean.indexOf(','):-1;
  const digits=(comma<0?clean:clean.slice(0,comma)).replace(/,/g,'');
  const fraction=comma<0?null:clean.slice(comma+1).replace(/,/g,'').slice(0,2);
  const integer=digits?whole.format(Number(digits)):fraction!==null?'0':'';
  return sign+integer+(fraction!==null?','+fraction:'');
}

export const MONEY_INPUT_SELECTOR = "[data-money],#cobro-recibido,.cobro-monto,#pos-env-costo,#cd-monto,#cd-contado,#cd-open-monto,#cfg-zona-flete,#cfg-flete-km,#combo-precio,#combo-precio-ped,#cc-monto,#cp-monto,#pg-monto,#cf-sena,[data-pvk=\"fleteMonto\"],[data-pvk=\"senaMonto\"]";
const moneyIds = new Set(MONEY_INPUT_SELECTOR.split(',').filter(selector=>selector.startsWith('#')).map(selector=>selector.slice(1)));
export function isMoneyInput(attributes:Record<string,string>):boolean{
  return 'data-money' in attributes || moneyIds.has(attributes.id)
    || (attributes.class??'').split(/\s+/).includes('cobro-monto')
    || ['fleteMonto','senaMonto'].includes(attributes['data-pvk']);
}
