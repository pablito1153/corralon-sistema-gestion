/** Responde la confirmación propia del sistema con globalThis.confirm, que cada prueba define. */
export function answerConfirmations(window){
  const observer=new window.MutationObserver(()=>{
    const overlay=window.document.getElementById('confirm-overlay');
    if(!overlay?.classList.contains('open'))return;
    const motivo=window.document.getElementById('confirm-motivo');
    if(motivo&&!window.document.getElementById('confirm-motivo-wrap').hidden&&!motivo.value)motivo.value=globalThis.__motivoConfirmacion??'Motivo de prueba automatizada';
    const ok=globalThis.confirm(window.document.getElementById('confirm-msg').textContent);
    window.document.getElementById(ok?'confirm-ok':'confirm-cancel').click();
  });
  observer.observe(window.document,{subtree:true,attributes:true,attributeFilter:['class']});
  return observer;
}
