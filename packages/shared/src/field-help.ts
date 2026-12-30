/* 21/12/2026 · Ayudas «?»: un solo diccionario título → explicación. Cualquier etiqueta de campo (<label>) o encabezado
   de tabla (<th>) cuyo texto coincida exactamente con una clave recibe un «?» al lado; al pasar el mouse, tocarlo o
   enfocarlo con el teclado muestra la explicación. Para sumar una ayuda nueva alcanza con agregar una línea acá. */
export const FIELD_HELP:Record<string,string>={
 // Artículos
 'Costo':'Lo que te cuesta el artículo. Con el costo y el margen se calcula el precio de venta automático.',
 'Otros proveedores':'Todos los que te pueden vender este mismo artículo. El costo de cada uno se completa solo con la primera compra que le hagas.',
 'IVA de compra':'Solo informativo: indica si el costo que cargaste ya trae IVA (10,5% o 21%) o si es sin IVA (0%). No cambia precios, compras ni facturación.',
 '¿De dónde sale la plata?':'Si elegís una caja, se descuenta sola del turno abierto. Las cuentas del Dueño no mueven ninguna caja.',
 '¿Quién lo recibe?':'El viático queda a nombre del empleado. No se descuenta del sueldo.',
 'IVA de venta':'El IVA con el que se vende el artículo, ya incluido en el precio de venta. Con él se separa neto e IVA en tickets, Libro IVA y reportes. Por defecto 0%.',
 'IVA del artículo':'El IVA con el que se vende el artículo, ya incluido en el precio de venta. Con él se separa neto e IVA en tickets, Libro IVA y reportes.',
 'Margen individual del artículo (%)':'Ganancia sobre el costo solo para este artículo. Si lo dejás vacío se usa el margen de la lista de precios.',
 'Margen Punto de venta (%)':'Ganancia sobre el costo de la lista de Punto de venta. Se usa en los artículos que no tienen margen propio ni precio manual.',
 'Margen Ventas por pedidos (%)':'Ganancia sobre el costo de la lista de Ventas por pedidos. Se usa en los artículos que no tienen margen propio ni precio manual.',
 'Precio de venta final (IVA incluido)':'Lo que paga el cliente. Si lo escribís a mano queda fijo: ya no cambia cuando cambian el costo o el margen.',
 'Stock mínimo':'Cuando el stock de una sucursal baja de esta cantidad aparece una alerta en la campanita y en Inicio.',
 'Código interno':'Código propio del corralón. En un artículo nuevo lo asigna el sistema.',
 'Nº de catálogo del proveedor (opcional)':'El número con que el proveedor principal lista este artículo en su catálogo. Sirve para buscarlo y aparece en las compras a ese proveedor.',
 'Código de barras':'El código del fabricante, para encontrar el artículo escaneándolo. Se conservan los ceros iniciales.',
 'Código de barras (opcional)':'El código del fabricante, para encontrar el artículo escaneándolo. Se conservan los ceros iniciales.',
 'Rubro':'Agrupa categorías para los reportes (por ejemplo, Obra gruesa). Si lo dejás vacío se usa el de la categoría.',
 'Unidad':'Cómo se vende y se cuenta el artículo: unidad, bolsa, metro, kg, etc. Las cantidades son números enteros.',
 'Tiempo de entrega (si es por encargo)':'Cuánto tarda en llegar cuando no hay stock y se le pide al proveedor. Se le informa al cliente al venderlo por encargo.',
 'Proveedor principal':'A quién se le compra normalmente este artículo. Se propone al armar órdenes de compra.',
 'Peso por unidad (kg)':'Se usa para calcular el peso de las entregas y la carga de cada camión.',
 'Sucursal del stock inicial':'En qué sucursal se carga la cantidad inicial de este artículo nuevo.',
 'Disponible':'Stock físico menos lo reservado para ventas y pedidos que todavía no se entregaron.',
 'Reservado':'Unidades ya vendidas o pedidas que todavía no se entregaron. Siguen en el depósito pero no se pueden vender de nuevo.',
 'Desde (unidades)':'A partir de esta cantidad en una misma línea de venta se aplica el margen de este tramo.',
 // Ofertas y combos
 'Tope de unidades (opcional)':'La oferta termina al vender esta cantidad de unidades o al vencer la fecha, lo que pase primero. Vacío = sin tope.',
 'Tope de unidades vendibles (opcional)':'El combo deja de venderse cuando se vende esta cantidad. Vacío = sin tope.',
 'Sucursales (ninguna marcada = todas)':'En qué sucursales vale. Si no marcás ninguna, vale en todas. Los presupuestos solo toman las ofertas que valen en todas.',
 'Precio del combo · mostrador':'Precio fijo del combo en el Punto de venta. No cambia si cambian los precios de sus componentes.',
 'Precio del combo · ventas por pedidos':'Precio fijo del combo en Ventas por pedidos. No cambia si cambian los precios de sus componentes.',
 // Usuarios y personal
 'Usuario de acceso':'Nombre con el que la persona ingresa al sistema, junto con su contraseña. No hace falta correo.',
 'Contraseña inicial (mínimo 6 caracteres)':'La contraseña con la que la persona va a ingresar. Se ve mientras la escribís para que se la puedas pasar.',
 'Contraseña nueva (vacío para mantenerla)':'Escribí una solo si querés cambiarla. Si la dejás vacía la persona sigue entrando con la que tiene.',
 'Rol':'Define qué módulos ve y qué puede hacer la persona. Los permisos de cada rol se configuran en la matriz de permisos de Usuarios.',
 'Ficha de empleado':'Cada usuario es un empleado: esta es la ficha que aparece en Asistencia y sueldos. Elegí una existente libre o creá una nueva.',
 'Sucursal del empleado':'Sucursal donde trabaja la persona, para la asistencia y los sueldos.',
 'Puesto':'Función del empleado (cajero, chofer, etc.). La lista de puestos se configura en Configuración.',
 'Empleado chofer vinculado':'La ficha de chofer de esta cuenta. Con ella la persona ve solo sus viajes, adelantos y liquidaciones.',
 'Comisión mostrador (%)':'Porcentaje de la ganancia de sus ventas en el Punto de venta que cobra como comisión.',
 'Comisión pedidos (%)':'Porcentaje de la ganancia de sus Ventas por pedidos que cobra como comisión.',
 'Comisión (% de la ganancia)':'Porcentaje de la ganancia de sus ventas que cobra cada persona como comisión, por canal.',
 'Todas las sucursales':'Puede trabajar en todas las sucursales, también en las que se agreguen después. Si no, marcá solo las suyas.',
 'Cuenta activa':'Si la desmarcás la persona no puede ingresar. Sus ventas y movimientos se conservan.',
 'Tolerancia (min)':'Minutos de gracia después del horario de entrada antes de contar la llegada como tarde.',
 // Punto de venta y pedidos
 'Descuento general (%)':'Descuento sobre el total de la venta. Se reparte proporcionalmente entre los artículos.',
 'Modalidad de entrega (define el comprobante de entrega)':'Retiro inmediato o reparto: se hace remito. Acopio: el cliente paga ahora y retira después, con presupuesto de acopio.',
 'Forma de pago':'Cómo piensa pagar el cliente. Sirve para presupuestar el precio; en Caja se puede cambiar al cobrar.',
 'Tarjeta y cuotas':'Tarjeta y plan de cuotas. El recargo del plan se suma a lo que paga el cliente.',
 'Entrega de dinero / seña ahora ($)':'Lo que el cliente deja ahora a cuenta del pedido. El resto queda como saldo a cobrar.',
 'Seña sugerida (% del total)':'Porcentaje del total que se propone como seña al tomar un pedido.',
 'Fecha límite de cobro del contrarreembolso':'Hasta cuándo hay que cobrar un pedido que se entrega con pago contra entrega.',
 'Retira en galpón el día (opcional)':'Día en que el cliente pasa a retirar por el galpón. Sirve para organizar el despacho.',
 // Caja y cobros
 'Monto (sin interés)':'Lo que se cobra de la venta sin el recargo de la tarjeta. El recargo se registra aparte.',
 'Nº de cupón / boleta':'El número del comprobante del POSNET, para controlar después contra la liquidación de la tarjeta.',
 'Nº de cupón':'El número del comprobante del POSNET, para controlar después contra la liquidación de la tarjeta.',
 'Nº de cupón (opcional)':'El número del comprobante del POSNET TOBA. Es opcional: sirve para controlar después contra la liquidación de TOBA.',
 'Fondo inicial (efectivo con el que arranca el turno)':'Efectivo que hay en la caja al abrir el turno. No es una venta: se descuenta al controlar el cierre.',
 'Fondo inicial':'Efectivo que hay en la caja al abrir el turno. No es una venta: se descuenta al controlar el cierre.',
 'Efectivo esperado':'Lo que debería haber según el sistema: fondo inicial más cobros en efectivo menos egresos.',
 'Efectivo contado en caja':'Lo que contaste físicamente al cerrar. Se compara con el efectivo esperado y la diferencia queda registrada.',
 'Efectivo recontado por el dueño':'Al controlar el cierre el Dueño vuelve a contar el efectivo. Si no coincide, la diferencia queda registrada con su motivo.',
 'Se deja de fondo para el próximo turno':'Efectivo que queda en la caja para arrancar el turno siguiente.',
 'Cheques físicos esperados':'Cheques en papel que deberían estar en la caja según los cobros del turno.',
 'Cheques físicos contados: total en $':'Suma de los cheques en papel que contaste al cerrar.',
 'Cantidad de cheques contados':'Cuántos cheques en papel hay físicamente en la caja.',
 'Fecha de impacto del cobro':'Día en que el dinero entra de verdad (por ejemplo, la acreditación de una transferencia).',
 'Importe que efectivamente ingresó ($)':'Lo que llegó realmente a la cuenta. Si es distinto de lo esperado, la diferencia queda registrada.',
 'Interés por demora':'Interés que se cobra cuando el cliente paga tarde su cuenta corriente.',
 'Tarjeta (POSNET TOBA)':'Cobro por el POSNET de TOBA: lo cobra y lo factura TOBA, no entra a la caja ni a los bancos de Peuser.',
 'Tarjeta TOBA':'Tarjeta cobrada por el POSNET de TOBA: lo cobra y lo factura TOBA, no entra a la caja de Peuser.',
 'Recargo %':'Interés del plan que se suma a lo que paga el cliente.',
 'Recargo (%)':'Interés del plan que se suma a lo que paga el cliente.',
 // Clientes y proveedores
 'Límite de crédito':'Lo máximo que el cliente puede deber en cuenta corriente. Una venta que lo supere no se puede hacer a cuenta corriente.',
 'Descuento por pagar a tiempo (%)':'Lo que descuenta el proveedor si se le paga toda la compra dentro del plazo. El plazo corre desde que llega toda la mercadería. Se aplica al registrar el pago; si vence, se debe el total.',
 '¿Cómo se paga?':'Todo junto, o una parte cuando llega la mercadería y el resto en cuotas. Cada cuota tiene su importe y su vencimiento.',
 'IVA de la boleta':'El IVA con el que el proveedor hizo esta boleta: 0%, 10,5% o 21%. Vale para todos sus artículos y puede cambiar de una compra a otra.',
 'Condición de IVA':'Situación del cliente ante AFIP (consumidor final, monotributista, responsable inscripto, exento). Define el tipo de factura.',
 'DNI / CUIT':'Documento para la factura. Para un responsable inscripto se usa el CUIT.',
 'N° de cliente':'Número del cliente, para encontrarlo rápido y en la cuenta corriente.',
 'Plazo de pago (días)':'Días para pagar esta compra o factura. Con esto se calcula su vencimiento.',
 'Plazo (días)':'Días para pagar. Con esto se calcula el vencimiento.',
 'Flete de la compra (opcional)':'Lo que cuesta traer la compra: un monto fijo o un porcentaje del neto. Se suma al costo de los artículos para conocer el costo real.',
 'Llegada estimada del material':'Cuándo se espera que llegue la compra. Sirve para avisar a los clientes que esperan el material.',
 // Transporte y logística
 '% chofer (fletes)':'Porcentaje del flete que le corresponde al chofer en su liquidación.',
 'Retención AFIP %':'Porcentaje que se le retiene al chofer por AFIP en la liquidación.',
 'Pago por viaje corralón':'Monto fijo que se le paga al chofer por cada viaje de reparto del corralón.',
 'Flete rural ($ por km)':'Lo que se cobra por cada kilómetro de camino rural, además del flete de la zona.',
 'Distancia del camino rural (km)':'Kilómetros de camino rural hasta la obra. Se multiplican por el precio del flete rural.',
 'Flete proporcional por defecto (%)':'Porcentaje del valor de la compra que se propone como flete cuando no se carga un flete fijo.',
 'Capacidad (kg)':'Carga máxima del camión.',
 'Tara (kg)':'Peso del camión vacío.',
 'Tara (toneladas)':'Peso del camión vacío.',
 'Bruto (kg)':'Peso del camión cargado. Neto = bruto − tara.',
 'Neto (toneladas)':'Peso de la carga: bruto menos tara.',
 'Tarifa ($ por tonelada)':'Lo que se cobra por cada tonelada transportada.',
 'Geolocalización (para el chofer)':'Ubicación de la obra en el mapa, para que el chofer llegue sin perderse.',
 'Geolocalización de la obra':'Ubicación de la obra en el mapa, para que el chofer llegue sin perderse.',
 // Calculadora
 'Desperdicio (%)':'Material de más que se suma por cortes, roturas y sobrantes.',
 'Espesor sugerido (cm)':'Espesor con el que se calcula la cantidad de material por metro cuadrado.',
 // Libro IVA
 'De ello 0%':'Parte del neto que corresponde a artículos con IVA 0%: no lleva IVA.',
 'IVA 10,5%':'IVA incluido en los artículos con alícuota 10,5%.',
 'IVA 21%':'IVA incluido en los artículos con alícuota 21% y en el flete.',
};
const normalize=(text:string)=>text.replace(/\s+/g,' ').trim();
export function fieldHelpText(label:string):string|undefined{return FIELD_HELP[normalize(label)];}
const escapeAttr=(text:string)=>text.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
/** Botón «?» para usar a mano en el HTML de una pantalla (cuando el texto no es una etiqueta con título fijo). */
export function helpButton(text:string):string{return '<button type="button" class="ayuda-tip" data-ayuda="'+escapeAttr(text)+'" aria-label="Ayuda: '+escapeAttr(text)+'"></button>';}
/** Agrega el «?» a las etiquetas y encabezados que tienen ayuda. Es idempotente. */
export function markFieldHelp(root:any):void{
 if(!root?.querySelectorAll)return;
 const targets:any[]=root.matches?.('label,th')?[root]:[];
 root.querySelectorAll('label,th').forEach((el:any)=>targets.push(el));
 for(const el of targets){
  if(el.dataset?.ayuda!==undefined||el.querySelector('.ayuda-tip'))continue;
  const text=fieldHelpText(el.textContent||'');
  if(!text)continue;
  el.dataset.ayuda='';
  const tip=el.ownerDocument.createElement('button');
  tip.type='button';tip.className='ayuda-tip';tip.dataset.ayuda=text;tip.setAttribute('aria-label','Ayuda: '+text);
  el.appendChild(tip);
 }
}
/** Un solo globo flotante para toda la aplicación: mouse, toque o teclado. Escape lo cierra. */
export function installFieldHelp(doc:Document):void{
 if((doc as any).__ayudaInstalada)return;(doc as any).__ayudaInstalada=true;
 let pop:HTMLElement|null=null,owner:HTMLElement|null=null,pinned=false;
 const hide=()=>{if(pop)pop.hidden=true;owner?.removeAttribute('aria-describedby');owner=null;pinned=false;};
 const show=(tip:HTMLElement)=>{
  if(!pop){pop=doc.createElement('div');pop.id='ayuda-pop';pop.setAttribute('role','tooltip');doc.body.appendChild(pop);}
  pop.textContent=tip.dataset.ayuda||'';pop.hidden=false;owner=tip;tip.setAttribute('aria-describedby','ayuda-pop');
  const r=tip.getBoundingClientRect(),w=pop.offsetWidth,h=pop.offsetHeight,vw=doc.documentElement.clientWidth;
  const left=Math.max(8,Math.min(vw-w-8,r.left+r.width/2-w/2));
  const top=r.top-h-8>=8?r.top-h-8:r.bottom+8;
  pop.style.left=left+'px';pop.style.top=top+'px';
 };
 const tipOf=(e:Event)=>(e.target as any)?.closest?.('.ayuda-tip') as HTMLElement|null;
 doc.addEventListener('mouseover',e=>{const t=tipOf(e);if(t&&!pinned)show(t);});
 doc.addEventListener('mouseout',e=>{const t=tipOf(e);if(t&&!pinned&&t===owner)hide();});
 doc.addEventListener('focusin',e=>{const t=tipOf(e);if(t)show(t);else if(owner&&!pinned)hide();});
 doc.addEventListener('focusout',e=>{const t=tipOf(e);if(t&&t===owner)hide();});
 // En captura: el «?» no activa la etiqueta, el orden de la tabla ni otro clic de la pantalla.
 doc.addEventListener('click',e=>{const t=tipOf(e);if(t){e.preventDefault();e.stopPropagation();if(pinned&&owner===t)hide();else{show(t);pinned=true;}}else if(pinned)hide();},true);
 doc.addEventListener('keydown',e=>{if((e as KeyboardEvent).key==='Escape'&&owner&&pop&&!pop.hidden){e.stopPropagation();hide();}},true);
 doc.addEventListener('scroll',()=>{if(owner)hide();},true);
}
