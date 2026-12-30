export const QUOTE_PRICE_HOURS=24;
export function newQuoteValidity(now:Date=new Date()):{emitidoEn:string;venceEn:string}{
 return {emitidoEn:now.toISOString(),venceEn:new Date(now.getTime()+QUOTE_PRICE_HOURS*3600000).toISOString()};
}
function legacyDate(date:unknown,time:unknown='00:00'):Date|null{
 const text=String(date??'');const match=/^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
 const iso=match?match[3]+'-'+match[2]+'-'+match[1]:text;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return null;
 const clock=/^\d{2}:\d{2}(:\d{2})?$/.test(String(time))?String(time):'00:00';
 // Business dates are Argentine local time; timestamps are stored in UTC.
 const value=new Date(iso+'T'+clock+'-03:00');return Number.isFinite(value.getTime())?value:null;
}
export function quoteExpiry(quote:any):Date|null{
 const explicit=quote.validezPrecio?.venceEn;
 if(explicit){const value=new Date(explicit);if(Number.isFinite(value.getTime()))return value;}
 const issued=legacyDate(quote.fecha,quote.hora);
 return issued?new Date(issued.getTime()+QUOTE_PRICE_HOURS*3600000):legacyDate(quote.fechaVencimiento);
}
export function quoteExpired(quote:any,now:Date=new Date()):boolean{
 const expiry=quoteExpiry(quote);return !!expiry&&now.getTime()>=expiry.getTime();
}
const label=new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Buenos_Aires',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function quoteExpiryLabel(quote:any):string{const value=quoteExpiry(quote);return value?label.format(value).replace(',',''):'—';}
