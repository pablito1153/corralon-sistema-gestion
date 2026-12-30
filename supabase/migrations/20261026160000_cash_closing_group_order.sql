-- cierres_caja.orden pasa a ser la posición dentro de su caja (canal + sucursal).
-- Antes era la posición global: cerrar un turno de mostrador corría el orden de los
-- cierres de pedidos, el cliente los reenviaba y la operación se rechazaba como cash.approve.
update public.cierres_caja c
set orden = n.posicion
from (
  select id, row_number() over (partition by canal, sucursal order by orden, created_at) - 1 as posicion
  from public.cierres_caja
) n
where n.id = c.id and c.orden is distinct from n.posicion;
