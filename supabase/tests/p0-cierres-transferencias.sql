-- P0 · R28 + R30 + R31 (D13, D14): ajustes de rendición, conciliación y estados de transferencia.
-- Corre SOLO contra una base descartable (scripts/test-security-sql.mjs); todo se revierte al final.
\i tests/sql/p0-helpers.sql
\i tests/sql/p0-asserts.sql
\i tests/sql/p0-helpers-cierres.sql
begin;
insert into auth.users(id,email) values('00000000-0000-0000-0000-000000000006','admgen@qa.invalid') on conflict do nothing;
insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales,activo) values('00000000-0000-0000-0000-000000000006','Admin general QA','admgen@qa.invalid','admin_general',true,true);

do $t$
declare r jsonb;c record;ev jsonb;hash_before text;n integer;m record;
begin
 -- Preparación: tres transferencias pendientes y un cierre ya CONTROLADO que las incluye.
 perform pg_temp.seed_transfer('tm1',9601,'tc1',1000);
 perform pg_temp.seed_transfer('tm2',9602,'tc2',500);
 perform pg_temp.seed_transfer('tm3',9603,'tc3',700);
 perform pg_temp.seed_cierre('cz1','controlado',1000,1000,array['tm1','tm2','tm3']);
 select md5(to_jsonb(x)::text) into hash_before from (select id,canal,sucursal,fecha,usuario,turno,contado,esperado,diferencia,monto_inicial,fondo_siguiente,otros_medios,metadata->'detalleCierre' det from public.cierres_caja where id='cz1') x;

 ------------------------------------------------------------------ R31 + R28: estados de la transferencia y conciliación
 -- 1) Acreditada con el importe declarado + evento de conciliación vinculado al cierre original (que no cambia).
 perform pg_temp.login(2);
 r=public.commit_business_operation('transfer.verify',qa.change('movimientos_caja','tm1',jsonb_build_object('acreditacion','acreditada'))||pg_temp.cierre_event('cz1',jsonb_build_object('tipo','conciliacion','movimientoId','tm1')),pg_temp.rev(),gen_random_uuid(),'{}');
 if (select acreditacion from public.movimientos_caja where id='tm1')<>'acreditada' then raise exception '[acreditada] no se acreditó';end if;
 ev=pg_temp.cierre_events('cz1')->0;
 if ev->>'tipo'<>'conciliacion' or ev->>'estado'<>'acreditada' or (ev->>'importeRecibido')::numeric<>1000 or (ev->>'diferencia')::numeric<>0 or ev->>'usuario'<>'Cash QA' then raise exception '[conciliación] evento incorrecto: %',ev;end if;
 if (select estado from public.cierres_caja where id='cz1')<>'controlado' then raise exception '[conciliación] una conciliación no reabre el control';end if;
 if hash_before is distinct from (select md5(to_jsonb(x)::text) from (select id,canal,sucursal,fecha,usuario,turno,contado,esperado,diferencia,monto_inicial,fondo_siguiente,otros_medios,metadata->'detalleCierre' det from public.cierres_caja where id='cz1') x) then raise exception '[inmutable] la rendición original cambió';end if;

 -- 2) Una transferencia no se acredita dos veces ni se revierte; repetir la misma solicitud no duplica el evento (idempotencia).
 perform pg_temp.expect_denied(2,'transfer.verify',qa.change('movimientos_caja','tm1',jsonb_build_object('acreditacion','rechazada','metadata',(select metadata||'{"motivoRechazo":"Intento de revertir una acreditada"}'::jsonb from public.movimientos_caja where id='tm1'))),'{}','22023','%ya fue resuelta%','no hay marcha atrás');
 if jsonb_array_length(pg_temp.cierre_events('cz1'))<>1 then raise exception '[idempotencia] se duplicó el evento';end if;

 -- 3) Acreditada CON DIFERENCIA: registra declarado, recibido, diferencia y motivo; NO genera deuda; queda abierta.
 perform pg_temp.expect_denied(2,'transfer.verify',qa.change('movimientos_caja','tm2',jsonb_build_object('acreditacion','acreditada','metadata',jsonb_build_object('diferencia',jsonb_build_object('recibido',450,'motivo','corto')))),'{}','22023','%exige un motivo%','diferencia sin motivo');
 perform pg_temp.expect_denied(2,'transfer.verify',qa.change('movimientos_caja','tm2',jsonb_build_object('acreditacion','acreditada','metadata',jsonb_build_object('diferencia',jsonb_build_object('recibido',500,'motivo','Sin diferencia real alguna')))),'{}','22023','%no hay diferencia%','importe igual');
 perform pg_temp.expect_denied(2,'transfer.verify',qa.change('movimientos_caja','tm2',jsonb_build_object('acreditacion','acreditada','metadata',jsonb_build_object('diferencia',jsonb_build_object('recibido',450,'motivo','Comisión bancaria descontada'))))||jsonb_build_object('cuenta_corriente_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','["tc2",0]','cliente_id','tc2','fecha',current_date,'tipo','venta','monto',50,'comprobante','#9602','observacion','deuda automática indebida')),'delete','[]'::jsonb)),'{}','42501','%deuda que se vuelve a cargar%','una diferencia no genera deuda automática');
 perform pg_temp.expect_ok(2,'transfer.verify',qa.change('movimientos_caja','tm2',jsonb_build_object('acreditacion','acreditada','metadata',jsonb_build_object('diferencia',jsonb_build_object('recibido',450,'motivo','Comisión bancaria descontada','estado','resuelta','recibido_falso',1))))||pg_temp.cierre_event('cz1',jsonb_build_object('tipo','conciliacion','movimientoId','tm2')),'{}','acreditada con diferencia');
 select * into m from public.movimientos_caja where id='tm2';
 if (m.metadata->'diferencia'->>'declarado')::numeric<>500 or (m.metadata->'diferencia'->>'recibido')::numeric<>450 or (m.metadata->'diferencia'->>'diferencia')::numeric<>-50 or m.metadata->'diferencia'->>'estado'<>'abierta' then raise exception '[diferencia] registro incorrecto (el servidor fija estado y cálculo): %',m.metadata->'diferencia';end if;
 if m.monto<>500 then raise exception '[diferencia] el importe declarado original no debe cambiar';end if;
 if exists(select 1 from public.cuenta_corriente_movimientos where cliente_id='tc2') then raise exception '[diferencia] se generó deuda';end if;
 ev=pg_temp.cierre_events('cz1')->1;
 if ev->>'estado'<>'acreditada_con_diferencia' or (ev->>'importeRecibido')::numeric<>450 or (ev->>'diferencia')::numeric<>-50 then raise exception '[conciliación con diferencia] evento incorrecto: %',ev;end if;

 -- 4) Rechazada: exige motivo; no admite diferencia de importe.
 perform pg_temp.expect_denied(2,'transfer.verify',qa.change('movimientos_caja','tm3',jsonb_build_object('acreditacion','rechazada')),'{}','22023','%exige un motivo%','rechazo sin motivo');
 perform pg_temp.expect_denied(2,'transfer.verify',qa.change('movimientos_caja','tm3',jsonb_build_object('acreditacion','rechazada','metadata',jsonb_build_object('motivoRechazo','El banco informó que no llegó','diferencia',jsonb_build_object('recibido',10,'motivo','No corresponde mezclar')))),'{}','22023','%no registra diferencia%','rechazo con diferencia');
 perform pg_temp.expect_ok(2,'transfer.verify',qa.change('movimientos_caja','tm3',jsonb_build_object('acreditacion','rechazada','metadata',jsonb_build_object('motivoRechazo','El banco informó que no llegó')))||pg_temp.cierre_event('cz1',jsonb_build_object('tipo','conciliacion','movimientoId','tm3')),'{}','rechazada');
 ev=pg_temp.cierre_events('cz1')->2;
 if ev->>'estado'<>'rechazada' or (ev->>'importeRecibido')::numeric<>0 or ev->>'motivo' not like 'El banco%' then raise exception '[rechazo] evento incorrecto: %',ev;end if;

 -- 5) Un evento de conciliación solo corresponde a una transferencia de ESTA operación y de ESTE cierre.
 perform pg_temp.seed_transfer('tm9',9609,'tc9',100);
 perform pg_temp.expect_denied(2,'transfer.verify',qa.change('movimientos_caja','tm9',jsonb_build_object('acreditacion','acreditada'))||pg_temp.cierre_event('cz1',jsonb_build_object('tipo','conciliacion','movimientoId','tm9')),'{}','42501','%no pertenece a este cierre%','otro cierre');

 ------------------------------------------------------------------ R31: resolución explícita de la diferencia
 perform pg_temp.expect_denied(2,'transfer.resolve',qa.change('movimientos_caja','tm2',jsonb_build_object('metadata',(select metadata||jsonb_build_object('diferencia',metadata->'diferencia'||jsonb_build_object('resolucion','aceptada','motivoResolucion','Se acepta el faltante de comisión')) from public.movimientos_caja where id='tm2'))),'{}','42501','%Solo el Dueño o el Administrador general%','Administración no resuelve');
 perform pg_temp.expect_denied(1,'transfer.resolve',qa.change('movimientos_caja','tm2',jsonb_build_object('metadata',(select metadata||jsonb_build_object('diferencia',metadata->'diferencia'||jsonb_build_object('resolucion','aceptada','motivoResolucion','corto')) from public.movimientos_caja where id='tm2'))),'{}','22023','%exige un motivo%','resolución sin motivo');
 perform pg_temp.expect_denied(1,'transfer.resolve',qa.change('movimientos_caja','tm2',jsonb_build_object('metadata',(select metadata||jsonb_build_object('diferencia',metadata->'diferencia'||jsonb_build_object('resolucion','en_reclamo','motivoResolucion','Se reclama la diferencia al cliente')) from public.movimientos_caja where id='tm2')))||jsonb_build_object('cuenta_corriente_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','["tc2",900]','cliente_id','tc2','tipo','venta','monto',80,'fecha',current_date,'comprobante','#9602','observacion','Reclamo de diferencia de transferencia','usuario','QA')),'delete','[]'::jsonb)),'{}','42501','%necesita exactamente su cargo%','el cargo del reclamo debe ser exactamente el faltante');
 -- Reclamo sin su cargo, con cargo ajeno al faltante: se rechaza y NO queda en reclamo (atomicidad).
 perform pg_temp.expect_denied(1,'transfer.resolve',qa.change('movimientos_caja','tm2',jsonb_build_object('metadata',(select metadata||jsonb_build_object('diferencia',metadata->'diferencia'||jsonb_build_object('resolucion','en_reclamo','motivoResolucion','Se reclama la diferencia al cliente')) from public.movimientos_caja where id='tm2'))),'{}','42501','%necesita exactamente su cargo%','reclamo sin cargo');
 perform pg_temp.expect_denied(1,'transfer.resolve',qa.change('movimientos_caja','tm2',jsonb_build_object('metadata',(select metadata||jsonb_build_object('diferencia',metadata->'diferencia'||jsonb_build_object('resolucion','en_reclamo','motivoResolucion','Se reclama la diferencia al cliente')) from public.movimientos_caja where id='tm2')))||jsonb_build_object('cuenta_corriente_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','["tc2",900]','cliente_id','tc2','tipo','venta','monto',49,'fecha',current_date,'comprobante','#x','observacion','Reclamo de diferencia de transferencia','usuario','QA')),'delete','[]'::jsonb)),'{}','42501','%','cargo distinto del faltante calculado por el servidor');
 if (select metadata->'diferencia'->>'estado' from public.movimientos_caja where id='tm2')<>'abierta' or exists(select 1 from public.cuenta_corriente_movimientos where id='["tc2",900]') then raise exception '[reclamo] un intento rechazado dejó cambios parciales';end if;
 -- Un sobrante nunca se reclama como deuda.
 perform pg_temp.seed_transfer('tms',9611,'tcs',500);
 perform pg_temp.expect_ok(2,'transfer.verify',qa.change('movimientos_caja','tms',jsonb_build_object('acreditacion','acreditada','metadata',jsonb_build_object('diferencia',jsonb_build_object('recibido',600,'motivo','El cliente transfirió de más')))),'{}','sobrante acreditado');
 perform pg_temp.expect_denied(1,'transfer.resolve',qa.change('movimientos_caja','tms',jsonb_build_object('metadata',(select metadata||jsonb_build_object('diferencia',metadata->'diferencia'||jsonb_build_object('resolucion','en_reclamo','motivoResolucion','Se reclama la diferencia al cliente')) from public.movimientos_caja where id='tms')))||jsonb_build_object('cuenta_corriente_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','["tcs",900]','cliente_id','tcs','tipo','venta','monto',100,'fecha',current_date,'comprobante','#x','observacion','Reclamo de diferencia de transferencia','usuario','QA')),'delete','[]'::jsonb)),'{}','22023','%sobrante%','un sobrante no se reclama');
 perform pg_temp.expect_ok(1,'transfer.resolve',qa.change('movimientos_caja','tm2',jsonb_build_object('metadata',(select metadata||jsonb_build_object('diferencia',metadata->'diferencia'||jsonb_build_object('resolucion','en_reclamo','motivoResolucion','Se reclama la diferencia al cliente')) from public.movimientos_caja where id='tm2')))||jsonb_build_object('cuenta_corriente_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','["tc2",900]','cliente_id','tc2','tipo','venta','monto',50,'fecha',current_date,'comprobante','#9602','observacion','Reclamo de diferencia de transferencia','usuario','QA')),'delete','[]'::jsonb)),'{}','reclamo con cargo al cliente por el faltante');
 if (select coalesce(sum(monto),0) from public.cuenta_corriente_movimientos where id='["tc2",900]')<>50 then raise exception '[reclamo] no se cargó el faltante en la cuenta corriente';end if;
 -- Otro request_id sobre el mismo faltante no duplica el cargo.
 perform pg_temp.expect_denied(1,'transfer.resolve',qa.change('movimientos_caja','tm2',jsonb_build_object('metadata',(select metadata||jsonb_build_object('diferencia',metadata->'diferencia'||jsonb_build_object('resolucion','en_reclamo','motivoResolucion','Se reclama la diferencia al cliente')) from public.movimientos_caja where id='tm2')))||jsonb_build_object('cuenta_corriente_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id','["tc2",901]','cliente_id','tc2','tipo','venta','monto',50,'fecha',current_date,'comprobante','#x','observacion','Reclamo de diferencia de transferencia','usuario','QA')),'delete','[]'::jsonb)),'{}','22023','%ya está en reclamo%','segundo reclamo del mismo faltante');
 if (select count(*) from public.cuenta_corriente_movimientos where cliente_id='tc2' and observacion like 'Reclamo%')<>1 then raise exception '[reclamo] se duplicó el cargo';end if;

 if (select metadata->'diferencia'->>'estado' from public.movimientos_caja where id='tm2')<>'en_reclamo' then raise exception '[reclamo] estado incorrecto';end if;
 perform pg_temp.expect_ok(6,'transfer.resolve',qa.change('movimientos_caja','tm2',jsonb_build_object('metadata',(select metadata||jsonb_build_object('diferencia',metadata->'diferencia'||jsonb_build_object('resolucion','aceptada','motivoResolucion','El cliente confirmó la comisión; se acepta')) from public.movimientos_caja where id='tm2'))),'{}','aceptación auditada');
 select * into m from public.movimientos_caja where id='tm2';
 if m.metadata->'diferencia'->>'estado'<>'resuelta' or jsonb_array_length(m.metadata->'diferencia'->'historial')<>2 or (m.metadata->'diferencia'->>'recibido')::numeric<>450 or (m.metadata->'diferencia'->>'declarado')::numeric<>500 then raise exception '[resolución] historial o datos originales alterados: %',m.metadata->'diferencia';end if;
 perform pg_temp.expect_denied(1,'transfer.resolve',qa.change('movimientos_caja','tm2',jsonb_build_object('metadata',(select metadata||jsonb_build_object('diferencia',metadata->'diferencia'||jsonb_build_object('resolucion','corregida','motivoResolucion','Intento de resolver otra vez')) from public.movimientos_caja where id='tm2'))),'{}','22023','%no tiene una diferencia abierta%','no se resuelve dos veces');

 ------------------------------------------------------------------ R30: ajustes de rendición sobre un cierre CONTROLADO
 perform pg_temp.seed_cierre('cz2','controlado',1000,1000,array[]::text[]);
 perform pg_temp.expect_denied(2,'cash.adjust',pg_temp.cierre_event('cz2',jsonb_build_object('tipo','ajuste_rendicion','campo','efectivo','nuevo',900,'motivo','Se contó mal el efectivo')),'{}','42501','Tu rol no permite la operación%','Administración no ajusta');
 perform pg_temp.expect_denied(1,'cash.adjust',pg_temp.cierre_event('cz2',jsonb_build_object('tipo','ajuste_rendicion','campo','efectivo','nuevo',900,'motivo','corto')),'{}','22023','%exige un motivo%','ajuste sin motivo');
 perform pg_temp.expect_denied(1,'cash.adjust',pg_temp.cierre_event('cz2',jsonb_build_object('tipo','ajuste_rendicion','campo','efectivo','nuevo',1000,'motivo','No cambia nada realmente')),'{}','22023','%no cambia el valor%','ajuste sin cambio');
 perform pg_temp.expect_denied(1,'cash.adjust',pg_temp.cierre_event('cz2',jsonb_build_object('tipo','ajuste_rendicion','campo','efectivo','nuevo',-5,'motivo','Importe negativo inválido')),'{}','22023','%inválido%','importe negativo');
 perform pg_temp.expect_denied(1,'cash.adjust',pg_temp.cierre_event('cz2',jsonb_build_object('tipo','ajuste_rendicion','campo','cheques_cantidad','nuevo',1.5,'motivo','Cantidad de cheques con decimales')),'{}','22023','%número entero%','cheques fraccionarios');
 -- Un ajuste no puede tocar ventas, pagos, stock ni cuentas corrientes.
 perform pg_temp.expect_denied(1,'cash.adjust',pg_temp.cierre_event('cz2',jsonb_build_object('tipo','ajuste_rendicion','campo','efectivo','nuevo',900,'motivo','Se contó mal el efectivo'))||qa.change('ventas','9601',jsonb_build_object('total',1)),'{}','42501','%no modifica ventas%','el ajuste no toca operaciones comerciales');
 -- Ajuste válido del Dueño.
 perform pg_temp.expect_ok(1,'cash.adjust',pg_temp.cierre_event('cz2',jsonb_build_object('tipo','ajuste_rendicion','campo','efectivo','nuevo',900,'motivo','Se contó mal el efectivo del sobre','anterior',777,'diferencia',123)),'{}','ajuste del dueño');
 select * into c from public.cierres_caja where id='cz2';
 if c.contado<>1000 or c.esperado<>1000 or c.diferencia<>0 then raise exception '[ajuste] la rendición original cambió (contado %, esperado %, diferencia %)',c.contado,c.esperado,c.diferencia;end if;
 if c.estado<>'pendiente_control' or c.controlado_por is not null or c.fecha_control is not null or c.recontado is not null then raise exception '[ajuste] un cierre controlado debe quedar pendiente de nuevo control';end if;
 ev=c.metadata->'eventos'->0;
 if (ev->>'anterior')::numeric<>1000 or (ev->>'nuevo')::numeric<>900 or (ev->>'diferencia')::numeric<>-100 or ev->>'usuario'<>'Owner QA' or ev->'controlPrevio'->>'controladoPor'<>'Dueño QA' then raise exception '[ajuste] el servidor debe fijar anterior, diferencia, usuario y control previo: %',ev;end if;
 if business_internal.cierre_effective(to_jsonb(c),'efectivo')<>900 then raise exception '[ajuste] contado corregido incorrecto';end if;
 -- Convención de signos: diferencia corregida = contado corregido − esperado (el esperado no cambia).
 if business_internal.cierre_effective(to_jsonb(c),'efectivo')-c.esperado<>-100 then raise exception '[ajuste] diferencia corregida incorrecta';end if;
 -- Segundo ajuste: parte del valor corregido, no del original. Desde 18/12/2026 solo el Dueño ajusta (no el Administrador general).
 perform pg_temp.expect_denied(6,'cash.adjust',pg_temp.cierre_event('cz2',jsonb_build_object('tipo','ajuste_rendicion','campo','efectivo','nuevo',950,'motivo','Apareció un billete que faltaba')),'{}','42501','%','Administrador general no ajusta');
 perform pg_temp.expect_ok(1,'cash.adjust',pg_temp.cierre_event('cz2',jsonb_build_object('tipo','ajuste_rendicion','campo','efectivo','nuevo',950,'motivo','Apareció un billete que faltaba')),'{}','segundo ajuste');
 ev=pg_temp.cierre_events('cz2')->1;
 if (ev->>'anterior')::numeric<>900 or (ev->>'diferencia')::numeric<>50 or ev ? 'controlPrevio' then raise exception '[ajuste 2] anterior/diferencia incorrectos: %',ev;end if;
 -- El historial no se edita ni se borra.
 perform pg_temp.expect_denied(1,'cash.adjust',qa.change('cierres_caja','cz2',jsonb_build_object('metadata',(select metadata||jsonb_build_object('eventos','[]'::jsonb) from public.cierres_caja where id='cz2'))),'{}','42501','%solo admite agregar eventos%','no se borra el historial');
 -- El control posterior conserva el historial completo (aprobación final).
 perform pg_temp.expect_denied(6,'cash.approve',qa.change('cierres_caja','cz2',jsonb_build_object('estado','controlado','recontado',950)),'{}','42501','%','Administrador general no aprueba');
 perform pg_temp.expect_ok(1,'cash.approve',qa.change('cierres_caja','cz2',jsonb_build_object('estado','controlado','recontado',950,'metadata',(select metadata||'{"obsControl":"Se recontó el sobre"}'::jsonb from public.cierres_caja where id='cz2'))),'{}','nuevo control explícito');
 if jsonb_array_length(pg_temp.cierre_events('cz2'))<>2 or (select estado from public.cierres_caja where id='cz2')<>'controlado' then raise exception '[control] el historial debe sobrevivir al nuevo control';end if;

 ------------------------------------------------------------------ Cierre pendiente: el ajuste no reabre nada y conserva sus datos
 perform pg_temp.seed_cierre('cz3','pendiente_control',500,500,array[]::text[]);
 perform pg_temp.expect_ok(1,'cash.adjust',pg_temp.cierre_event('cz3',jsonb_build_object('tipo','ajuste_rendicion','campo','cheques_monto','nuevo',2500,'motivo','Cheque físico olvidado en la rendición')),'{}','ajuste de cheques');
 if (select estado from public.cierres_caja where id='cz3')<>'pendiente_control' or business_internal.cierre_effective((select to_jsonb(x) from public.cierres_caja x where id='cz3'),'cheques_monto')<>2500 then raise exception '[cheques] ajuste de cheques incorrecto';end if;

 ------------------------------------------------------------------ Atomicidad: un ajuste junto a un cambio inválido no deja nada
 perform pg_temp.seed_cierre('cz4','controlado',100,100,array[]::text[]);
 n=jsonb_array_length(pg_temp.cierre_events('cz4'));
 perform pg_temp.expect_denied(1,'cash.adjust',pg_temp.cierre_event('cz4',jsonb_build_object('tipo','ajuste_rendicion','campo','efectivo','nuevo',90,'motivo','Ajuste atómico de prueba'))||qa.change('cierres_caja','cz1',jsonb_build_object('contado',1)),'{}','42501','%','segundo cambio inválido revierte todo');
 if jsonb_array_length(pg_temp.cierre_events('cz4'))<>n or (select estado from public.cierres_caja where id='cz4')<>'controlado' then raise exception '[atomicidad] quedó un cambio parcial';end if;
 ------------------------------------------------------------------ Turno abierto: la acreditación con diferencia entra por lo realmente recibido
 perform pg_temp.seed_transfer('tmd',9610,'tcd',500);
 perform pg_temp.logout();
 insert into public.cajas(id,canal,sucursal,abierta,monto_inicial) values('["pos","qa"]','pos','qa',true,0) on conflict(id) do update set abierta=true;
 n=(select count(*) from public.caja_movimientos where caja_id='["pos","qa"]');
 perform pg_temp.expect_denied(2,'transfer.verify',qa.change('movimientos_caja','tmd',jsonb_build_object('acreditacion','acreditada','metadata',jsonb_build_object('diferencia',jsonb_build_object('recibido',450,'motivo','Comisión bancaria descontada'))))
  ||jsonb_build_object('caja_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',format('["[\\"pos\\",\\"qa\\"]",%s]',n),'caja_id','["pos","qa"]','orden',n,'tipo','ingreso','descripcion','Acreditación','monto',500,'hora','10:00','medio_pago','Transferencia','usuario','QA','metadata',jsonb_build_object('movimientoId','tmd','acreditacionEvento',true))),'delete','[]'::jsonb)),'{}','42501','%no coincide con su origen%','el turno no puede registrar lo declarado si se recibió menos');
 perform pg_temp.expect_ok(2,'transfer.verify',qa.change('movimientos_caja','tmd',jsonb_build_object('acreditacion','acreditada','metadata',jsonb_build_object('diferencia',jsonb_build_object('recibido',450,'motivo','Comisión bancaria descontada'))))
  ||jsonb_build_object('caja_movimientos',jsonb_build_object('upsert',jsonb_build_array(jsonb_build_object('id',format('["[\\"pos\\",\\"qa\\"]",%s]',n),'caja_id','["pos","qa"]','orden',n,'tipo','ingreso','descripcion','Acreditación','monto',450,'hora','10:00','medio_pago','Transferencia','usuario','QA','metadata',jsonb_build_object('movimientoId','tmd','acreditacionEvento',true))),'delete','[]'::jsonb)),'{}','el turno recibe el importe efectivamente acreditado');
 if (select monto from public.caja_movimientos where caja_id='["pos","qa"]' and metadata->>'movimientoId'='tmd')<>450 or (select monto from public.movimientos_caja where id='tmd')<>500 then raise exception '[turno] el turno refleja lo recibido y el cobro conserva lo declarado';end if;
end $t$;
rollback;
select 'p0-cierres-transferencias: OK' as resultado;
