/** Text/vector output. Delivery copies share A4 only when their measured print layout fits. */
export const THERMAL_WIDTH_MM=55;
export const DELIVERY_PRINT={widthMm:186,heightMm:273,gapMm:8,safetyMm:2} as const;
export function deliveryCopiesFit(heightsPx:number[],pxPerMm=96/25.4):boolean{
 return heightsPx.length===2&&Number.isFinite(pxPerMm)&&pxPerMm>0&&
  heightsPx.every(height=>Number.isFinite(height)&&height>0)&&
  heightsPx.reduce((sum,height)=>sum+height,0)/pxPerMm+DELIVERY_PRINT.gapMm<=DELIVERY_PRINT.heightMm-DELIVERY_PRINT.safetyMm;
}
export function thermalPageCss(heightsPx:number[]):string{
 const valid=heightsPx.filter(height=>Number.isFinite(height)&&height>0);
 // Four millimeters of feed avoid clipping the final baseline/signature at a cut.
 const height=valid.length?Math.max(30,Math.ceil(Math.max(...valid)*25.4/96)+4):200;
 return '@page thermal { size: '+THERMAL_WIDTH_MM+'mm '+height+'mm; margin: 0; }';
}
function prepareDeliveryPrint(doc:Document):void{
 for(const group of doc.querySelectorAll<HTMLElement>('.delivery-print')){
  const copies=Array.from(group.children).filter((node):node is HTMLElement=>node instanceof (doc.defaultView?.HTMLElement??HTMLElement)&&node.classList.contains('delivery-copy'));
  const measure=doc.createElement('div');measure.className='delivery-print';measure.dataset.layout='separate';measure.setAttribute('aria-hidden','true');
  // Same width and type styles as paper, independent of the current viewport or preview zoom.
  measure.style.cssText='position:absolute;left:-100000px;top:0;width:'+DELIVERY_PRINT.widthMm+'mm;max-width:none;margin:0;visibility:hidden;pointer-events:none;';
  copies.forEach(copy=>measure.appendChild(copy.cloneNode(true)));
  let together=false;
  try{
   doc.body.appendChild(measure);
   const pxPerMm=measure.getBoundingClientRect().width/DELIVERY_PRINT.widthMm;
   together=deliveryCopiesFit(Array.from(measure.children).map(copy=>copy.getBoundingClientRect().height),pxPerMm);
  }finally{measure.remove();}
  group.dataset.layout=together?'together':'separate';
  const note=group.previousElementSibling;
  if(note?.hasAttribute('data-delivery-layout-note'))note.textContent=together
   ?'Impresión automática: original y duplicado en una hoja A4.'
   :'Impresión automática: cada copia comienza en una hoja A4.';
 }
}
export function prepareDocumentPrint(doc:Document):void{
 prepareDeliveryPrint(doc);
 const tickets=Array.from(doc.querySelectorAll<HTMLElement>('.print-doc.ticket'));
 const existing=doc.getElementById('thermal-page-size');
 if(!tickets.length){existing?.remove();return;}
 const style=existing??doc.createElement('style');style.id='thermal-page-size';
 style.textContent=thermalPageCss(tickets.map(ticket=>ticket.getBoundingClientRect().height));
 if(!style.parentNode)doc.head.appendChild(style);
}
