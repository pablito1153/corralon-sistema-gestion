-- 23/12/2026 · «Corregir venta»: agregar lo que se olvidó cargar y acomodar los importes cobrados de una venta ya cobrada.
-- Solo Dueño y Administrador general. Todo se resuelve acá, en una sola transacción: el navegador manda qué se agrega y
-- cómo se cobró, y el servidor calcula precio, stock, caja y cierre. Solo se guarda si lo vendido es igual a lo cobrado.
--  · La venta conserva su número y su fecha; lo que había antes queda en metadata.correcciones y en la auditoría.
--  · Los cobros corregidos cuentan en el día y en la caja en que se cobraron. Si ese turno ya se cerró, el cierre recibe un
--    evento «correccion_venta»: sus números originales no se tocan.
create or replace function pg_temp.patch_function(signature text,replacements text[]) returns void language plpgsql as $$
declare d text=replace(pg_get_functiondef(signature::regprocedure),E'\r','');i int;a text;b text;
begin
 for i in 1..array_length(replacements,1) by 2 loop
  a=replace(replacements[i],E'\r','');b=replace(replacements[i+1],E'\r','');
  if position(a in d)=0 then raise exception 'Patrón no encontrado en %: %',signature,a;end if;
  if (length(d)-length(replace(d,a,'')))<>length(a) then raise exception 'Patrón ambiguo (aparece más de una vez) en %: %',signature,a;end if;
  d=replace(d,a,b);
 end loop;
 execute d;
end $$;

-- Las reglas comunes protegen las ventas cobradas. correct_sale es la única que las cambia: el permiso se abre con una marca
-- de la propia transacción que solo pone esa función. Desde commit_business_operation 'sale.correct' sigue siendo rechazada.
select pg_temp.patch_function('business_internal.operation_guard()',array[
 $a$ if not business_internal.operation_table_allowed(operation,tg_table_name) then$a$,
 $b$ if current_setting('peuser.sale_correct',true)='on' and operation='sale.correct' and tg_op in('INSERT','UPDATE')
  and tg_table_name in('ventas','venta_items','venta_pagos','movimientos_caja','caja_movimientos','cierres_caja','stock_sucursal','movimientos_stock','entregas','entrega_items') then return new;end if;
 if not business_internal.operation_table_allowed(operation,tg_table_name) then$b$]);

create or replace function public.correct_sale(payload jsonb,request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 editable constant text[]=array['Efectivo','Transferencia','Billetera virtual / QR'];
 rol text;actor text;num bigint;s public.ventas;reason text;fingerprint text;receipt business_internal.mutation_receipts;rev bigint;response_value jsonb;
 stamp timestamptz=clock_timestamp();hoy date=(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires')::date;
 dia text=to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','DD/MM/YYYY');hora_txt text=to_char(clock_timestamp() at time zone 'America/Argentina/Buenos_Aires','HH24:MI');
 fix_id text='cv_'||replace(gen_random_uuid()::text,'-','');
 it jsonb;line public.venta_items;prod public.productos;qty numeric;canon jsonb;new_line_id text;left_stock numeric;desp text;ent public.entregas;pos integer;added jsonb='[]';
 pg jsonb;pay public.venta_pagos;mov public.movimientos_caja;base_pay public.venta_pagos;base_mov public.movimientos_caja;pay_id text;medium text;amount numeric;extra numeric;md jsonb;pmd jsonb;dif jsonb;
 acred text;ref text;people jsonb;chg jsonb;changes_pay jsonb='[]';cm record;box text;
 sub numeric;disc numeric;ship numeric;new_total numeric;credit numeric;paid numeric;media text[];before_value jsonb;old_paid numeric;
 c record;hits jsonb;cash_delta numeric;
begin
 perform public.get_business_identity();
 select p.rol_id,p.nombre into rol,actor from public.perfiles p where p.id=auth.uid() and p.activo;
 if rol is null or rol not in('dueno','admin_general') then raise exception 'Solo el Dueño o el Administrador general pueden corregir una venta cobrada.' using errcode='42501';end if;
 if request_id is null or jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>200000
  or jsonb_typeof(coalesce(payload->'items','[]'))<>'array' or jsonb_typeof(coalesce(payload->'pagos','[]'))<>'array'
  or jsonb_array_length(coalesce(payload->'items','[]'))>100 or jsonb_array_length(coalesce(payload->'pagos','[]'))>30 then raise exception 'Solicitud inválida.' using errcode='22023';end if;
 fingerprint=encode(sha256(convert_to('sale.correct'||payload::text,'UTF8')),'hex');
 perform pg_advisory_xact_lock(17052028);
 select * into receipt from business_internal.mutation_receipts r where r.request_id=correct_sale.request_id;
 if found then
  if receipt.user_id is distinct from auth.uid() or receipt.operation is distinct from 'sale.correct' or receipt.request_hash is distinct from fingerprint then raise exception 'El identificador pertenece a otra solicitud.' using errcode='42501';end if;
  return receipt.response;
 end if;
 select revision into rev from public.business_revision where id for update;

 num=(payload->>'numero')::bigint;
 select * into s from public.ventas where numero=num for update;
 if s.numero is null then raise exception 'La venta no existe.' using errcode='22023';end if;
 if not public.business_branch_allowed(s.sucursal) then raise exception 'No tenés acceso a esta sucursal.' using errcode='42501';end if;
 if s.estado<>'pagado' then raise exception 'Solo se corrige una venta ya cobrada por completo.' using errcode='22023';end if;
 if s.modalidad='acopio' or s.metadata->>'acopioId' is not null then raise exception 'Una venta dejada en acopio no se corrige desde acá.' using errcode='22023';end if;
 reason=btrim(coalesce(payload->>'motivo',''));
 if length(reason)<10 then raise exception 'Escribí el motivo de la corrección (mínimo 10 caracteres).' using errcode='22023';end if;
 if length(reason)>500 then raise exception 'El motivo es demasiado largo.' using errcode='22023';end if;
 select coalesce(sum(p.monto),0) into old_paid from public.venta_pagos p where p.venta_numero=num and p.medio<>'Nota de crédito';
 if (payload->'antes'->>'total')::numeric is distinct from s.total or (payload->'antes'->>'cobrado')::numeric is distinct from old_paid then
  raise exception 'La venta cambió mientras la corregías. Volvé a abrirla.' using errcode='PT409';end if;
 before_value=jsonb_build_object('subtotal',s.subtotal,'descuento',s.descuento,'total',s.total,'medioPago',s.medio_pago,
  'pagos',(select coalesce(jsonb_agg(jsonb_build_object('medio',p.medio,'monto',p.monto) order by p.orden),'[]') from public.venta_pagos p where p.venta_numero=num));

 perform set_config('peuser.operation','sale.correct',true);perform set_config('peuser.request_id',request_id::text,true);
 perform set_config('peuser.operation_context','{}',true);perform set_config('peuser.sale_correct','on',true);

 -- 1) Artículos que faltaban: un renglón nuevo al precio de lista de hoy, o más cantidad de uno que ya estaba (a su precio).
 for it in select value from jsonb_array_elements(coalesce(payload->'items','[]')) loop
  qty=(it->>'cantidad')::numeric;
  if not business_internal.finite_amount(qty) or qty<=0 or qty<>round(qty,2) then raise exception 'La cantidad a agregar no es válida.' using errcode='22023';end if;
  line=null;
  if it->>'itemId' is not null then
   select * into line from public.venta_items where id=it->>'itemId' and venta_numero=num;
   if line.id is null then raise exception 'El artículo no pertenece a esta venta.' using errcode='22023';end if;
   if coalesce(line.es_combo,false) then raise exception 'La cantidad de un combo no se corrige desde acá.' using errcode='22023';end if;
  end if;
  select * into prod from public.productos where codigo=coalesce(line.codigo,it->>'codigo');
  if prod.codigo is null then raise exception 'El artículo no existe.' using errcode='22023';end if;
  -- La mercadería ya salió: se descuenta del stock físico de la sucursal de la venta.
  update public.stock_sucursal set cantidad=cantidad-qty where producto_codigo=prod.codigo and sucursal=s.sucursal and cantidad>=qty returning cantidad into left_stock;
  if not found then
   raise exception 'No alcanza el stock de «%» en esta sucursal (hay %). Registrá primero el ingreso.',prod.nombre,coalesce((select cantidad from public.stock_sucursal where producto_codigo=prod.codigo and sucursal=s.sucursal),0) using errcode='22023';end if;
  insert into public.movimientos_stock(id,codigo,tipo,cantidad,sucursal,usuario,observacion,fecha,hora,metadata)
   values('ms_'||replace(gen_random_uuid()::text,'-',''),prod.codigo,'egreso',qty,s.sucursal,actor,'Venta pedido #'||num||' (corrección)',hoy,hora_txt,jsonb_build_object('correccionId',fix_id));
  if line.id is not null then
   update public.venta_items set cantidad=cantidad+qty,metadata=coalesce(metadata,'{}')||jsonb_build_object('agregados',coalesce(metadata->'agregados','[]')||jsonb_build_array(jsonb_build_object('cantidad',qty,'en',stamp)))
    where id=line.id returning * into line;
   desp=line.metadata->>'despacho';
  else
   if exists(select 1 from public.venta_items where venta_numero=num and codigo=prod.codigo and not coalesce(es_combo,false)) then raise exception '«%» ya está en la venta: subile la cantidad.',prod.nombre using errcode='22023';end if;
   desp=it->>'despacho';if desp is null or desp not in('mostrador','galpon') then desp='galpon';end if;
   select count(*) into pos from public.venta_items where venta_numero=num;new_line_id=format('[%s,%s]',num,pos);
   canon=business_internal.canonical_line(jsonb_build_object('id',new_line_id,'venta_numero',num,'codigo',prod.codigo,'cantidad',qty,'precio',it->'precio','costo',0,'es_combo',false,'metadata',jsonb_build_object('ventaStock',true,'despacho',desp)),'pos',null);
   insert into public.venta_items(id,venta_numero,orden,codigo,nombre,cantidad,precio,costo,es_combo,componentes,metadata)
    values(new_line_id,num,pos,prod.codigo,prod.nombre,qty,(canon->>'precio')::numeric,(canon->>'costo')::numeric,false,'[]',
     (canon->'metadata')||jsonb_build_object('agregados',jsonb_build_array(jsonb_build_object('cantidad',qty,'en',stamp)))) returning * into line;
  end if;
  -- Se suma a la entrega de esa venta que sale por el mismo despacho (o a la que haya), para que el remito también quede bien.
  ent=null;
  select * into ent from public.entregas e where e.pedido_numero=num and e.estado<>'cancelado'
   order by (exists(select 1 from public.entrega_items x where x.entrega_id=e.id and x.codigo=prod.codigo)) desc,(e.metadata->>'despacho' is not distinct from desp and e.metadata->>'tipo'='inmediata') desc,(e.metadata->>'despacho' is not distinct from desp) desc,e.orden limit 1;
  if ent.id is not null then
   update public.entrega_items set cantidad=cantidad+qty where id=(select x.id from public.entrega_items x where x.entrega_id=ent.id and x.codigo=prod.codigo and not coalesce((x.metadata->>'esCombo')::boolean,false) order by x.orden limit 1);
   if not found then
    select count(*) into pos from public.entrega_items where entrega_id=ent.id;
    insert into public.entrega_items(id,entrega_id,orden,codigo,nombre,cantidad,precio,costo,metadata) values(format('[%s,%s]',to_jsonb(ent.id)::text,pos),ent.id,pos,prod.codigo,prod.nombre,qty,line.precio,line.costo,line.metadata-'agregados'-'costo');
   end if;
   update public.entregas set historial=coalesce(historial,'[]')||jsonb_build_array(jsonb_build_object('estado',estado,'fecha',dia,'usuario',actor,'detalle','Corrección de la venta: se agregó '||qty||' de '||prod.nombre)) where id=ent.id;
   if (it->>'itemId') is null then update public.venta_items set metadata=metadata||jsonb_build_object('retira',coalesce(ent.metadata->>'tipo','inmediata')='inmediata') where id=line.id;end if;
  end if;
  added=added||jsonb_build_array(jsonb_build_object('codigo',prod.codigo,'nombre',prod.nombre,'cantidad',qty,'precio',line.precio,'nuevo',it->>'itemId' is null));
 end loop;

 -- 2) Cobros. El cobro de referencia es el último de la venta: lo que se agregue va a ese mismo día y a esa misma caja.
 select p.* into base_pay from public.venta_pagos p where p.venta_numero=num and p.medio<>'Nota de crédito' and p.metadata->>'movimientoId' is not null order by p.orden desc limit 1;
 if base_pay.id is not null then select * into base_mov from public.movimientos_caja where id=base_pay.metadata->>'movimientoId';end if;
 for pg in select value from jsonb_array_elements(coalesce(payload->'pagos','[]')) loop
  medium=pg->>'medio';amount=(pg->>'monto')::numeric;pay=null;mov=null;
  if not business_internal.finite_amount(amount) or amount<=0 or amount<>round(amount,2) then raise exception 'Cada cobro necesita un importe mayor a cero.' using errcode='22023';end if;
  ref=nullif(left(btrim(coalesce(pg->>'referencia','')),100),'');
  people=jsonb_strip_nulls(jsonb_build_object('ordenante',nullif(left(btrim(coalesce(pg->>'ordenante','')),120),''),'aliasId',nullif(left(btrim(coalesce(pg->>'aliasId','')),80),''),'alias',nullif(left(btrim(coalesce(pg->>'alias','')),120),'')));
  if pg->>'id' is not null then
   select * into pay from public.venta_pagos where id=pg->>'id' and venta_numero=num;
   if pay.id is null then raise exception 'El cobro no pertenece a esta venta.' using errcode='22023';end if;
   if pay.medio=medium and pay.monto=amount then continue;end if;
   select * into mov from public.movimientos_caja where id=pay.metadata->>'movimientoId' for update;
   if mov.id is null or not(pay.medio=any(editable) or pay.medio='Tarjeta') or mov.metadata ? 'toba' then raise exception 'Un cobro con % no se corrige desde acá.',pay.medio using errcode='22023';end if;
   if pay.medio='Tarjeta' and medium<>'Tarjeta' or pay.medio<>'Tarjeta' and not medium=any(editable) then raise exception 'Ese cambio de medio de pago no se puede hacer.' using errcode='22023';end if;
   if mov.acreditacion='rechazada' then raise exception 'Esa transferencia no impactó y ya se cargó como deuda del cliente: no se corrige.' using errcode='22023';end if;
   if mov.acreditacion='acreditada' and medium<>pay.medio then raise exception 'Esa transferencia ya está acreditada: revertí la acreditación antes de cambiarle el medio de pago.' using errcode='22023';end if;
   md=coalesce(mov.metadata,'{}');dif=md->'diferencia';
   if dif is not null then
    if dif->>'estado'<>'abierta' then raise exception 'La diferencia de esa transferencia ya se resolvió: su importe no se corrige.' using errcode='22023';end if;
    if (dif->>'recibido')::numeric<>amount then raise exception 'Esa transferencia se acreditó por $ %: poné ese importe.',dif->>'recibido' using errcode='22023';end if;
    -- El importe pasa a ser el que entró: la diferencia deja de existir y queda guardada en la corrección.
    md=md-'diferencia';
   end if;
   extra=case when pay.medio='Tarjeta' and coalesce(mov.monto,0)>0 then round(amount*coalesce(mov.recargo,0)/mov.monto) else coalesce(mov.recargo,0) end;
   acred=case when medium=pay.medio then mov.acreditacion when medium='Efectivo' then null else 'pendiente' end;
   ref=case when medium=pay.medio then mov.referencia when medium='Efectivo' then null else coalesce(ref,'') end;
   if medium<>pay.medio then md=md-array['ordenante','ordenanteEsCliente','aliasId','alias'];if medium<>'Efectivo' then md=md||people;end if;end if;
   md=md||jsonb_build_object('correcciones',coalesce(md->'correcciones','[]')||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id',fix_id,'medio',pay.medio,'monto',pay.monto,'recargo',mov.recargo,'diferencia',dif,'usuario',actor,'usuarioId',auth.uid(),'fecha',dia,'hora',hora_txt,'motivo',reason))));
   update public.movimientos_caja set medio_pago=medium,monto=amount,recargo=extra,acreditacion=acred,referencia=ref,metadata=md where id=mov.id;
   pmd=coalesce(pay.metadata,'{}');
   if medium<>pay.medio then pmd=pmd-array['ordenante','ordenanteEsCliente','aliasId','alias'];if medium<>'Efectivo' then pmd=pmd||people;end if;end if;
   update public.venta_pagos set medio=medium,monto=amount,recargo=extra,referencia=ref,metadata=pmd where id=pay.id;
   for cm in select x.* from public.caja_movimientos x where x.metadata->>'movimientoId'=mov.id loop
    pmd=(cm.metadata-array['ordenante','alias','acreditacion','referencia','recargo'])||jsonb_strip_nulls(jsonb_build_object('acreditacion',acred,'referencia',ref,'ordenante',md->'ordenante','alias',md->'alias'));
    if extra<>0 then pmd=pmd||jsonb_build_object('recargo',extra);end if;
    update public.caja_movimientos set monto=amount,medio_pago=medium,descripcion='Venta pedido #'||num||' ('||medium||') · corregida',metadata=pmd where id=cm.id;
   end loop;
   chg=jsonb_build_object('movimientoId',mov.id,'nuevo',false,'referencia_id',mov.id,'antes',jsonb_build_object('medio',pay.medio,'monto',pay.monto,'recargo',coalesce(mov.recargo,0)),'despues',jsonb_build_object('medio',medium,'monto',amount,'recargo',extra));
  else
   if not medium=any(editable) then raise exception 'Solo se puede agregar efectivo, transferencia o billetera virtual / QR.' using errcode='22023';end if;
   if base_mov.id is null then raise exception 'Esta venta no tiene un cobro de referencia para agregarle otro.' using errcode='22023';end if;
   acred=case when medium='Efectivo' then null else 'pendiente' end;if medium='Efectivo' then ref=null;people='{}';else ref=coalesce(ref,'');end if;
   select count(*) into pos from public.venta_pagos where venta_numero=num;pay_id=format('[%s,%s]',num,pos);
   md=people||jsonb_build_object('correcciones',jsonb_build_array(jsonb_build_object('id',fix_id,'agregado',true,'usuario',actor,'usuarioId',auth.uid(),'fecha',dia,'hora',hora_txt,'motivo',reason)));
   insert into public.movimientos_caja(id,pedido_numero,pedido_venta_numero,tipo,canal,sucursal,medio_pago,monto,fecha,hora,usuario,acreditacion,referencia,recargo,metadata)
    values('mc_'||replace(gen_random_uuid()::text,'-',''),num,null,'venta',base_mov.canal,base_mov.sucursal,medium,amount,base_mov.fecha,base_mov.hora,base_mov.usuario,acred,ref,0,md) returning * into mov;
   insert into public.venta_pagos(id,venta_numero,orden,medio,monto,recargo,referencia,metadata)
    values(pay_id,num,pos,medium,amount,0,ref,people||jsonb_strip_nulls(jsonb_build_object('fecha',base_pay.metadata->'fecha','hora',base_pay.metadata->'hora','usuario',base_pay.metadata->'usuario','recibo',base_pay.metadata->'recibo'))||jsonb_build_object('movimientoId',mov.id));
   -- Turno todavía abierto: el cobro entra al mismo turno.
   select x.caja_id into box from public.caja_movimientos x where x.metadata->>'movimientoId'=base_mov.id limit 1;
   if box is not null then
    select count(*) into pos from public.caja_movimientos where caja_id=box;
    insert into public.caja_movimientos(id,caja_id,orden,tipo,descripcion,monto,hora,medio_pago,usuario,metadata)
     values(format('[%s,%s]',to_jsonb(box)::text,pos),box,pos,'venta','Venta pedido #'||num||' ('||medium||') · corregida',amount,base_mov.hora,medium,base_mov.usuario,
      people||jsonb_strip_nulls(jsonb_build_object('movimientoId',mov.id,'clienteId',s.cliente_id,'fecha',to_char(base_mov.fecha,'DD/MM/YYYY'),'acreditacion',acred,'referencia',ref)));
   end if;
   chg=jsonb_build_object('movimientoId',mov.id,'nuevo',true,'referencia_id',base_mov.id,'hora',base_mov.hora,'usuario',base_mov.usuario,'despues',jsonb_build_object('medio',medium,'monto',amount,'recargo',0));
  end if;
  changes_pay=changes_pay||jsonb_build_array(chg);
 end loop;
 if jsonb_array_length(added)=0 and jsonb_array_length(changes_pay)=0 then raise exception 'No hay nada para corregir.' using errcode='22023';end if;

 -- 3) Total con la misma cuenta que al emitir, y la condición para guardar: vendido = cobrado.
 select round(coalesce(sum(cantidad*precio),0)) into sub from public.venta_items where venta_numero=num;
 if jsonb_array_length(added)=0 then sub=s.subtotal;disc=s.descuento;new_total=s.total;
 else disc=round(sub*coalesce(s.descuento_pct,0)/100);ship=s.total-s.subtotal+s.descuento;new_total=sub-disc+ship;end if;
 credit=coalesce((s.metadata->'creditoNC'->>'monto')::numeric,0);
 select coalesce(sum(monto),0) into paid from public.venta_pagos where venta_numero=num and medio<>'Nota de crédito';
 if round(paid,2)<>round(greatest(0,new_total-credit),2) then
  raise exception 'Lo vendido ($ %) y lo cobrado ($ %) no coinciden.',round(greatest(0,new_total-credit),2),round(paid,2) using errcode='22023';end if;
 select array_agg(distinct medio) into media from public.venta_pagos where venta_numero=num;
 update public.ventas set subtotal=sub,descuento=disc,total=new_total,medio_pago=case when cardinality(media)=1 then media[1] else 'Mixto' end,
  metadata=coalesce(metadata,'{}')||jsonb_build_object('correcciones',coalesce(metadata->'correcciones','[]')||jsonb_build_array(jsonb_build_object('id',fix_id,'motivo',reason,'usuario',actor,'usuarioId',auth.uid(),'fecha',dia,'hora',hora_txt,'instante',stamp,
   'antes',before_value,'agregados',added,'despues',jsonb_build_object('total',new_total,'pagos',(select coalesce(jsonb_agg(jsonb_build_object('medio',p.medio,'monto',p.monto) order by p.orden),'[]') from public.venta_pagos p where p.venta_numero=num))))) where numero=num;

 -- 4) Turnos ya cerrados: el cierre conserva sus números y recibe la corrección como evento.
 for c in select x.id,x.metadata from public.cierres_caja x where x.sucursal=s.sucursal and exists(select 1 from jsonb_array_elements(changes_pay) e where
   x.metadata->'detalleCierre'->'rows' @> jsonb_build_array(jsonb_build_object('sourceId',e->>'referencia_id'))
   or x.metadata->'eventos' @> jsonb_build_array(jsonb_build_object('tipo','correccion_venta','cambios',jsonb_build_array(jsonb_build_object('movimientoId',e->>'referencia_id'))))) for update loop
  select jsonb_agg(e-'referencia_id'),
   coalesce(sum(case when e->'despues'->>'medio'='Efectivo' then (e->'despues'->>'monto')::numeric+(e->'despues'->>'recargo')::numeric else 0 end-case when e->'antes'->>'medio'='Efectivo' then (e->'antes'->>'monto')::numeric+(e->'antes'->>'recargo')::numeric else 0 end),0)
   into hits,cash_delta from jsonb_array_elements(changes_pay) e where c.metadata->'detalleCierre'->'rows' @> jsonb_build_array(jsonb_build_object('sourceId',e->>'referencia_id'))
    or c.metadata->'eventos' @> jsonb_build_array(jsonb_build_object('tipo','correccion_venta','cambios',jsonb_build_array(jsonb_build_object('movimientoId',e->>'referencia_id'))));
  update public.cierres_caja set metadata=c.metadata||jsonb_build_object('eventos',coalesce(c.metadata->'eventos','[]')||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'tipo','correccion_venta','pedidoNumero',num,'cambios',hits,'efectivo',round(cash_delta,2),'motivo',reason,
   'usuarioId',auth.uid(),'usuario',actor,'fecha',dia,'hora',hora_txt,'instante',stamp))) where id=c.id;
 end loop;

 perform business_internal.validate_security_amounts();
 set constraints all immediate;
 update public.business_revision set revision=rev+1,updated_at=now() where id;
 response_value=jsonb_build_object('revision',rev+1,'operation','sale.correct','total',new_total);
 insert into business_internal.mutation_receipts(request_id,user_id,revision,created_at,response,operation,request_hash) values(correct_sale.request_id,auth.uid(),rev+1,now(),response_value,'sale.correct',fingerprint);
 perform set_config('peuser.sale_correct','',true);perform set_config('peuser.operation','',true);perform set_config('peuser.request_id','',true);perform set_config('peuser.operation_context','',true);
 return response_value;
end $$;
revoke all on function public.correct_sale(jsonb,uuid) from public,anon;
grant execute on function public.correct_sale(jsonb,uuid) to authenticated;
