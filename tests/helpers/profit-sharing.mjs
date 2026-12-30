/** Imita profit_sharing_load / profit_sharing_save (20261223183427_reparto_ganancias.sql) para las pruebas de pantalla. Las reglas reales se prueban en supabase/tests/reparto-ganancias.sql. */
export function profitSharing(data,profile,name,args={}){
 const r=data.reparto??={socios:[],gastos:[],retiros:[],meses:[]},fail=(code,message)=>{throw Object.assign(new Error(message),{code});},owner=profile.rol_id==='dueno';
 if(name==='profit_sharing_save'){
  if(!owner)fail('42501','Solo el Dueño maneja el reparto de ganancias.');
  const {action,payload:p}=structuredClone(args),put=(list,row)=>{const i=list.findIndex(x=>x.id===row.id);if(i<0)list.push(row);else list[i]=row;};
  if(action==='socio.guardar'){const next=r.socios.filter(s=>s.id!==p.id).concat({...p,perfilId:p.perfilId||null});if(next.filter(s=>s.activo).reduce((a,s)=>a+s.porcentaje,0)>100)fail('22023','Los porcentajes de los socios no pueden pasar de 100%.');put(r.socios,next.at(-1));}
  else if(action==='gasto.guardar')put(r.gastos,{...p,anulado:false});
  else if(action==='retiro.guardar'){const m=p.manualId&&data.tables.movimientos_manuales.find(x=>x.id===p.manualId);put(r.retiros,{...p,manualId:p.manualId||null,...(m?{monto:Number(m.monto),fecha:String(m.fecha).slice(0,10),detalle:m.descripcion}:{}),anulado:false});}
  else if(action==='gasto.anular')r.gastos.find(x=>x.id===p.id).anulado=true;
  else if(action==='retiro.anular')r.retiros.find(x=>x.id===p.id).anulado=true;
  else if(action==='mes.cerrar'){if(p.revision!==data.revision)fail('PT409','Hubo movimientos nuevos mientras revisabas. Volvé a mirar la cuenta y cerrá.');const {revision:_,...mes}=p;r.meses.push({...mes,cerradoEn:new Date().toISOString(),cerradoPor:profile.nombre});}
  else if(action==='mes.reabrir'){if(r.meses.at(-1)?.periodo!==p.periodo)fail('22023','Solo se puede reabrir el último mes cerrado.');r.meses.pop();}
  else fail('22023','Acción desconocida.');
 }
 if(owner||profile.rol_id==='dueno_lectura')return structuredClone({dueno:true,...r});
 const me=r.socios.find(s=>s.perfilId===profile.id);if(!me)fail('42501','Tu usuario no está vinculado a un socio.');
 return structuredClone({dueno:false,nombre:me.nombre,porcentaje:me.porcentaje,activo:me.activo,
  meses:r.meses.flatMap(m=>m.partes.filter(p=>p.socioId===me.id).map(p=>({periodo:m.periodo,distribuible:m.distribuible,porcentaje:p.porcentaje,monto:p.monto}))),
  retiros:r.retiros.filter(x=>x.socioId===me.id&&!x.anulado).map(({fecha,monto,detalle})=>({fecha,monto,detalle}))});
}
