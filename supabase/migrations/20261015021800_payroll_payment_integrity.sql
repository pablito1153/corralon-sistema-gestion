-- Keep payment references atomic: the RPC checks deferred keys before acknowledging.
alter table public.viajes_proveedor
  add constraint viajes_proveedor_pago_chofer_fkey foreign key (pagado_chofer)
  references public.pagos_chofer(id) deferrable initially deferred;
alter table public.fletes
  add constraint fletes_pago_chofer_fkey foreign key (pagado_chofer)
  references public.pagos_chofer(id) deferrable initially deferred;
alter table public.trabajos_transporte
  add constraint trabajos_transporte_pago_chofer_fkey foreign key (pagado_chofer)
  references public.pagos_chofer(id) deferrable initially deferred;
alter table public.adelantos_chofer
  add constraint adelantos_chofer_pago_fkey foreign key (descontado)
  references public.pagos_chofer(id) deferrable initially deferred;

-- Reject negative or non-finite payroll amounts even if the client bypasses the UI.
alter table public.liquidaciones_sueldo
  add constraint liquidaciones_sueldo_neto_no_negativo
  check (neto is not null and neto >= 0 and neto < 'Infinity'::numeric);
alter table public.movimientos_manuales
  add constraint movimientos_manuales_sueldos_no_negativos
  check (categoria is distinct from 'Sueldos'
    or (monto is not null and monto >= 0 and monto < 'Infinity'::numeric));
