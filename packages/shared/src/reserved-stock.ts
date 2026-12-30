/* Stock reservado (comprometido) por artículo y sucursal, indexado.

   El cálculo directo recorre todos los acopios y todas las entregas por cada artículo y sucursal consultados:
   en un listado de miles de artículos eso es cuadrático. Este índice hace un solo recorrido y guarda, por
   sucursal y artículo, las mismas sumas, en el mismo orden de suma, que el cálculo directo; por eso el resultado
   es idéntico hasta el último decimal (las sumas en coma flotante dependen del orden).

   - Acopios: lo comprado y todavía no retirado (max(0, comprado − retirado)) de cada material del acopio de esa
     sucursal. Igual que el cálculo directo, primero se suma dentro de cada acopio y después se acumula por acopio,
     y el artículo se compara con === (Map usa la misma igualdad salvo NaN, que no es un código posible).
   - Retiros: lo cobrado como retiro inmediato que el cliente todavía no retiró (entrega.reservado[codigo]).
     Se busca por propiedad, así que el código se compara como texto, igual que reservado[codigo]. */

type Material = {codigo?: unknown; comprado?: unknown; retirado?: unknown};
type Acopio = {sucursal?: unknown; materiales: Material[]};
type Entrega = {sucursal?: unknown; reservado?: unknown};

export type ReservedStockIndex = {
  acopios: Map<unknown, Map<unknown, number>>;
  retiros: Map<unknown, Map<string, number>>;
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function buildReservedStockIndex(acopios: Acopio[], entregas: Entrega[] | null | undefined): ReservedStockIndex {
  const porAcopio = new Map<unknown, Map<unknown, number>>();
  for (const a of acopios) {
    /* Suma dentro del acopio (s empieza en 0, como el reduce del cálculo directo). */
    const dentro = new Map<unknown, number>();
    for (const m of a.materiales || []) {
      const prev = dentro.has(m.codigo) ? dentro.get(m.codigo)! : 0;
      dentro.set(m.codigo, prev + Math.max(0, (m.comprado as number) - (m.retirado as number)));
    }
    if (!dentro.size) continue;
    let suc = porAcopio.get(a.sucursal);
    if (!suc) { suc = new Map(); porAcopio.set(a.sucursal, suc); }
    for (const [codigo, s] of dentro) suc.set(codigo, (suc.has(codigo) ? suc.get(codigo)! : 0) + s);
  }
  const porRetiro = new Map<unknown, Map<string, number>>();
  for (const e of entregas || []) {
    const r: any = e.reservado || {};
    const claves = Object.keys(r);
    if (!claves.length) continue;
    let suc = porRetiro.get(e.sucursal);
    if (!suc) { suc = new Map(); porRetiro.set(e.sucursal, suc); }
    for (const k of claves) suc.set(k, (suc.has(k) ? suc.get(k)! : 0) + Math.max(0, Number(r[k]) || 0));
  }
  return {acopios: porAcopio, retiros: porRetiro};
}

/* Tickets enviados a Caja que todavía no se cobraron (23/12/2026): reservan sus artículos hasta que se cobren o se cancelen.
   No hay ningún dato guardado aparte: la reserva existe mientras el ticket esté «esperando cobro». El servidor hace la misma
   cuenta en business_internal.ticket_reserved_stock. */
type Ticket = {numero?: unknown; estado?: unknown; sucursal?: unknown; items?: any[]};
export type TicketReservations = Map<unknown, Map<string, {numero: number; cantidad: number}[]>>;
export function ticketReservations(pedidos: Ticket[] | null | undefined): TicketReservations {
  const out: TicketReservations = new Map();
  for (const p of pedidos || []) {
    if (p.estado !== 'esperando_cobro') continue;
    let suc = out.get(p.sucursal);
    if (!suc) { suc = new Map(); out.set(p.sucursal, suc); }
    const sumar = (codigo: unknown, cantidad: number): void => {
      if (!codigo || !(cantidad > 0)) return;
      const k = String(codigo), lista = suc!.get(k);
      if (lista) lista.push({numero: Number(p.numero), cantidad}); else suc!.set(k, [{numero: Number(p.numero), cantidad}]);
    };
    for (const i of p.items || []) {
      if (i.esCombo) for (const c of i.componentes || []) sumar(c.codigo, Number(c.cantidad) * Number(i.cantidad));
      else sumar(i.codigo, Number(i.cantidad));
    }
  }
  return out;
}
/* Reservado por tickets sin cobrar. Con «ticket», solo lo que reservaron los anteriores: gana el que se envió primero a Caja. */
export function reservedByTickets(index: TicketReservations, codigo: unknown, sucursal: unknown, ticket?: number | null): number {
  return round2((index.get(sucursal)?.get(String(codigo)) || []).reduce((n, x) => ticket == null || x.numero < ticket ? n + x.cantidad : n, 0));
}

/* Reservado por retiros inmediatos pendientes (redondeado a centavos, como el cálculo directo). */
export function reservedByPickups(index: ReservedStockIndex, codigo: unknown, sucursal: unknown): number {
  const suc = index.retiros.get(sucursal);
  const v = suc ? suc.get(String(codigo)) : undefined;
  return round2(v === undefined ? 0 : v);
}

/* Comprometido total: acopios pendientes de retiro + retiros inmediatos pendientes. */
export function reservedStock(index: ReservedStockIndex, codigo: unknown, sucursal: unknown): number {
  const suc = index.acopios.get(sucursal);
  const v = suc ? suc.get(codigo) : undefined;
  return round2((v === undefined ? 0 : v) + reservedByPickups(index, codigo, sucursal));
}
