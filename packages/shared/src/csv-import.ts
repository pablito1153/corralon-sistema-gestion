import {nextProductCode,productIdentifierError} from './product-identifiers';
/** Importación masiva desde Excel / CSV. Todo es puro: la interfaz solo muestra el plan y aplica lo que no tiene errores. */
export type ImportKind='productos'|'clientes'|'proveedores';
export interface ImportRow<T>{line:number;action:'create'|'update'|'debt'|'error';label:string;data?:T;errors:string[]}
export interface ImportPlan<T>{rows:ImportRow<T>[];missingColumns:string[];create:number;update:number;errors:number}
export const IMPORT_MAX_ROWS=5000;

const plain=(value:unknown)=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const headerKey=(value:unknown)=>plain(value).replace(/[^a-z0-9]/g,'');

/** Lee texto CSV con comillas, saltos de línea dentro de campos y separador ; , o tabulación (el que use la primera línea). */
export function parseCsv(input:string):string[][]{
 const text=String(input??'').replace(/^\uFEFF/,'');
 const firstLine=text.split(/\r?\n/,1)[0]??'';
 const count=(char:string)=>firstLine.split(char).length-1;
 const delimiter=[';','\t',','].reduce((best,char)=>count(char)>count(best)?char:best,';');
 const rows:string[][]=[];let row:string[]=[],cell='',quoted=false;
 for(let i=0;i<text.length;i++){
  const char=text[i];
  if(quoted){
   if(char==='"'){if(text[i+1]==='"'){cell+='"';i++;}else quoted=false;}else cell+=char;
  }else if(char==='"'&&cell==='')quoted=true;
  else if(char===delimiter){row.push(cell);cell='';}
  else if(char==='\n'||char==='\r'){
   if(char==='\r'&&text[i+1]==='\n')i++;
   row.push(cell);cell='';rows.push(row);row=[];
  }else cell+=char;
 }
 if(cell!==''||row.length){row.push(cell);rows.push(row);}
 return rows.filter(r=>r.some(value=>value.trim()!==''));
}

/** "1.234,56", "1234.56", "$ 1.234" → número. Devuelve null si no es un importe. */
export function parseAmount(value:string):number|null{
 let text=String(value??'').replace(/[$\s%]/g,'');if(!text)return null;
 const dot=text.lastIndexOf('.'),comma=text.lastIndexOf(',');
 if(dot>=0&&comma>=0)text=dot>comma?text.replace(/,/g,''):text.replace(/\./g,'').replace(',','.');
 else if(comma>=0)text=text.replace(/\./g,'').replace(',','.');
 else if(/^-?\d{1,3}(\.\d{3})+$/.test(text))text=text.replace(/\./g,'');
 if(!/^-?\d+(\.\d+)?$/.test(text))return null;
 return Number(text);
}

/** "5/3/2026", "05-03-26" o "2026-03-05" → "05/03/2026" (día/mes/año). Devuelve null si no es una fecha real. */
export function parseImportDate(value:string):string|null{
 const text=String(value??'').trim(),iso=/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/.exec(text),dmy=/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(text);
 const parts=iso?[iso[1],iso[2],iso[3]]:dmy?[dmy[3].length===2?'20'+dmy[3]:dmy[3],dmy[2],dmy[1]]:null;if(!parts)return null;
 const [y,m,d]=parts.map(Number),date=new Date(y,m-1,d);
 return y>=2000&&date.getFullYear()===y&&date.getMonth()===m-1&&date.getDate()===d?toDmy(date):null;
}
const toDmy=(d:Date)=>String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')+'/'+d.getFullYear();
const dateOf=(dmy:string)=>{const [d,m,y]=dmy.split('/').map(Number);return new Date(y,m-1,d);};
const addDays=(dmy:string,days:number)=>{const d=dateOf(dmy);d.setDate(d.getDate()+days);return toDmy(d);};

type Aliases=Record<string,string[]>;
const ALIASES:Record<ImportKind,Aliases>={
 productos:{
  codigo:['codigo','cod','codigointerno','sku','codigoarticulo','articulo'],nombre:['nombre','descripcion','detalle','producto','nombrearticulo'],
  categoria:['categoria','familia','linea'],rubro:['rubro'],unidad:['unidad','um','unidaddemedida'],costo:['costo','preciocosto','costounitario','preciodecosto'],
  precio:['precio','precioventa','preciomostrador','precioventafinal','pventa'],iva:['iva','ivapct','alicuota','alicuotaiva'],
  stockminimo:['stockminimo','minimo','stockmin','stockdeseguridad'],stock:['stock','existencia','stockinicial','cantidad'],
  codigobarras:['codigobarras','codigodebarras','barras','ean','ean13'],
  catalogo:['catalogo','codigocatalogo','codigodecatalogo','numerocatalogo','numerodecatalogo','nrocatalogo','nrodecatalogo','ncatalogo','ndecatalogo','codigoproveedor','codigodeproveedor','codigodelproveedor'],proveedor:['proveedor','proveedorprincipal']
 },
 clientes:{
  nombre:['nombre','razonsocial','cliente','nombreyapellido','nombrerazonsocial'],dni:['dni','cuit','cuil','documento','dnicuit','cuitdni'],
  telefono:['telefono','tel','celular','whatsapp','telefonowhatsapp'],email:['email','mail','correo','correoelectronico'],
  direccion:['direccion','domicilio','calle'],localidad:['localidad','ciudad','barrio'],limite:['limite','limitecredito','margen','limitedecredito','cuentacorriente']
 },
 proveedores:{
  nombre:['nombre','razonsocial','proveedor','nombrerazonsocial'],cuit:['cuit','cuil','dni','documento'],contacto:['contacto','vendedor','representante'],
  telefono:['telefono','tel','celular','whatsapp','telefonowhatsapp'],email:['email','mail','correo','correoelectronico'],
  rubros:['rubros','rubro','categorias'],plazo:['plazo','plazodias','plazodepago','plazodepagodias','diasdeplazo'],
  deuda:['deuda','deudaactual','deudatotal','saldodeudor','saldoadeudado','saldoinicial','importeadeudado','importe','monto'],vencimiento:['vencimiento','vence','vto','fechavencimiento','fechadevencimiento','fechavto'],
  comprobante:['comprobante','factura','nrofactura','nfactura','numerofactura','numerodefactura','nrodefactura'],fecha:['fecha','fechafactura','fechadefactura','fechacomprobante','emision'],notas:['notas','observaciones','comentarios']
 }
};
const REQUIRED:Record<ImportKind,string[]>={productos:['codigo'],clientes:['nombre'],proveedores:['nombre']};
export const IMPORT_COLUMN_LABELS:Record<ImportKind,string>={
 productos:'codigo, nº de catalogo, nombre, categoria, unidad, costo, precio, iva, stock minimo, stock, codigo de barras, proveedor, rubro',
 clientes:'nombre, dni/cuit, telefono, email, direccion, localidad, limite',
 proveedores:'nombre, cuit, contacto, telefono, email, rubros, plazo (dias), deuda, vencimiento, comprobante, fecha, notas'
};

/** Convierte la tabla en objetos con nombres de columna normalizados. */
export function readImportTable(kind:ImportKind,text:string):{records:{line:number;values:Record<string,string>}[];columns:string[];missingColumns:string[];tooLong:boolean}{
 const table=parseCsv(text);const header=table[0]??[];
 const map=new Map<number,string>();
 header.forEach((title,index)=>{const key=headerKey(title);for(const [field,names] of Object.entries(ALIASES[kind]))if(names.includes(key)&&![...map.values()].includes(field)){map.set(index,field);break;}});
 const columns=[...map.values()];
 // Sin columna de código, los artículos nuevos toman el que asigna el sistema.
 const missingColumns=kind==='productos'&&columns.includes('nombre')?[]:REQUIRED[kind].filter(field=>!columns.includes(field));
 const body=table.slice(1);
 const records=body.slice(0,IMPORT_MAX_ROWS).map((cells,index)=>({line:index+2,values:Object.fromEntries([...map.entries()].map(([column,field])=>[field,(cells[column]??'').trim()]))}));
 return {records,columns,missingColumns,tooLong:body.length>IMPORT_MAX_ROWS};
}

function finish<T>(rows:ImportRow<T>[],missingColumns:string[]):ImportPlan<T>{
 return {rows,missingColumns,create:rows.filter(r=>r.action==='create').length,update:rows.filter(r=>r.action==='update').length,errors:rows.filter(r=>r.action==='error').length};
}
const has=(values:Record<string,string>,field:string)=>values[field]!==undefined&&values[field]!=='';

/* ---------------------------------------------------------------- Artículos */
export interface ProductImportData{
 codigo:string;existing:boolean;nombre?:string;categoria?:string;rubro?:string;unidad?:string;costo?:number;precio?:number;ivaPct?:number;
 stockMinimo?:number;stock?:number;codigoBarras?:string;codigoCatalogo?:string;proveedorId?:string
}
export interface ProductImportContext{
 productos:{codigo:string;codigoBarras?:string;nombre?:string}[];unidades:string[];proveedores:{id:string;nombre:string}[];
}
export function planProductImport(text:string,context:ProductImportContext):ImportPlan<ProductImportData>{
 const {records,missingColumns,tooLong}=readImportTable('productos',text);
 if(missingColumns.length)return finish([],missingColumns);
 const units=new Map(context.unidades.map(u=>[plain(u),u]));
 const providers=new Map(context.proveedores.map(p=>[plain(p.nombre),p.id]));
 const known=new Map(context.productos.map(p=>[String(p.codigo).toLowerCase(),p]));
 const seenCodes=new Set<string>(),seenBarcodes=new Set<string>();
 const names=new Set(context.productos.map(p=>plain(p.nombre)).filter(Boolean));
 // Los códigos escritos en el archivo se reservan antes de repartir los automáticos.
 const used:{codigo:string}[]=[...context.productos,...records.flatMap(r=>r.values.codigo?[{codigo:r.values.codigo}]:[])];
 const rows:ImportRow<ProductImportData>[]=records.map(({line,values})=>{
  const errors:string[]=[];let codigo=values.codigo??'';
  if(!codigo&&values.nombre){
   if(names.has(plain(values.nombre)))errors.push('Ya hay un artículo con ese nombre: poné su código para actualizarlo.');
   else{codigo=nextProductCode(used);used.push({codigo});}
   names.add(plain(values.nombre));
  }
  const existing=known.has(codigo.toLowerCase());
  const data:ProductImportData={codigo,existing};
  if(!codigo){if(!errors.length)errors.push('Falta el código o el nombre.');}
  else if(seenCodes.has(codigo.toLowerCase()))errors.push('El código está repetido en el archivo.');
  seenCodes.add(codigo.toLowerCase());
  if(has(values,'nombre'))data.nombre=values.nombre;else if(!existing)errors.push('Falta el nombre.');
  if(has(values,'categoria'))data.categoria=values.categoria;else if(!existing)errors.push('Falta la categoría.');
  if(has(values,'rubro'))data.rubro=values.rubro;
  if(has(values,'unidad')){const unit=units.get(plain(values.unidad));if(unit)data.unidad=unit;else errors.push('La unidad "'+values.unidad+'" no existe ('+context.unidades.join(', ')+').');}
  else if(!existing){data.unidad=context.unidades[0];if(!data.unidad)errors.push('No hay unidades configuradas.');}
  if(has(values,'costo')){const costo=parseAmount(values.costo);if(costo===null||costo<0)errors.push('El costo no es un importe válido.');else data.costo=costo;}
  else if(!existing)data.costo=0;
  if(has(values,'precio')){const precio=parseAmount(values.precio);if(precio===null||precio<=0)errors.push('El precio de venta tiene que ser mayor a cero.');else data.precio=precio;}
  if(has(values,'iva')){const iva=parseAmount(values.iva);if(iva!==0&&iva!==10.5&&iva!==21)errors.push('El IVA tiene que ser 0, 10,5 o 21.');else data.ivaPct=iva;}
  else if(!existing)data.ivaPct=0; // igual que el alta manual
  if(has(values,'stockminimo')){const min=parseAmount(values.stockminimo);if(min===null||min<0)errors.push('El stock mínimo no es válido.');else data.stockMinimo=Math.round(min);}
  else if(!existing)data.stockMinimo=0;
  if(has(values,'stock')){
   const stock=parseAmount(values.stock);
   if(stock===null||stock<0)errors.push('El stock no es válido.');
   else if(existing){/* el stock de un artículo existente se corrige con Toma de inventario */}
   else data.stock=stock;
  }
  if(has(values,'codigobarras')){
   data.codigoBarras=values.codigobarras;
   if(seenBarcodes.has(values.codigobarras.toLowerCase()))errors.push('El código de barras está repetido en el archivo.');
   seenBarcodes.add(values.codigobarras.toLowerCase());
  }
  if(has(values,'catalogo'))data.codigoCatalogo=values.catalogo.slice(0,80);
  if(has(values,'proveedor')){const id=providers.get(plain(values.proveedor));if(id)data.proveedorId=id;else errors.push('El proveedor "'+values.proveedor+'" no existe: importalo o crealo antes.');}
  if(codigo&&!errors.length){
   const others=context.productos.filter(p=>String(p.codigo).toLowerCase()!==codigo.toLowerCase());
   const problem=productIdentifierError(others,codigo,data.codigoBarras??'');
   if(problem)errors.push(problem);
  }
  const label=(data.nombre||known.get(codigo.toLowerCase())?.codigo||codigo||'(sin código)');
  return errors.length?{line,action:'error',label,data,errors}:{line,action:existing?'update':'create',label,data,errors};
 });
 if(tooLong)rows.push({line:IMPORT_MAX_ROWS+2,action:'error',label:'Archivo demasiado largo',errors:['Se leen hasta '+IMPORT_MAX_ROWS+' filas por archivo. Dividilo en partes.']});
 return finish(rows,[]);
}

/* ------------------------------------------------------------------ Clientes */
export interface ClientImportData{id?:string;nombre?:string;dni?:string;telefono?:string;email?:string;direccion?:string;localidad?:string;limiteCredito?:number}
export function planClientImport(text:string,existing:{id:string;nombre:string;dni?:string}[],allowLimit:boolean):ImportPlan<ClientImportData>{
 const {records,missingColumns}=readImportTable('clientes',text);
 if(missingColumns.length)return finish([],missingColumns);
 const byDni=new Map(existing.filter(c=>c.dni).map(c=>[plain(c.dni).replace(/[^a-z0-9]/g,''),c]));
 const byName=new Map(existing.map(c=>[plain(c.nombre),c]));
 const seen=new Set<string>();
 const rows=records.map(({line,values}):ImportRow<ClientImportData>=>{
  const errors:string[]=[];const data:ClientImportData={};
  if(!values.nombre)errors.push('Falta el nombre.');
  const dniKey=plain(values.dni).replace(/[^a-z0-9]/g,'');
  const found=(dniKey&&byDni.get(dniKey))||byName.get(plain(values.nombre));
  const key=dniKey||plain(values.nombre);
  if(key&&seen.has(key))errors.push('El cliente está repetido en el archivo.');
  seen.add(key);
  for(const field of ['nombre','dni','telefono','email','direccion','localidad'] as const)if(has(values,field))data[field]=values[field];
  if(has(values,'limite')){
   const limit=parseAmount(values.limite);
   if(limit===null||limit<0)errors.push('El límite no es un importe válido.');
   else if(allowLimit)data.limiteCredito=limit;
  }
  if(found)data.id=found.id;
  const label=values.nombre||'(sin nombre)';
  return errors.length?{line,action:'error',label,data,errors}:{line,action:found?'update':'create',label,data,errors};
 });
 return finish(rows,[]);
}

/* --------------------------------------------------------------- Proveedores */
/** Deuda anterior al sistema: una por fila. Entra como factura con saldo inicial, sin IVA discriminado. */
export interface SupplierDebt{total:number;fecha:string;vencimiento:string;comprobante:string}
export interface SupplierDebtRecord{proveedorId:string;tipo?:string;comprobante?:string;total?:number;vencimiento?:string;saldoInicial?:boolean}
export interface SupplierImportData{id?:string;deuda?:SupplierDebt;nombre?:string;cuit?:string;contacto?:string;telefono?:string;email?:string;rubros?:string[];notas?:string}
export function planSupplierImport(text:string,existing:{id:string;nombre:string;cuit?:string}[],options:{today?:string;allowDebt?:boolean;records?:SupplierDebtRecord[]}={}):ImportPlan<SupplierImportData>{
 const today=options.today??toDmy(new Date()),added=new Set<string>(),ready=new Set<string>();
 const {records,missingColumns}=readImportTable('proveedores',text);
 if(missingColumns.length)return finish([],missingColumns);
 const byName=new Map(existing.map(p=>[plain(p.nombre),p]));
 const seen=new Set<string>();
 const rows=records.map(({line,values}):ImportRow<SupplierImportData>=>{
  const errors:string[]=[];const data:SupplierImportData={};
  if(!values.nombre)errors.push('Falta el nombre.');
  const key=plain(values.nombre),found=byName.get(key);
  // Un proveedor puede ocupar varias filas si cada una trae una deuda distinta: sus datos se toman de la primera.
  const repeated=!!key&&seen.has(key),conDeuda=has(values,'deuda')&&parseAmount(values.deuda)!==0;
  if(repeated&&!conDeuda)errors.push('El proveedor está repetido en el archivo.');
  seen.add(key);
  for(const field of ['nombre','cuit','contacto','telefono','email','notas'] as const)if(has(values,field))data[field]=values[field];
  if(has(values,'rubros'))data.rubros=values.rubros.split(/[,/|]/).map(r=>r.trim()).filter(Boolean);
  // El plazo es de la deuda de esa fila, no del proveedor.
  const plazo=has(values,'plazo')?parseAmount(values.plazo):30;if(plazo===null||plazo<0)errors.push('El plazo no es válido.');
  if(found)data.id=found.id;
  if(conDeuda){
   const total=parseAmount(values.deuda),fecha=has(values,'fecha')?parseImportDate(values.fecha):today,vence=has(values,'vencimiento')?parseImportDate(values.vencimiento):undefined;
   if(options.allowDebt===false)errors.push('Tu rol no puede cargar deudas de proveedores.');
   if(total===null||total<0)errors.push('La deuda no es un importe válido.');
   if(!fecha)errors.push('La fecha no es válida (día/mes/año).');
   else if(dateOf(fecha)>dateOf(today))errors.push('La fecha de la factura no puede ser futura.');
   if(vence===null)errors.push('El vencimiento no es válido (día/mes/año).');
   else if(vence&&fecha&&has(values,'fecha')&&dateOf(vence)<dateOf(fecha))errors.push('El vencimiento es anterior a la fecha de la factura.');
   if(!errors.length&&total!==null&&fecha){
    const days=Math.round(plazo??30),comprobante=values.comprobante??'',amount=Math.round(total*100)/100;
    const vencimiento=vence||addDays(fecha,days);
    const mark=key+'|'+(comprobante?plain(comprobante):amount+'|'+vencimiento);
    // Volver a importar la misma planilla no duplica deudas. Sin comprobante se reconoce por importe (y vencimiento, si lo trae).
    const loaded=!!found&&(options.records??[]).some(r=>r.proveedorId===found.id&&r.tipo==='factura'&&(comprobante?plain(r.comprobante)===plain(comprobante):!!r.saldoInicial&&Number(r.total)===amount&&(!vence||r.vencimiento===vencimiento)));
    if(loaded)errors.push('Esa deuda ya está cargada.');
    else if(added.has(mark))errors.push('La deuda está repetida en el archivo: si son dos distintas, completá el comprobante.');
    else{added.add(mark);data.deuda={total:amount,fecha,vencimiento,comprobante};}
   }
  }else if(has(values,'vencimiento')||has(values,'comprobante')){if(!has(values,'deuda'))errors.push('Hay vencimiento o comprobante pero falta el importe de la deuda.');}
  const label=values.nombre||'(sin nombre)';
  if(errors.length)return {line,action:'error',label,data,errors};
  const first=!ready.has(key);ready.add(key);
  return {line,action:!first?'debt':found?'update':'create',label,data,errors};
 });
 return finish(rows,[]);
}

/** Planilla de ejemplo (con ; y BOM para que Excel en español la abra bien). */
export function importTemplate(kind:ImportKind):string{
 const lines={
  productos:['codigo;nº de catalogo;nombre;categoria;unidad;costo;precio;iva;stock minimo;stock;codigo de barras;proveedor',';4501;Cemento Portland 50 kg;Cementos;Bolsa;9500;12800;21;20;100;7790001234567;Mi proveedor'],
  clientes:['nombre;dni/cuit;telefono;email;direccion;localidad;limite','Juan Pérez;20-12345678-9;3856-678614;juan@correo.com;San Martín 123;Quimilí;0'],
  proveedores:['nombre;cuit;contacto;telefono;email;rubros;deuda;vencimiento;comprobante;fecha;notas','Cementera del Norte SA;30-12345678-9;Marta;3856-111222;ventas@cementera.com;Cementos, Cal;450000;15/01/2027;A 0001-00001234;15/12/2026;Entrega martes y jueves',
   'Cementera del Norte SA;;;;;;180000;30/01/2027;A 0001-00001250;20/12/2026;','Hierros del Sur;;;;;Hierros;;;;;']
 }[kind];
 return '\uFEFF'+lines.join('\r\n')+'\r\n';
}
