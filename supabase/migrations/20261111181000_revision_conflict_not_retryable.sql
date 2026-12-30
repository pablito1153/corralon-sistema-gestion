-- revision_conflict usaba SQLSTATE 40001 (serialization_failure). PostgREST reintenta automáticamente
-- las transacciones que fallan con 40001, así que un conflicto permanente (una pestaña con datos viejos)
-- quedaba reintentándose dentro del servidor sin fin y llevó la CPU al 100%.
-- PT409 no se reintenta y PostgREST lo responde como HTTP 409; el cliente detecta el conflicto por el
-- texto 'revision_conflict', que no cambia.
do $$
declare fn regprocedure;
begin
 for fn in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname in('public','business_internal') and p.prosrc like '%40001%'
 loop
  execute replace(pg_get_functiondef(fn),'40001','PT409');
 end loop;
end $$;
