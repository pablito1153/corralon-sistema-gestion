-- Real relational business storage. No products, contacts, balances or sales are seeded.
create schema if not exists business_internal;
revoke all on schema business_internal from public,anon,authenticated;
create table business_internal.models(table_name text primary key,definition jsonb not null,priority integer not null);
create table public.business_revision(id boolean primary key default true check(id),revision bigint not null default 0,updated_at timestamptz not null default now());
insert into public.business_revision(id) values(true);
create table business_internal.mutation_receipts(request_id uuid primary key,user_id uuid not null,revision bigint not null,created_at timestamptz not null default now());
create table public.auditoria(id bigint generated always as identity primary key,tabla text not null,registro text not null,operacion text not null,usuario_id uuid references auth.users(id),antes jsonb,despues jsonb,created_at timestamptz not null default now());
alter table public.auditoria enable row level security;
alter table public.business_revision enable row level security;
revoke all on public.auditoria,public.business_revision from public,anon,authenticated;

create table public."sucursales"(
 "id" text not null,
 "nombre" text,
 "direccion" text,
 "localidad" text,
 "telefono" text,
 "activa" boolean default false,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."sucursales" enable row level security;
revoke all on public."sucursales" from public,anon,authenticated;
grant select on public."sucursales" to authenticated;

insert into business_internal.models values('sucursales','{"path":"sucursales","table":"sucursales","key":"id","columns":{"id":{"column":"id","type":"text"},"nombre":{"column":"nombre","type":"text"},"direccion":{"column":"direccion","type":"text"},"localidad":{"column":"localidad","type":"text"},"telefono":{"column":"telefono","type":"text"},"activa":{"column":"activa","type":"boolean"}},"omit":[],"read":[],"write":["gestionarSucursales"],"scope":"id","kind":"array"}'::jsonb,0);

create table public."roles"(
 "id" text not null,
 "nombre" text,
 "sistema" boolean default false,
 "descripcion" text,
 "modulos" text[] default '{}'::text[],
 "acciones" text[] default '{}'::text[],
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."roles" enable row level security;
revoke all on public."roles" from public,anon,authenticated;
grant select on public."roles" to authenticated;

insert into business_internal.models values('roles','{"path":"roles","table":"roles","key":"id","columns":{"id":{"column":"id","type":"text"},"nombre":{"column":"nombre","type":"text"},"sistema":{"column":"sistema","type":"boolean"},"descripcion":{"column":"descripcion","type":"text"},"modulos":{"column":"modulos","type":"text[]"},"acciones":{"column":"acciones","type":"text[]"}},"omit":[],"read":[],"write":["gestionarRoles"],"scope":null,"kind":"array"}'::jsonb,1);

create table public."categorias"(
 "0" text,
 "1" text,
 "2" text,
 "3" text,
 "4" text,
 "5" text,
 "6" text,
 "7" text,
 "8" text,
 "9" text,
 "10" text,
 "11" text,
 "12" text,
 "13" text,
 "14" text,
 "15" text,
 "16" text,
 "17" text,
 "18" text,
 "19" text,
 "nombre" text not null,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("nombre")
);
alter table public."categorias" enable row level security;
revoke all on public."categorias" from public,anon,authenticated;
grant select on public."categorias" to authenticated;

insert into business_internal.models values('categorias','{"path":"categorias","table":"categorias","key":"nombre","columns":{"0":{"column":"0","type":"text"},"1":{"column":"1","type":"text"},"2":{"column":"2","type":"text"},"3":{"column":"3","type":"text"},"4":{"column":"4","type":"text"},"5":{"column":"5","type":"text"},"6":{"column":"6","type":"text"},"7":{"column":"7","type":"text"},"8":{"column":"8","type":"text"},"9":{"column":"9","type":"text"},"10":{"column":"10","type":"text"},"11":{"column":"11","type":"text"},"12":{"column":"12","type":"text"},"13":{"column":"13","type":"text"},"14":{"column":"14","type":"text"},"15":{"column":"15","type":"text"},"16":{"column":"16","type":"text"},"17":{"column":"17","type":"text"},"18":{"column":"18","type":"text"},"19":{"column":"19","type":"text"},"nombre":{"column":"nombre","type":"text"}},"omit":[],"read":[],"write":["articulosGestionar"],"scope":null,"kind":"strings"}'::jsonb,2);

create table public."unidades"(
 "0" text,
 "1" text,
 "2" text,
 "3" text,
 "4" text,
 "5" text,
 "6" text,
 "7" text,
 "8" text,
 "9" text,
 "10" text,
 "11" text,
 "12" text,
 "13" text,
 "nombre" text not null,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("nombre")
);
alter table public."unidades" enable row level security;
revoke all on public."unidades" from public,anon,authenticated;
grant select on public."unidades" to authenticated;

insert into business_internal.models values('unidades','{"path":"unidades","table":"unidades","key":"nombre","columns":{"0":{"column":"0","type":"text"},"1":{"column":"1","type":"text"},"2":{"column":"2","type":"text"},"3":{"column":"3","type":"text"},"4":{"column":"4","type":"text"},"5":{"column":"5","type":"text"},"6":{"column":"6","type":"text"},"7":{"column":"7","type":"text"},"8":{"column":"8","type":"text"},"9":{"column":"9","type":"text"},"10":{"column":"10","type":"text"},"11":{"column":"11","type":"text"},"12":{"column":"12","type":"text"},"13":{"column":"13","type":"text"},"nombre":{"column":"nombre","type":"text"}},"omit":[],"read":[],"write":["articulosGestionar"],"scope":null,"kind":"strings"}'::jsonb,3);

create table public."zonas_entrega"(
 "id" text not null,
 "nombre" text,
 "rural" boolean default false,
 "flete_fijo" numeric default 0,
 "km_default" numeric default 0,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."zonas_entrega" enable row level security;
revoke all on public."zonas_entrega" from public,anon,authenticated;
grant select on public."zonas_entrega" to authenticated;

insert into business_internal.models values('zonas_entrega','{"path":"zonas","table":"zonas_entrega","key":"id","columns":{"id":{"column":"id","type":"text"},"nombre":{"column":"nombre","type":"text"},"rural":{"column":"rural","type":"boolean"},"fleteFijo":{"column":"flete_fijo","type":"numeric"},"kmDefault":{"column":"km_default","type":"numeric"}},"omit":[],"read":[],"write":["gestionarConfig"],"scope":null,"kind":"array"}'::jsonb,4);

create table public."listas_precios"(
 "id" text not null,
 "nombre" text,
 "margen_pct" numeric default 0,
 "overrides" jsonb default '{}'::jsonb,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."listas_precios" enable row level security;
revoke all on public."listas_precios" from public,anon,authenticated;
grant select on public."listas_precios" to authenticated;

insert into business_internal.models values('listas_precios','{"path":"listasPrecio","table":"listas_precios","key":"id","columns":{"id":{"column":"id","type":"text"},"nombre":{"column":"nombre","type":"text"},"margenPct":{"column":"margen_pct","type":"numeric"},"overrides":{"column":"overrides","type":"jsonb"}},"omit":[],"read":[],"write":["editarListas"],"scope":null,"kind":"array"}'::jsonb,5);

create table public."descuentos_cantidad"(
 "desde" numeric not null,
 "margen_pct" numeric default 0,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("desde")
);
alter table public."descuentos_cantidad" enable row level security;
revoke all on public."descuentos_cantidad" from public,anon,authenticated;
grant select on public."descuentos_cantidad" to authenticated;

insert into business_internal.models values('descuentos_cantidad','{"path":"descuentosCantidad.tramos","table":"descuentos_cantidad","key":"desde","columns":{"desde":{"column":"desde","type":"numeric"},"margenPct":{"column":"margen_pct","type":"numeric"}},"omit":[],"read":[],"write":["editarListas"],"scope":null,"kind":"array"}'::jsonb,6);

create table public."configuracion_empresa"(
 "empresa" text,
 "cuit" text,
 "direccion_fiscal" text,
 "telefono" text,
 "email" text,
 "whatsapp_pedidos" text,
 "medios_pago" jsonb default '{}'::jsonb,
 "tarjetas" jsonb default '{}'::jsonb,
 "flete" jsonb default '{}'::jsonb,
 "sena_pct_default" numeric default 0,
 "horarios" jsonb default '{}'::jsonb,
 "transporte" jsonb default '{}'::jsonb,
 "puestos" jsonb default '{}'::jsonb,
 "id" text not null,
 "descuentos_activos" boolean default false,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."configuracion_empresa" enable row level security;
revoke all on public."configuracion_empresa" from public,anon,authenticated;
grant select on public."configuracion_empresa" to authenticated;

insert into business_internal.models values('configuracion_empresa','{"path":"configuracion","table":"configuracion_empresa","key":"id","columns":{"empresa":{"column":"empresa","type":"text"},"cuit":{"column":"cuit","type":"text"},"direccionFiscal":{"column":"direccion_fiscal","type":"text"},"telefono":{"column":"telefono","type":"text"},"email":{"column":"email","type":"text"},"whatsappPedidos":{"column":"whatsapp_pedidos","type":"text"},"mediosPago":{"column":"medios_pago","type":"jsonb"},"tarjetas":{"column":"tarjetas","type":"jsonb"},"flete":{"column":"flete","type":"jsonb"},"senaPctDefault":{"column":"sena_pct_default","type":"numeric"},"horarios":{"column":"horarios","type":"jsonb"},"transporte":{"column":"transporte","type":"jsonb"},"puestos":{"column":"puestos","type":"jsonb"},"id":{"column":"id","type":"text"},"descuentosActivos":{"column":"descuentos_activos","type":"boolean"}},"omit":[],"read":[],"write":["gestionarConfig","editarListas"],"scope":null,"kind":"settings"}'::jsonb,7);

create table public."clientes"(
 "id" text not null,
 "nombre" text,
 "dni" text,
 "telefono" text,
 "email" text,
 "direccion" text,
 "localidad" text,
 "limite_credito" numeric default 0,
 "zona_id" text,
 "ubicacion" text,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."clientes" enable row level security;
revoke all on public."clientes" from public,anon,authenticated;
grant select on public."clientes" to authenticated;

create index "clientes_zona_id_idx" on public."clientes"("zona_id");

insert into business_internal.models values('clientes','{"path":"clientes","table":"clientes","key":"id","columns":{"id":{"column":"id","type":"text"},"nombre":{"column":"nombre","type":"text"},"dni":{"column":"dni","type":"text"},"telefono":{"column":"telefono","type":"text"},"email":{"column":"email","type":"text"},"direccion":{"column":"direccion","type":"text"},"localidad":{"column":"localidad","type":"text"},"limiteCredito":{"column":"limite_credito","type":"numeric"},"zonaId":{"column":"zona_id","type":"text"},"ubicacion":{"column":"ubicacion","type":"text"}},"omit":[],"read":["pos","caja","pedidos","clientes","cuentascorrientes","acopios","entregas","comprobantes","reportes","estadisticas"],"write":["module:clientes","module:pos","pedidoCrear","ctaCteLimite"],"scope":null,"kind":"array"}'::jsonb,8);

create table public."proveedores"(
 "id" text not null,
 "nombre" text,
 "cuit" text,
 "contacto" text,
 "telefono" text,
 "email" text,
 "rubros" jsonb default '{}'::jsonb,
 "notas" text,
 "condicion_iva" text,
 "plazo_dias" numeric default 0,
 "modalidades" jsonb default '{}'::jsonb,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."proveedores" enable row level security;
revoke all on public."proveedores" from public,anon,authenticated;
grant select on public."proveedores" to authenticated;

insert into business_internal.models values('proveedores','{"path":"proveedores","table":"proveedores","key":"id","columns":{"id":{"column":"id","type":"text"},"nombre":{"column":"nombre","type":"text"},"cuit":{"column":"cuit","type":"text"},"contacto":{"column":"contacto","type":"text"},"telefono":{"column":"telefono","type":"text"},"email":{"column":"email","type":"text"},"rubros":{"column":"rubros","type":"jsonb"},"notas":{"column":"notas","type":"text"},"condicionIva":{"column":"condicion_iva","type":"text"},"plazoDias":{"column":"plazo_dias","type":"numeric"},"modalidades":{"column":"modalidades","type":"jsonb"}},"omit":[],"read":["proveedores","compras","inventario","transporte"],"write":["module:proveedores","compras"],"scope":null,"kind":"array"}'::jsonb,9);

create table public."obras"(
 "id" text not null,
 "cliente_id" text,
 "nombre" text,
 "direccion" text,
 "fecha_inicio" date,
 "estado" text,
 "zona_id" text,
 "ubicacion" text,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."obras" enable row level security;
revoke all on public."obras" from public,anon,authenticated;
grant select on public."obras" to authenticated;

create index "obras_cliente_id_idx" on public."obras"("cliente_id");

create index "obras_zona_id_idx" on public."obras"("zona_id");

insert into business_internal.models values('obras','{"path":"obras","table":"obras","key":"id","columns":{"id":{"column":"id","type":"text"},"clienteId":{"column":"cliente_id","type":"text"},"nombre":{"column":"nombre","type":"text"},"direccion":{"column":"direccion","type":"text"},"fechaInicio":{"column":"fecha_inicio","type":"date"},"estado":{"column":"estado","type":"text"},"zonaId":{"column":"zona_id","type":"text"},"ubicacion":{"column":"ubicacion","type":"text"}},"omit":[],"read":["pos","pedidos","clientes","acopios","entregas"],"write":["module:clientes","module:pos","pedidoCrear"],"scope":null,"kind":"array"}'::jsonb,10);

create table public."productos"(
 "codigo" text not null,
 "nombre" text,
 "categoria" text,
 "costo" numeric default 0,
 "unidad" text,
 "stock_minimo" numeric default 0,
 "publicado" boolean default false,
 "estado" text,
 "por_encargo" boolean default false,
 "tiempo_entrega" text,
 "peso_kg" numeric default 0,
 "presentacion" text,
 "descripcion" text,
 "usos" text,
 "observaciones" text,
 "destacado" boolean default false,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("codigo"),
 foreign key (categoria) references public.categorias(nombre) deferrable initially deferred,
 foreign key (unidad) references public.unidades(nombre) deferrable initially deferred,
 check(costo>=0),
 check(stock_minimo>=0)
);
alter table public."productos" enable row level security;
revoke all on public."productos" from public,anon,authenticated;
grant select on public."productos" to authenticated;

insert into business_internal.models values('productos','{"path":"productos","table":"productos","key":"codigo","columns":{"codigo":{"column":"codigo","type":"text"},"nombre":{"column":"nombre","type":"text"},"categoria":{"column":"categoria","type":"text"},"costo":{"column":"costo","type":"numeric"},"unidad":{"column":"unidad","type":"text"},"stockMinimo":{"column":"stock_minimo","type":"numeric"},"publicado":{"column":"publicado","type":"boolean"},"estado":{"column":"estado","type":"text"},"porEncargo":{"column":"por_encargo","type":"boolean"},"tiempoEntrega":{"column":"tiempo_entrega","type":"text"},"pesoKg":{"column":"peso_kg","type":"numeric"},"presentacion":{"column":"presentacion","type":"text"},"descripcion":{"column":"descripcion","type":"text"},"usos":{"column":"usos","type":"text"},"observaciones":{"column":"observaciones","type":"text"},"destacado":{"column":"destacado","type":"boolean"}},"omit":["stock","proveedores","proveedores"],"read":[],"write":["articulosGestionar"],"scope":null,"kind":"array"}'::jsonb,11);

create table public."stock_sucursal"(
 "id" text not null,
 "producto_codigo" text,
 "sucursal" text,
 "cantidad" numeric default 0,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key(producto_codigo) references public.productos(codigo) on delete cascade deferrable initially deferred,
 unique(producto_codigo,sucursal),
 check(cantidad>=0)
);
alter table public."stock_sucursal" enable row level security;
revoke all on public."stock_sucursal" from public,anon,authenticated;
grant select on public."stock_sucursal" to authenticated;

create index "stock_sucursal_sucursal_idx" on public."stock_sucursal"("sucursal");

insert into business_internal.models values('stock_sucursal','{"path":"productos.stock","table":"stock_sucursal","key":"__key","columns":{"__key":{"column":"id","type":"text"},"productoCodigo":{"column":"producto_codigo","type":"text"},"sucursal":{"column":"sucursal","type":"text"},"cantidad":{"column":"cantidad","type":"numeric"}},"omit":[],"read":[],"write":["inventarioMov","transferirStock","intercambioGestionar","acopioRetiro","compras","cajaPos","cajaPedidos","pedidoCobrar","devolucion","ctaCtePago","proveedoresPagos","sueldosGestionar","transporteGestionar"],"scope":"sucursal","kind":"stock"}'::jsonb,12);

create table public."producto_proveedores"(
 "proveedor_id" text,
 "costo" numeric default 0,
 "tiempo_entrega" text,
 "principal" boolean default false,
 "id" text not null,
 "producto_codigo" text,
 "orden" integer default 0,
 metadata jsonb not null default '{}'::jsonb,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key ("producto_codigo") references public."productos"("codigo") on delete cascade deferrable initially deferred,
 unique("producto_codigo",orden)
);
alter table public."producto_proveedores" enable row level security;
revoke all on public."producto_proveedores" from public,anon,authenticated;
grant select on public."producto_proveedores" to authenticated;

create index "producto_proveedores_proveedor_id_idx" on public."producto_proveedores"("proveedor_id");

create index "producto_proveedores_producto_codigo_idx" on public."producto_proveedores"("producto_codigo");

insert into business_internal.models values('producto_proveedores','{"path":"productos.proveedores","table":"producto_proveedores","key":"__key","columns":{"proveedorId":{"column":"proveedor_id","type":"text"},"costo":{"column":"costo","type":"numeric"},"tiempoEntrega":{"column":"tiempo_entrega","type":"text"},"principal":{"column":"principal","type":"boolean"},"__key":{"column":"id","type":"text"},"__parent":{"column":"producto_codigo","type":"text"},"__position":{"column":"orden","type":"integer"}},"omit":[],"read":[],"write":["articulosGestionar"],"scope":null,"kind":"child","parent":"productos","parentPath":"productos","childProp":"proveedores"}'::jsonb,13);

create table public."combos"(
 "id" text not null,
 "nombre" text,
 "descripcion" text,
 "componentes" jsonb default '{}'::jsonb,
 "precio" numeric default 0,
 "precio_pedidos" numeric default 0,
 "publicado" boolean default false,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."combos" enable row level security;
revoke all on public."combos" from public,anon,authenticated;
grant select on public."combos" to authenticated;

insert into business_internal.models values('combos','{"path":"combos","table":"combos","key":"id","columns":{"id":{"column":"id","type":"text"},"nombre":{"column":"nombre","type":"text"},"descripcion":{"column":"descripcion","type":"text"},"componentes":{"column":"componentes","type":"jsonb"},"precio":{"column":"precio","type":"numeric"},"precioPedidos":{"column":"precio_pedidos","type":"numeric"},"publicado":{"column":"publicado","type":"boolean"}},"omit":["componentes"],"read":[],"write":["articulosGestionar"],"scope":null,"kind":"array"}'::jsonb,14);

create table public."combo_componentes"(
 "codigo" text,
 "cantidad" numeric default 0,
 "id" text not null,
 "combo_id" text,
 "orden" integer default 0,
 metadata jsonb not null default '{}'::jsonb,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key ("combo_id") references public."combos"("id") on delete cascade deferrable initially deferred,
 foreign key(codigo) references public.productos(codigo) deferrable initially deferred,
 unique("combo_id",orden)
);
alter table public."combo_componentes" enable row level security;
revoke all on public."combo_componentes" from public,anon,authenticated;
grant select on public."combo_componentes" to authenticated;

create index "combo_componentes_combo_id_idx" on public."combo_componentes"("combo_id");

insert into business_internal.models values('combo_componentes','{"path":"combos.componentes","table":"combo_componentes","key":"__key","columns":{"codigo":{"column":"codigo","type":"text"},"cantidad":{"column":"cantidad","type":"numeric"},"__key":{"column":"id","type":"text"},"__parent":{"column":"combo_id","type":"text"},"__position":{"column":"orden","type":"integer"}},"omit":[],"read":[],"write":["articulosGestionar"],"scope":null,"kind":"child","parent":"combos","parentPath":"combos","childProp":"componentes"}'::jsonb,15);

create table public."ventas"(
 "numero" bigint not null,
 "cliente_id" text,
 "vendedor" text,
 "sucursal" text,
 "items" jsonb default '{}'::jsonb,
 "subtotal" numeric default 0,
 "descuento" numeric default 0,
 "total" numeric default 0,
 "entrega" jsonb default '{}'::jsonb,
 "observaciones" text,
 "fecha" date,
 "hora" text,
 "fecha_cobro" date,
 "estado" text,
 "medio_pago" text,
 "modalidad" text,
 "pagos" jsonb default '{}'::jsonb,
 "obra_id" text,
 "descuento_pct" numeric default 0,
 "condicion" text,
 "cobrado_por" text,
 "vuelto" numeric default 0,
 "encargo" jsonb default '{}'::jsonb,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("numero")
);
alter table public."ventas" enable row level security;
revoke all on public."ventas" from public,anon,authenticated;
grant select on public."ventas" to authenticated;

create index "ventas_cliente_id_idx" on public."ventas"("cliente_id");

create index "ventas_sucursal_idx" on public."ventas"("sucursal");

create index "ventas_obra_id_idx" on public."ventas"("obra_id");

insert into business_internal.models values('ventas','{"path":"pedidos","table":"ventas","key":"numero","columns":{"numero":{"column":"numero","type":"bigint"},"clienteId":{"column":"cliente_id","type":"text"},"vendedor":{"column":"vendedor","type":"text"},"sucursal":{"column":"sucursal","type":"text"},"items":{"column":"items","type":"jsonb"},"subtotal":{"column":"subtotal","type":"numeric"},"descuento":{"column":"descuento","type":"numeric"},"total":{"column":"total","type":"numeric"},"entrega":{"column":"entrega","type":"jsonb"},"observaciones":{"column":"observaciones","type":"text"},"fecha":{"column":"fecha","type":"date"},"hora":{"column":"hora","type":"text"},"fechaCobro":{"column":"fecha_cobro","type":"date"},"estado":{"column":"estado","type":"text"},"medioPago":{"column":"medio_pago","type":"text"},"modalidad":{"column":"modalidad","type":"text"},"pagos":{"column":"pagos","type":"jsonb"},"obraId":{"column":"obra_id","type":"text"},"descuentoPct":{"column":"descuento_pct","type":"numeric"},"condicion":{"column":"condicion","type":"text"},"cobradoPor":{"column":"cobrado_por","type":"text"},"vuelto":{"column":"vuelto","type":"numeric"},"encargo":{"column":"encargo","type":"jsonb"}},"omit":["items","pagos"],"read":["pos","caja","pedidos","entregas","cuentascorrientes","acopios","comprobantes","reportes","estadisticas"],"write":["module:pos","cajaPos","pedidoGestionar","devolucion"],"scope":"sucursal","kind":"array"}'::jsonb,16);

create table public."venta_items"(
 "codigo" text,
 "nombre" text,
 "cantidad" numeric default 0,
 "precio" numeric default 0,
 "costo" numeric default 0,
 "id" text not null,
 "venta_numero" bigint default 0,
 "orden" integer default 0,
 "es_combo" boolean default false,
 "componentes" jsonb default '{}'::jsonb,
 "precio_fijo" boolean default false,
 metadata jsonb not null default '{}'::jsonb,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key ("venta_numero") references public."ventas"("numero") on delete cascade deferrable initially deferred,
 producto_codigo text generated always as (case when coalesce(es_combo,false) then null else codigo end) stored,
 foreign key(producto_codigo) references public.productos(codigo) deferrable initially deferred,
 unique("venta_numero",orden)
);
alter table public."venta_items" enable row level security;
revoke all on public."venta_items" from public,anon,authenticated;
grant select on public."venta_items" to authenticated;

create index "venta_items_venta_numero_idx" on public."venta_items"("venta_numero");

insert into business_internal.models values('venta_items','{"path":"pedidos.items","table":"venta_items","key":"__key","columns":{"codigo":{"column":"codigo","type":"text"},"nombre":{"column":"nombre","type":"text"},"cantidad":{"column":"cantidad","type":"numeric"},"precio":{"column":"precio","type":"numeric"},"costo":{"column":"costo","type":"numeric"},"__key":{"column":"id","type":"text"},"__parent":{"column":"venta_numero","type":"bigint"},"__position":{"column":"orden","type":"integer"},"esCombo":{"column":"es_combo","type":"boolean"},"componentes":{"column":"componentes","type":"jsonb"},"precioFijo":{"column":"precio_fijo","type":"boolean"}},"omit":[],"read":["pos","caja","pedidos","entregas","cuentascorrientes","acopios","comprobantes","reportes","estadisticas"],"write":["module:pos","cajaPos","pedidoGestionar","devolucion"],"scope":null,"kind":"child","parent":"ventas","parentPath":"pedidos","childProp":"items"}'::jsonb,17);

create table public."venta_pagos"(
 "medio" text,
 "monto" numeric default 0,
 "plan_id" text,
 "recargo" numeric default 0,
 "cupon" text,
 "id" text not null,
 "venta_numero" bigint default 0,
 "orden" integer default 0,
 "referencia" text,
 "cheque" jsonb default '{}'::jsonb,
 metadata jsonb not null default '{}'::jsonb,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key ("venta_numero") references public."ventas"("numero") on delete cascade deferrable initially deferred,
 unique("venta_numero",orden)
);
alter table public."venta_pagos" enable row level security;
revoke all on public."venta_pagos" from public,anon,authenticated;
grant select on public."venta_pagos" to authenticated;

create index "venta_pagos_venta_numero_idx" on public."venta_pagos"("venta_numero");

insert into business_internal.models values('venta_pagos','{"path":"pedidos.pagos","table":"venta_pagos","key":"__key","columns":{"medio":{"column":"medio","type":"text"},"monto":{"column":"monto","type":"numeric"},"planId":{"column":"plan_id","type":"text"},"recargo":{"column":"recargo","type":"numeric"},"cupon":{"column":"cupon","type":"text"},"__key":{"column":"id","type":"text"},"__parent":{"column":"venta_numero","type":"bigint"},"__position":{"column":"orden","type":"integer"},"referencia":{"column":"referencia","type":"text"},"cheque":{"column":"cheque","type":"jsonb"}},"omit":[],"read":["pos","caja","pedidos","entregas","cuentascorrientes","acopios","comprobantes","reportes","estadisticas"],"write":["cajaPos","cajaPedidos","pedidoCobrar","devolucion","ctaCtePago","proveedoresPagos","sueldosGestionar","transporteGestionar"],"scope":null,"kind":"child","parent":"ventas","parentPath":"pedidos","childProp":"pagos"}'::jsonb,18);

create table public."pedidos_venta"(
 "numero" bigint not null,
 "etapa" text,
 "cliente_id" text,
 "obra_id" text,
 "vendedor" text,
 "origen" text,
 "sucursal" text,
 "sucursal_entrega" text,
 "items" jsonb default '{}'::jsonb,
 "descuento_pct" numeric default 0,
 "subtotal" numeric default 0,
 "descuento" numeric default 0,
 "flete" jsonb default '{}'::jsonb,
 "flete_monto" numeric default 0,
 "total" numeric default 0,
 "pagos" jsonb default '{}'::jsonb,
 "fecha" date,
 "hora" text,
 "fecha_confirmacion" date,
 "fecha_llegada_estimada" date,
 "fecha_vencimiento" date,
 "fecha_recibido" date,
 "fecha_entregado" date,
 "entrega" jsonb default '{}'::jsonb,
 "observaciones" text,
 "historial" jsonb default '{}'::jsonb,
 "encargo" jsonb default '{}'::jsonb,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("numero")
);
alter table public."pedidos_venta" enable row level security;
revoke all on public."pedidos_venta" from public,anon,authenticated;
grant select on public."pedidos_venta" to authenticated;

create index "pedidos_venta_cliente_id_idx" on public."pedidos_venta"("cliente_id");

create index "pedidos_venta_obra_id_idx" on public."pedidos_venta"("obra_id");

create index "pedidos_venta_sucursal_idx" on public."pedidos_venta"("sucursal");

create index "pedidos_venta_sucursal_entrega_idx" on public."pedidos_venta"("sucursal_entrega");

insert into business_internal.models values('pedidos_venta','{"path":"pedidosVenta","table":"pedidos_venta","key":"numero","columns":{"numero":{"column":"numero","type":"bigint"},"etapa":{"column":"etapa","type":"text"},"clienteId":{"column":"cliente_id","type":"text"},"obraId":{"column":"obra_id","type":"text"},"vendedor":{"column":"vendedor","type":"text"},"origen":{"column":"origen","type":"text"},"sucursal":{"column":"sucursal","type":"text"},"sucursalEntrega":{"column":"sucursal_entrega","type":"text"},"items":{"column":"items","type":"jsonb"},"descuentoPct":{"column":"descuento_pct","type":"numeric"},"subtotal":{"column":"subtotal","type":"numeric"},"descuento":{"column":"descuento","type":"numeric"},"flete":{"column":"flete","type":"jsonb"},"fleteMonto":{"column":"flete_monto","type":"numeric"},"total":{"column":"total","type":"numeric"},"pagos":{"column":"pagos","type":"jsonb"},"fecha":{"column":"fecha","type":"date"},"hora":{"column":"hora","type":"text"},"fechaConfirmacion":{"column":"fecha_confirmacion","type":"date"},"fechaLlegadaEstimada":{"column":"fecha_llegada_estimada","type":"date"},"fechaVencimiento":{"column":"fecha_vencimiento","type":"date"},"fechaRecibido":{"column":"fecha_recibido","type":"date"},"fechaEntregado":{"column":"fecha_entregado","type":"date"},"entrega":{"column":"entrega","type":"jsonb"},"observaciones":{"column":"observaciones","type":"text"},"historial":{"column":"historial","type":"jsonb"},"encargo":{"column":"encargo","type":"jsonb"}},"omit":["items","pagos"],"read":["pedidos","caja","compras","entregas","comprobantes","reportes","estadisticas"],"write":["pedidoCrear","pedidoCobrar","pedidoGestionar"],"scope":"sucursal","kind":"array"}'::jsonb,19);

create table public."pedido_venta_items"(
 "codigo" text,
 "nombre" text,
 "cantidad" numeric default 0,
 "precio" numeric default 0,
 "costo" numeric default 0,
 "id" text not null,
 "pedido_numero" bigint default 0,
 "orden" integer default 0,
 metadata jsonb not null default '{}'::jsonb,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key ("pedido_numero") references public."pedidos_venta"("numero") on delete cascade deferrable initially deferred,
 foreign key(codigo) references public.productos(codigo) deferrable initially deferred,
 unique("pedido_numero",orden)
);
alter table public."pedido_venta_items" enable row level security;
revoke all on public."pedido_venta_items" from public,anon,authenticated;
grant select on public."pedido_venta_items" to authenticated;

create index "pedido_venta_items_pedido_numero_idx" on public."pedido_venta_items"("pedido_numero");

insert into business_internal.models values('pedido_venta_items','{"path":"pedidosVenta.items","table":"pedido_venta_items","key":"__key","columns":{"codigo":{"column":"codigo","type":"text"},"nombre":{"column":"nombre","type":"text"},"cantidad":{"column":"cantidad","type":"numeric"},"precio":{"column":"precio","type":"numeric"},"costo":{"column":"costo","type":"numeric"},"__key":{"column":"id","type":"text"},"__parent":{"column":"pedido_numero","type":"bigint"},"__position":{"column":"orden","type":"integer"}},"omit":[],"read":["pedidos","caja","compras","entregas","comprobantes","reportes","estadisticas"],"write":["pedidoCrear","pedidoCobrar","pedidoGestionar"],"scope":null,"kind":"child","parent":"pedidos_venta","parentPath":"pedidosVenta","childProp":"items"}'::jsonb,20);

create table public."pedido_venta_pagos"(
 "legacy_id" text,
 "fecha" date,
 "hora" text,
 "monto" numeric default 0,
 "medio" text,
 "tipo" text,
 "usuario" text,
 "referencia" text,
 "acreditacion" text,
 "id" text not null,
 "pedido_numero" bigint default 0,
 "orden" integer default 0,
 metadata jsonb not null default '{}'::jsonb,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key ("pedido_numero") references public."pedidos_venta"("numero") on delete cascade deferrable initially deferred,
 unique("pedido_numero",orden)
);
alter table public."pedido_venta_pagos" enable row level security;
revoke all on public."pedido_venta_pagos" from public,anon,authenticated;
grant select on public."pedido_venta_pagos" to authenticated;

create index "pedido_venta_pagos_pedido_numero_idx" on public."pedido_venta_pagos"("pedido_numero");

insert into business_internal.models values('pedido_venta_pagos','{"path":"pedidosVenta.pagos","table":"pedido_venta_pagos","key":"__key","columns":{"id":{"column":"legacy_id","type":"text"},"fecha":{"column":"fecha","type":"date"},"hora":{"column":"hora","type":"text"},"monto":{"column":"monto","type":"numeric"},"medio":{"column":"medio","type":"text"},"tipo":{"column":"tipo","type":"text"},"usuario":{"column":"usuario","type":"text"},"referencia":{"column":"referencia","type":"text"},"acreditacion":{"column":"acreditacion","type":"text"},"__key":{"column":"id","type":"text"},"__parent":{"column":"pedido_numero","type":"bigint"},"__position":{"column":"orden","type":"integer"}},"omit":[],"read":["pedidos","caja","compras","entregas","comprobantes","reportes","estadisticas"],"write":["pedidoCobrar","cajaPedidos"],"scope":null,"kind":"child","parent":"pedidos_venta","parentPath":"pedidosVenta","childProp":"pagos"}'::jsonb,21);

create table public."movimientos_caja"(
 "id" text not null,
 "pedido_numero" numeric default 0,
 "tipo" text,
 "canal" text,
 "sucursal" text,
 "medio_pago" text,
 "monto" numeric default 0,
 "fecha" date,
 "hora" text,
 "usuario" text,
 "acreditacion" text,
 "referencia" text,
 "plan_id" text,
 "recargo" numeric default 0,
 "cupon" text,
 "pedido_venta_numero" numeric default 0,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."movimientos_caja" enable row level security;
revoke all on public."movimientos_caja" from public,anon,authenticated;
grant select on public."movimientos_caja" to authenticated;

create index "movimientos_caja_sucursal_idx" on public."movimientos_caja"("sucursal");

insert into business_internal.models values('movimientos_caja','{"path":"movimientosCaja","table":"movimientos_caja","key":"id","columns":{"id":{"column":"id","type":"text"},"pedidoNumero":{"column":"pedido_numero","type":"numeric"},"tipo":{"column":"tipo","type":"text"},"canal":{"column":"canal","type":"text"},"sucursal":{"column":"sucursal","type":"text"},"medioPago":{"column":"medio_pago","type":"text"},"monto":{"column":"monto","type":"numeric"},"fecha":{"column":"fecha","type":"date"},"hora":{"column":"hora","type":"text"},"usuario":{"column":"usuario","type":"text"},"acreditacion":{"column":"acreditacion","type":"text"},"referencia":{"column":"referencia","type":"text"},"planId":{"column":"plan_id","type":"text"},"recargo":{"column":"recargo","type":"numeric"},"cupon":{"column":"cupon","type":"text"},"pedidoVentaNumero":{"column":"pedido_venta_numero","type":"numeric"}},"omit":[],"read":["caja","cajadiaria","reportes","estadisticas","cuentascorrientes","proveedores"],"write":["cajaPos","cajaPedidos","pedidoCobrar","devolucion","ctaCtePago","proveedoresPagos","sueldosGestionar","transporteGestionar"],"scope":"sucursal","kind":"array"}'::jsonb,22);

create table public."movimientos_manuales"(
 "id" text not null,
 "caja" text,
 "tipo" text,
 "sucursal" text,
 "monto" numeric default 0,
 "descripcion" text,
 "fecha" date,
 "hora" text,
 "usuario" text,
 "categoria" text,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."movimientos_manuales" enable row level security;
revoke all on public."movimientos_manuales" from public,anon,authenticated;
grant select on public."movimientos_manuales" to authenticated;

create index "movimientos_manuales_sucursal_idx" on public."movimientos_manuales"("sucursal");

insert into business_internal.models values('movimientos_manuales','{"path":"movimientosManuales","table":"movimientos_manuales","key":"id","columns":{"id":{"column":"id","type":"text"},"caja":{"column":"caja","type":"text"},"tipo":{"column":"tipo","type":"text"},"sucursal":{"column":"sucursal","type":"text"},"monto":{"column":"monto","type":"numeric"},"descripcion":{"column":"descripcion","type":"text"},"fecha":{"column":"fecha","type":"date"},"hora":{"column":"hora","type":"text"},"usuario":{"column":"usuario","type":"text"},"categoria":{"column":"categoria","type":"text"}},"omit":[],"read":["caja","cajadiaria","reportes","personal"],"write":["cajaPos","cajaPedidos","pedidoCobrar","devolucion","ctaCtePago","proveedoresPagos","sueldosGestionar","transporteGestionar"],"scope":"sucursal","kind":"array"}'::jsonb,23);

create table public."movimientos_stock"(
 "id" text not null,
 "codigo" text,
 "tipo" text,
 "cantidad" numeric default 0,
 "sucursal" text,
 "usuario" text,
 "observacion" text,
 "fecha" date,
 "hora" text,
 "costo_unit" numeric default 0,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key(codigo) references public.productos(codigo) deferrable initially deferred
);
alter table public."movimientos_stock" enable row level security;
revoke all on public."movimientos_stock" from public,anon,authenticated;
grant select on public."movimientos_stock" to authenticated;

create index "movimientos_stock_sucursal_idx" on public."movimientos_stock"("sucursal");

insert into business_internal.models values('movimientos_stock','{"path":"movimientosStock","table":"movimientos_stock","key":"id","columns":{"id":{"column":"id","type":"text"},"codigo":{"column":"codigo","type":"text"},"tipo":{"column":"tipo","type":"text"},"cantidad":{"column":"cantidad","type":"numeric"},"sucursal":{"column":"sucursal","type":"text"},"usuario":{"column":"usuario","type":"text"},"observacion":{"column":"observacion","type":"text"},"fecha":{"column":"fecha","type":"date"},"hora":{"column":"hora","type":"text"},"costoUnit":{"column":"costo_unit","type":"numeric"}},"omit":[],"read":["inventario","compras","acopios","entregas","reportes"],"write":["inventarioMov","transferirStock","intercambioGestionar","acopioRetiro","compras","cajaPos","cajaPedidos","pedidoCobrar","devolucion","ctaCtePago","proveedoresPagos","sueldosGestionar","transporteGestionar"],"scope":"sucursal","kind":"array"}'::jsonb,24);

create table public."entregas"(
 "id" text not null,
 "pedido_numero" text,
 "cliente_id" text,
 "sucursal" text,
 "zona_id" text,
 "direccion" text,
 "localidad" text,
 "telefono" text,
 "fecha_prevista" date,
 "productos" jsonb default '{}'::jsonb,
 "observaciones" text,
 "estado" text,
 "historial" jsonb default '{}'::jsonb,
 "pedido_venta_numero" numeric default 0,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."entregas" enable row level security;
revoke all on public."entregas" from public,anon,authenticated;
grant select on public."entregas" to authenticated;

create index "entregas_cliente_id_idx" on public."entregas"("cliente_id");

create index "entregas_sucursal_idx" on public."entregas"("sucursal");

create index "entregas_zona_id_idx" on public."entregas"("zona_id");

insert into business_internal.models values('entregas','{"path":"entregas","table":"entregas","key":"id","columns":{"id":{"column":"id","type":"text"},"pedidoNumero":{"column":"pedido_numero","type":"text"},"clienteId":{"column":"cliente_id","type":"text"},"sucursal":{"column":"sucursal","type":"text"},"zonaId":{"column":"zona_id","type":"text"},"direccion":{"column":"direccion","type":"text"},"localidad":{"column":"localidad","type":"text"},"telefono":{"column":"telefono","type":"text"},"fechaPrevista":{"column":"fecha_prevista","type":"date"},"productos":{"column":"productos","type":"jsonb"},"observaciones":{"column":"observaciones","type":"text"},"estado":{"column":"estado","type":"text"},"historial":{"column":"historial","type":"jsonb"},"pedidoVentaNumero":{"column":"pedido_venta_numero","type":"numeric"}},"omit":["productos"],"read":["entregas","pos","pedidos","acopios","comprobantes"],"write":["entregaEstado","hojaReparto","acopioRetiro","cajaPos","pedidoGestionar","pedidoCobrar"],"scope":"sucursal","kind":"array"}'::jsonb,25);

create table public."entrega_items"(
 "codigo" text,
 "nombre" text,
 "cantidad" numeric default 0,
 "precio" numeric default 0,
 "costo" numeric default 0,
 "id" text not null,
 "entrega_id" text,
 "orden" integer default 0,
 metadata jsonb not null default '{}'::jsonb,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key ("entrega_id") references public."entregas"("id") on delete cascade deferrable initially deferred,
 foreign key(codigo) references public.productos(codigo) deferrable initially deferred,
 unique("entrega_id",orden)
);
alter table public."entrega_items" enable row level security;
revoke all on public."entrega_items" from public,anon,authenticated;
grant select on public."entrega_items" to authenticated;

create index "entrega_items_entrega_id_idx" on public."entrega_items"("entrega_id");

insert into business_internal.models values('entrega_items','{"path":"entregas.productos","table":"entrega_items","key":"__key","columns":{"codigo":{"column":"codigo","type":"text"},"nombre":{"column":"nombre","type":"text"},"cantidad":{"column":"cantidad","type":"numeric"},"precio":{"column":"precio","type":"numeric"},"costo":{"column":"costo","type":"numeric"},"__key":{"column":"id","type":"text"},"__parent":{"column":"entrega_id","type":"text"},"__position":{"column":"orden","type":"integer"}},"omit":[],"read":["entregas","pos","pedidos","acopios","comprobantes"],"write":["entregaEstado","hojaReparto","acopioRetiro","cajaPos","pedidoGestionar","pedidoCobrar"],"scope":null,"kind":"child","parent":"entregas","parentPath":"entregas","childProp":"productos"}'::jsonb,26);

create table public."acopios"(
 "id" text not null,
 "cliente_id" text,
 "sucursal" text,
 "fecha" date,
 "materiales" jsonb default '{}'::jsonb,
 "historial" jsonb default '{}'::jsonb,
 "pagos" jsonb default '{}'::jsonb,
 "total_venta" numeric default 0,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."acopios" enable row level security;
revoke all on public."acopios" from public,anon,authenticated;
grant select on public."acopios" to authenticated;

create index "acopios_cliente_id_idx" on public."acopios"("cliente_id");

create index "acopios_sucursal_idx" on public."acopios"("sucursal");

insert into business_internal.models values('acopios','{"path":"acopios","table":"acopios","key":"id","columns":{"id":{"column":"id","type":"text"},"clienteId":{"column":"cliente_id","type":"text"},"sucursal":{"column":"sucursal","type":"text"},"fecha":{"column":"fecha","type":"date"},"materiales":{"column":"materiales","type":"jsonb"},"historial":{"column":"historial","type":"jsonb"},"pagos":{"column":"pagos","type":"jsonb"},"totalVenta":{"column":"total_venta","type":"numeric"}},"omit":["materiales","pagos"],"read":["acopios","pos","caja","entregas","cuentascorrientes","comprobantes"],"write":["acopioRetiro","cajaPos","cajaPedidos","devolucion","ctaCtePago"],"scope":"sucursal","kind":"array"}'::jsonb,27);

create table public."acopio_materiales"(
 "codigo" text,
 "nombre" text,
 "comprado" numeric default 0,
 "retirado" numeric default 0,
 "id" text not null,
 "acopio_id" text,
 "orden" integer default 0,
 metadata jsonb not null default '{}'::jsonb,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key ("acopio_id") references public."acopios"("id") on delete cascade deferrable initially deferred,
 foreign key(codigo) references public.productos(codigo) deferrable initially deferred,
 unique("acopio_id",orden)
);
alter table public."acopio_materiales" enable row level security;
revoke all on public."acopio_materiales" from public,anon,authenticated;
grant select on public."acopio_materiales" to authenticated;

create index "acopio_materiales_acopio_id_idx" on public."acopio_materiales"("acopio_id");

insert into business_internal.models values('acopio_materiales','{"path":"acopios.materiales","table":"acopio_materiales","key":"__key","columns":{"codigo":{"column":"codigo","type":"text"},"nombre":{"column":"nombre","type":"text"},"comprado":{"column":"comprado","type":"numeric"},"retirado":{"column":"retirado","type":"numeric"},"__key":{"column":"id","type":"text"},"__parent":{"column":"acopio_id","type":"text"},"__position":{"column":"orden","type":"integer"}},"omit":[],"read":["acopios","pos","caja","entregas","cuentascorrientes","comprobantes"],"write":["acopioRetiro","cajaPos","cajaPedidos","devolucion","ctaCtePago"],"scope":null,"kind":"child","parent":"acopios","parentPath":"acopios","childProp":"materiales"}'::jsonb,28);

create table public."acopio_pagos"(
 "fecha" date,
 "monto" numeric default 0,
 "medio" text,
 "usuario" text,
 "tipo" text,
 "id" text not null,
 "acopio_id" text,
 "orden" integer default 0,
 metadata jsonb not null default '{}'::jsonb,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key ("acopio_id") references public."acopios"("id") on delete cascade deferrable initially deferred,
 unique("acopio_id",orden)
);
alter table public."acopio_pagos" enable row level security;
revoke all on public."acopio_pagos" from public,anon,authenticated;
grant select on public."acopio_pagos" to authenticated;

create index "acopio_pagos_acopio_id_idx" on public."acopio_pagos"("acopio_id");

insert into business_internal.models values('acopio_pagos','{"path":"acopios.pagos","table":"acopio_pagos","key":"__key","columns":{"fecha":{"column":"fecha","type":"date"},"monto":{"column":"monto","type":"numeric"},"medio":{"column":"medio","type":"text"},"usuario":{"column":"usuario","type":"text"},"tipo":{"column":"tipo","type":"text"},"__key":{"column":"id","type":"text"},"__parent":{"column":"acopio_id","type":"text"},"__position":{"column":"orden","type":"integer"}},"omit":[],"read":["acopios","pos","caja","entregas","cuentascorrientes","comprobantes"],"write":["acopioRetiro","cajaPos","cajaPedidos","devolucion","ctaCtePago"],"scope":null,"kind":"child","parent":"acopios","parentPath":"acopios","childProp":"pagos"}'::jsonb,29);

create table public."presupuestos"(
 "numero" text not null,
 "cliente_id" text,
 "sucursal" text,
 "fecha" date,
 "fecha_vencimiento" date,
 "filas" jsonb default '{}'::jsonb,
 "estado" text,
 "pedido_numero" text,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("numero")
);
alter table public."presupuestos" enable row level security;
revoke all on public."presupuestos" from public,anon,authenticated;
grant select on public."presupuestos" to authenticated;

create index "presupuestos_cliente_id_idx" on public."presupuestos"("cliente_id");

create index "presupuestos_sucursal_idx" on public."presupuestos"("sucursal");

insert into business_internal.models values('presupuestos','{"path":"presupuestos","table":"presupuestos","key":"numero","columns":{"numero":{"column":"numero","type":"text"},"clienteId":{"column":"cliente_id","type":"text"},"sucursal":{"column":"sucursal","type":"text"},"fecha":{"column":"fecha","type":"date"},"fechaVencimiento":{"column":"fecha_vencimiento","type":"date"},"filas":{"column":"filas","type":"jsonb"},"estado":{"column":"estado","type":"text"},"pedidoNumero":{"column":"pedido_numero","type":"text"}},"omit":["filas"],"read":["pos","pedidos","comprobantes"],"write":["pedidoCrear","module:pos"],"scope":"sucursal","kind":"array"}'::jsonb,30);

create table public."presupuesto_items"(
 "codigo" text,
 "nombre" text,
 "cantidad" numeric default 0,
 "precio" numeric default 0,
 "id" text not null,
 "presupuesto_id" text,
 "orden" integer default 0,
 metadata jsonb not null default '{}'::jsonb,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key ("presupuesto_id") references public."presupuestos"("numero") on delete cascade deferrable initially deferred,
 foreign key(codigo) references public.productos(codigo) deferrable initially deferred,
 unique("presupuesto_id",orden)
);
alter table public."presupuesto_items" enable row level security;
revoke all on public."presupuesto_items" from public,anon,authenticated;
grant select on public."presupuesto_items" to authenticated;

create index "presupuesto_items_presupuesto_id_idx" on public."presupuesto_items"("presupuesto_id");

insert into business_internal.models values('presupuesto_items','{"path":"presupuestos.filas","table":"presupuesto_items","key":"__key","columns":{"codigo":{"column":"codigo","type":"text"},"nombre":{"column":"nombre","type":"text"},"cantidad":{"column":"cantidad","type":"numeric"},"precio":{"column":"precio","type":"numeric"},"__key":{"column":"id","type":"text"},"__parent":{"column":"presupuesto_id","type":"text"},"__position":{"column":"orden","type":"integer"}},"omit":[],"read":["pos","pedidos","comprobantes"],"write":["pedidoCrear","module:pos"],"scope":null,"kind":"child","parent":"presupuestos","parentPath":"presupuestos","childProp":"filas"}'::jsonb,31);

create table public."ordenes_compra"(
 "id" text not null,
 "numero" bigint default 0,
 "proveedor_id" text,
 "sucursal" text,
 "fecha" date,
 "items" jsonb default '{}'::jsonb,
 "estado" text,
 "usuario" text,
 "observaciones" text,
 "pago" jsonb default '{}'::jsonb,
 "factura_id" text,
 "pedido_numero" numeric default 0,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."ordenes_compra" enable row level security;
revoke all on public."ordenes_compra" from public,anon,authenticated;
grant select on public."ordenes_compra" to authenticated;

create index "ordenes_compra_proveedor_id_idx" on public."ordenes_compra"("proveedor_id");

create index "ordenes_compra_sucursal_idx" on public."ordenes_compra"("sucursal");

insert into business_internal.models values('ordenes_compra','{"path":"ordenesCompra","table":"ordenes_compra","key":"id","columns":{"id":{"column":"id","type":"text"},"numero":{"column":"numero","type":"bigint"},"proveedorId":{"column":"proveedor_id","type":"text"},"sucursal":{"column":"sucursal","type":"text"},"fecha":{"column":"fecha","type":"date"},"items":{"column":"items","type":"jsonb"},"estado":{"column":"estado","type":"text"},"usuario":{"column":"usuario","type":"text"},"observaciones":{"column":"observaciones","type":"text"},"pago":{"column":"pago","type":"jsonb"},"facturaId":{"column":"factura_id","type":"text"},"pedidoNumero":{"column":"pedido_numero","type":"numeric"}},"omit":["items"],"read":["compras","proveedores","inventario","pedidos"],"write":["compras","cajaPos","pedidoCobrar","pedidoGestionar"],"scope":"sucursal","kind":"array"}'::jsonb,32);

create table public."orden_compra_items"(
 "codigo" text,
 "nombre" text,
 "cantidad" numeric default 0,
 "cantidad_recibida" numeric default 0,
 "costo_unitario" numeric default 0,
 "id" text not null,
 "orden_compra_id" text,
 "orden" integer default 0,
 metadata jsonb not null default '{}'::jsonb,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key ("orden_compra_id") references public."ordenes_compra"("id") on delete cascade deferrable initially deferred,
 foreign key(codigo) references public.productos(codigo) deferrable initially deferred,
 unique("orden_compra_id",orden)
);
alter table public."orden_compra_items" enable row level security;
revoke all on public."orden_compra_items" from public,anon,authenticated;
grant select on public."orden_compra_items" to authenticated;

create index "orden_compra_items_orden_compra_id_idx" on public."orden_compra_items"("orden_compra_id");

insert into business_internal.models values('orden_compra_items','{"path":"ordenesCompra.items","table":"orden_compra_items","key":"__key","columns":{"codigo":{"column":"codigo","type":"text"},"nombre":{"column":"nombre","type":"text"},"cantidad":{"column":"cantidad","type":"numeric"},"cantidadRecibida":{"column":"cantidad_recibida","type":"numeric"},"costoUnitario":{"column":"costo_unitario","type":"numeric"},"__key":{"column":"id","type":"text"},"__parent":{"column":"orden_compra_id","type":"text"},"__position":{"column":"orden","type":"integer"}},"omit":[],"read":["compras","proveedores","inventario","pedidos"],"write":["compras","cajaPos","pedidoCobrar","pedidoGestionar"],"scope":null,"kind":"child","parent":"ordenes_compra","parentPath":"ordenesCompra","childProp":"items"}'::jsonb,33);

create table public."notas_credito"(
 "id" text not null,
 "numero" text,
 "pedido_numero" bigint default 0,
 "cliente_id" text,
 "sucursal" text,
 "fecha" date,
 "total" numeric default 0,
 "usuario" text,
 "observacion" text,
 "items" jsonb default '{}'::jsonb,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."notas_credito" enable row level security;
revoke all on public."notas_credito" from public,anon,authenticated;
grant select on public."notas_credito" to authenticated;

create index "notas_credito_cliente_id_idx" on public."notas_credito"("cliente_id");

create index "notas_credito_sucursal_idx" on public."notas_credito"("sucursal");

insert into business_internal.models values('notas_credito','{"path":"notasCredito","table":"notas_credito","key":"id","columns":{"id":{"column":"id","type":"text"},"numero":{"column":"numero","type":"text"},"pedidoNumero":{"column":"pedido_numero","type":"bigint"},"clienteId":{"column":"cliente_id","type":"text"},"sucursal":{"column":"sucursal","type":"text"},"fecha":{"column":"fecha","type":"date"},"total":{"column":"total","type":"numeric"},"usuario":{"column":"usuario","type":"text"},"observacion":{"column":"observacion","type":"text"},"items":{"column":"items","type":"jsonb"}},"omit":["items"],"read":["caja","comprobantes","cuentascorrientes"],"write":["devolucion"],"scope":"sucursal","kind":"array"}'::jsonb,34);

create table public."nota_credito_items"(
 "id" text not null,
 "notas_credit_id" text,
 "orden" integer default 0,
 "codigo" text,
 "cantidad" numeric default 0,
 "precio" numeric default 0,
 metadata jsonb not null default '{}'::jsonb,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key ("notas_credit_id") references public."notas_credito"("id") on delete cascade deferrable initially deferred,
 foreign key(codigo) references public.productos(codigo) deferrable initially deferred,
 unique("notas_credit_id",orden)
);
alter table public."nota_credito_items" enable row level security;
revoke all on public."nota_credito_items" from public,anon,authenticated;
grant select on public."nota_credito_items" to authenticated;

create index "nota_credito_items_notas_credit_id_idx" on public."nota_credito_items"("notas_credit_id");

insert into business_internal.models values('nota_credito_items','{"path":"notasCredito.items","table":"nota_credito_items","key":"__key","columns":{"__key":{"column":"id","type":"text"},"__parent":{"column":"notas_credit_id","type":"text"},"__position":{"column":"orden","type":"integer"},"codigo":{"column":"codigo","type":"text"},"cantidad":{"column":"cantidad","type":"numeric"},"precio":{"column":"precio","type":"numeric"}},"omit":[],"read":["caja","comprobantes","cuentascorrientes"],"write":["devolucion"],"scope":null,"kind":"child","parent":"notas_credito","parentPath":"notasCredito","childProp":"items"}'::jsonb,35);

create table public."intercambios_stock"(
 "id" text not null,
 "numero" bigint default 0,
 "codigo" text,
 "nombre" text,
 "cantidad" numeric default 0,
 "origen" text,
 "destino" text,
 "estado" text,
 "solicitado_por" text,
 "fecha" date,
 "hora" text,
 "motivo" text,
 "historial" jsonb default '{}'::jsonb,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key(codigo) references public.productos(codigo) deferrable initially deferred
);
alter table public."intercambios_stock" enable row level security;
revoke all on public."intercambios_stock" from public,anon,authenticated;
grant select on public."intercambios_stock" to authenticated;

insert into business_internal.models values('intercambios_stock','{"path":"intercambios","table":"intercambios_stock","key":"id","columns":{"id":{"column":"id","type":"text"},"numero":{"column":"numero","type":"bigint"},"codigo":{"column":"codigo","type":"text"},"nombre":{"column":"nombre","type":"text"},"cantidad":{"column":"cantidad","type":"numeric"},"origen":{"column":"origen","type":"text"},"destino":{"column":"destino","type":"text"},"estado":{"column":"estado","type":"text"},"solicitadoPor":{"column":"solicitado_por","type":"text"},"fecha":{"column":"fecha","type":"date"},"hora":{"column":"hora","type":"text"},"motivo":{"column":"motivo","type":"text"},"historial":{"column":"historial","type":"jsonb"}},"omit":[],"read":["intercambios","inventario"],"write":["intercambioSolicitar","intercambioGestionar","transferirStock"],"scope":"destino","kind":"array","secondaryScope":"origen"}'::jsonb,36);

create table public."notificaciones"(
 "id" text not null,
 "fecha" date,
 "hora" text,
 "texto" text,
 "modulo" text,
 "sucursales" jsonb default '{}'::jsonb,
 "leido_por" jsonb default '{}'::jsonb,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."notificaciones" enable row level security;
revoke all on public."notificaciones" from public,anon,authenticated;
grant select on public."notificaciones" to authenticated;

insert into business_internal.models values('notificaciones','{"path":"notificaciones","table":"notificaciones","key":"id","columns":{"id":{"column":"id","type":"text"},"fecha":{"column":"fecha","type":"date"},"hora":{"column":"hora","type":"text"},"texto":{"column":"texto","type":"text"},"modulo":{"column":"modulo","type":"text"},"sucursales":{"column":"sucursales","type":"jsonb"},"leidoPor":{"column":"leido_por","type":"jsonb"}},"omit":[],"read":[],"write":["module:inicio","pedidoCrear","pedidoGestionar","entregaEstado","cajaPos","cajaPedidos","intercambioSolicitar","intercambioGestionar"],"scope":null,"kind":"array"}'::jsonb,37);

create table public."hojas_reparto"(
 "id" text not null,
 "numero" bigint default 0,
 "fecha" date,
 "sucursal" text,
 "vehiculo_id" text,
 "chofer_id" text,
 "estado" text,
 "entregas" jsonb default '{}'::jsonb,
 "observaciones" text,
 "usuario" text,
 "historial" jsonb default '{}'::jsonb,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."hojas_reparto" enable row level security;
revoke all on public."hojas_reparto" from public,anon,authenticated;
grant select on public."hojas_reparto" to authenticated;

create index "hojas_reparto_sucursal_idx" on public."hojas_reparto"("sucursal");

create index "hojas_reparto_vehiculo_id_idx" on public."hojas_reparto"("vehiculo_id");

create index "hojas_reparto_chofer_id_idx" on public."hojas_reparto"("chofer_id");

insert into business_internal.models values('hojas_reparto','{"path":"hojasReparto","table":"hojas_reparto","key":"id","columns":{"id":{"column":"id","type":"text"},"numero":{"column":"numero","type":"bigint"},"fecha":{"column":"fecha","type":"date"},"sucursal":{"column":"sucursal","type":"text"},"vehiculoId":{"column":"vehiculo_id","type":"text"},"choferId":{"column":"chofer_id","type":"text"},"estado":{"column":"estado","type":"text"},"entregas":{"column":"entregas","type":"jsonb"},"observaciones":{"column":"observaciones","type":"text"},"usuario":{"column":"usuario","type":"text"},"historial":{"column":"historial","type":"jsonb"}},"omit":[],"read":["entregas"],"write":["hojaReparto","entregaEstado"],"scope":"sucursal","kind":"array"}'::jsonb,38);

create table public."empleados"(
 "id" text not null,
 "nombre" text,
 "puesto" text,
 "telefono" text,
 "sucursal" text,
 "activo" boolean default false,
 "licencia" jsonb default '{}'::jsonb,
 "cnrt" jsonb default '{}'::jsonb,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."empleados" enable row level security;
revoke all on public."empleados" from public,anon,authenticated;
grant select on public."empleados" to authenticated;

create index "empleados_sucursal_idx" on public."empleados"("sucursal");

insert into business_internal.models values('empleados','{"path":"empleados","table":"empleados","key":"id","columns":{"id":{"column":"id","type":"text"},"nombre":{"column":"nombre","type":"text"},"puesto":{"column":"puesto","type":"text"},"telefono":{"column":"telefono","type":"text"},"sucursal":{"column":"sucursal","type":"text"},"activo":{"column":"activo","type":"boolean"},"licencia":{"column":"licencia","type":"jsonb"},"cnrt":{"column":"cnrt","type":"jsonb"}},"omit":[],"read":["personal","transporte","entregas"],"write":["sueldosGestionar","asistenciaRegistrar","transporteGestionar"],"scope":"sucursal","kind":"array"}'::jsonb,39);

create table public."asistencias"(
 "id" text not null,
 "empleado_id" text,
 "fecha" date,
 "turno" text,
 "ingreso" text,
 "salida" text,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."asistencias" enable row level security;
revoke all on public."asistencias" from public,anon,authenticated;
grant select on public."asistencias" to authenticated;

create index "asistencias_empleado_id_idx" on public."asistencias"("empleado_id");

insert into business_internal.models values('asistencias','{"path":"asistencia","table":"asistencias","key":"id","columns":{"id":{"column":"id","type":"text"},"empleadoId":{"column":"empleado_id","type":"text"},"fecha":{"column":"fecha","type":"date"},"turno":{"column":"turno","type":"text"},"ingreso":{"column":"ingreso","type":"text"},"salida":{"column":"salida","type":"text"}},"omit":[],"read":["personal"],"write":["asistenciaRegistrar","sueldosGestionar"],"scope":null,"kind":"array"}'::jsonb,40);

create table public."adelantos_sueldo"(
 "id" text not null,
 "empleado_id" text,
 "fecha" date,
 "monto" numeric default 0,
 "observacion" text,
 "usuario" text,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."adelantos_sueldo" enable row level security;
revoke all on public."adelantos_sueldo" from public,anon,authenticated;
grant select on public."adelantos_sueldo" to authenticated;

create index "adelantos_sueldo_empleado_id_idx" on public."adelantos_sueldo"("empleado_id");

insert into business_internal.models values('adelantos_sueldo','{"path":"adelantos","table":"adelantos_sueldo","key":"id","columns":{"id":{"column":"id","type":"text"},"empleadoId":{"column":"empleado_id","type":"text"},"fecha":{"column":"fecha","type":"date"},"monto":{"column":"monto","type":"numeric"},"observacion":{"column":"observacion","type":"text"},"usuario":{"column":"usuario","type":"text"}},"omit":[],"read":["personal"],"write":["asistenciaRegistrar","sueldosGestionar"],"scope":null,"kind":"array"}'::jsonb,41);

create table public."liquidaciones_sueldo"(
 "id" text not null,
 "empleado_id" text,
 "fecha" date,
 "desde" date,
 "hasta" date,
 "bruto" numeric default 0,
 "neto" numeric default 0,
 "adelantos" numeric default 0,
 "usuario" text,
 "detalle" jsonb default '{}'::jsonb,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."liquidaciones_sueldo" enable row level security;
revoke all on public."liquidaciones_sueldo" from public,anon,authenticated;
grant select on public."liquidaciones_sueldo" to authenticated;

create index "liquidaciones_sueldo_empleado_id_idx" on public."liquidaciones_sueldo"("empleado_id");

insert into business_internal.models values('liquidaciones_sueldo','{"path":"pagosSueldo","table":"liquidaciones_sueldo","key":"id","columns":{"id":{"column":"id","type":"text"},"empleadoId":{"column":"empleado_id","type":"text"},"fecha":{"column":"fecha","type":"date"},"desde":{"column":"desde","type":"date"},"hasta":{"column":"hasta","type":"date"},"bruto":{"column":"bruto","type":"numeric"},"neto":{"column":"neto","type":"numeric"},"adelantos":{"column":"adelantos","type":"numeric"},"usuario":{"column":"usuario","type":"text"},"detalle":{"column":"detalle","type":"jsonb"}},"omit":[],"read":["personal"],"write":["sueldosGestionar"],"scope":null,"kind":"array"}'::jsonb,42);

create table public."cheques"(
 "id" text not null,
 "historial" jsonb default '{}'::jsonb,
 "tipo" text,
 "numero" text,
 "banco" text,
 "librador" text,
 "cuit" text,
 "fecha_emision" date,
 "fecha_cobro" date,
 "monto" numeric default 0,
 "estado" text,
 "origen" text,
 "cliente_id" text,
 "sucursal" text,
 "fecha_ingreso" date,
 "endosado_a" text,
 "proveedor_id" text,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."cheques" enable row level security;
revoke all on public."cheques" from public,anon,authenticated;
grant select on public."cheques" to authenticated;

create index "cheques_cliente_id_idx" on public."cheques"("cliente_id");

create index "cheques_sucursal_idx" on public."cheques"("sucursal");

create index "cheques_proveedor_id_idx" on public."cheques"("proveedor_id");

insert into business_internal.models values('cheques','{"path":"cheques","table":"cheques","key":"id","columns":{"id":{"column":"id","type":"text"},"historial":{"column":"historial","type":"jsonb"},"tipo":{"column":"tipo","type":"text"},"numero":{"column":"numero","type":"text"},"banco":{"column":"banco","type":"text"},"librador":{"column":"librador","type":"text"},"cuit":{"column":"cuit","type":"text"},"fechaEmision":{"column":"fecha_emision","type":"date"},"fechaCobro":{"column":"fecha_cobro","type":"date"},"monto":{"column":"monto","type":"numeric"},"estado":{"column":"estado","type":"text"},"origen":{"column":"origen","type":"text"},"clienteId":{"column":"cliente_id","type":"text"},"sucursal":{"column":"sucursal","type":"text"},"fechaIngreso":{"column":"fecha_ingreso","type":"date"},"endosadoA":{"column":"endosado_a","type":"text"},"proveedorId":{"column":"proveedor_id","type":"text"}},"omit":[],"read":["cheques","caja","proveedores","reportes"],"write":["chequesGestionar","cajaPos","cajaPedidos","pedidoCobrar","proveedoresPagos"],"scope":"sucursal","kind":"array"}'::jsonb,43);

create table public."movimientos_proveedor"(
 "id" text not null,
 "proveedor_id" text,
 "tipo" text,
 "fecha" date,
 "comprobante" text,
 "neto" numeric default 0,
 "iva" numeric default 0,
 "total" numeric default 0,
 "vencimiento" date,
 "oc_id" text,
 "detalle" text,
 "usuario" text,
 "medio" text,
 "cheque_id" text,
 "provisoria" boolean default false,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."movimientos_proveedor" enable row level security;
revoke all on public."movimientos_proveedor" from public,anon,authenticated;
grant select on public."movimientos_proveedor" to authenticated;

create index "movimientos_proveedor_proveedor_id_idx" on public."movimientos_proveedor"("proveedor_id");

insert into business_internal.models values('movimientos_proveedor','{"path":"provMovimientos","table":"movimientos_proveedor","key":"id","columns":{"id":{"column":"id","type":"text"},"proveedorId":{"column":"proveedor_id","type":"text"},"tipo":{"column":"tipo","type":"text"},"fecha":{"column":"fecha","type":"date"},"comprobante":{"column":"comprobante","type":"text"},"neto":{"column":"neto","type":"numeric"},"iva":{"column":"iva","type":"numeric"},"total":{"column":"total","type":"numeric"},"vencimiento":{"column":"vencimiento","type":"date"},"ocId":{"column":"oc_id","type":"text"},"detalle":{"column":"detalle","type":"text"},"usuario":{"column":"usuario","type":"text"},"medio":{"column":"medio","type":"text"},"chequeId":{"column":"cheque_id","type":"text"},"provisoria":{"column":"provisoria","type":"boolean"}},"omit":[],"read":["proveedores","compras","reportes"],"write":["proveedoresPagos","compras","cajaPos","pedidoCobrar"],"scope":null,"kind":"array"}'::jsonb,44);

create table public."vehiculos"(
 "id" text not null,
 "nombre" text,
 "tipo" text,
 "dominio" text,
 "marca" text,
 "modelo" text,
 "anio" numeric default 0,
 "motor_nro" text,
 "chasis_nro" text,
 "capacidad_kg" numeric default 0,
 "uso" text,
 "chofer_id" text,
 "activo" boolean default false,
 "seguro" jsonb default '{}'::jsonb,
 "documentos" jsonb default '{}'::jsonb,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."vehiculos" enable row level security;
revoke all on public."vehiculos" from public,anon,authenticated;
grant select on public."vehiculos" to authenticated;

create index "vehiculos_chofer_id_idx" on public."vehiculos"("chofer_id");

insert into business_internal.models values('vehiculos','{"path":"flota","table":"vehiculos","key":"id","columns":{"id":{"column":"id","type":"text"},"nombre":{"column":"nombre","type":"text"},"tipo":{"column":"tipo","type":"text"},"dominio":{"column":"dominio","type":"text"},"marca":{"column":"marca","type":"text"},"modelo":{"column":"modelo","type":"text"},"anio":{"column":"anio","type":"numeric"},"motorNro":{"column":"motor_nro","type":"text"},"chasisNro":{"column":"chasis_nro","type":"text"},"capacidadKg":{"column":"capacidad_kg","type":"numeric"},"uso":{"column":"uso","type":"text"},"choferId":{"column":"chofer_id","type":"text"},"activo":{"column":"activo","type":"boolean"},"seguro":{"column":"seguro","type":"jsonb"},"documentos":{"column":"documentos","type":"jsonb"}},"omit":[],"read":["transporte","entregas"],"write":["transporteGestionar","hojaReparto"],"scope":null,"kind":"array"}'::jsonb,45);

create table public."fletes"(
 "id" text not null,
 "numero" bigint default 0,
 "fecha" date,
 "detalle" text,
 "empresa" text,
 "cuit_empresa" text,
 "chofer_id" text,
 "vehiculo_id" text,
 "tramos" jsonb default '{}'::jsonb,
 "neto_tn" numeric default 0,
 "tarifa" numeric default 0,
 "tara_tn" numeric default 0,
 "egresos" jsonb default '{}'::jsonb,
 "litros" numeric default 0,
 "factura" jsonb default '{}'::jsonb,
 "pagado_chofer" text,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."fletes" enable row level security;
revoke all on public."fletes" from public,anon,authenticated;
grant select on public."fletes" to authenticated;

create index "fletes_chofer_id_idx" on public."fletes"("chofer_id");

create index "fletes_vehiculo_id_idx" on public."fletes"("vehiculo_id");

insert into business_internal.models values('fletes','{"path":"transporte.fletes","table":"fletes","key":"id","columns":{"id":{"column":"id","type":"text"},"numero":{"column":"numero","type":"bigint"},"fecha":{"column":"fecha","type":"date"},"detalle":{"column":"detalle","type":"text"},"empresa":{"column":"empresa","type":"text"},"cuitEmpresa":{"column":"cuit_empresa","type":"text"},"choferId":{"column":"chofer_id","type":"text"},"vehiculoId":{"column":"vehiculo_id","type":"text"},"tramos":{"column":"tramos","type":"jsonb"},"netoTn":{"column":"neto_tn","type":"numeric"},"tarifa":{"column":"tarifa","type":"numeric"},"taraTn":{"column":"tara_tn","type":"numeric"},"egresos":{"column":"egresos","type":"jsonb"},"litros":{"column":"litros","type":"numeric"},"factura":{"column":"factura","type":"jsonb"},"pagadoChofer":{"column":"pagado_chofer","type":"text"}},"omit":[],"read":["transporte"],"write":["transporteGestionar"],"scope":null,"kind":"array"}'::jsonb,46);

create table public."trabajos_transporte"(
 "id" text not null,
 "fecha" date,
 "empresa" text,
 "detalle" text,
 "chofer_id" text,
 "vehiculo_id" text,
 "ingreso" text,
 "salida" text,
 "modo" text,
 "tarifa" numeric default 0,
 "cobrado" boolean default false,
 "pagado_chofer" text,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."trabajos_transporte" enable row level security;
revoke all on public."trabajos_transporte" from public,anon,authenticated;
grant select on public."trabajos_transporte" to authenticated;

create index "trabajos_transporte_chofer_id_idx" on public."trabajos_transporte"("chofer_id");

create index "trabajos_transporte_vehiculo_id_idx" on public."trabajos_transporte"("vehiculo_id");

insert into business_internal.models values('trabajos_transporte','{"path":"transporte.interno","table":"trabajos_transporte","key":"id","columns":{"id":{"column":"id","type":"text"},"fecha":{"column":"fecha","type":"date"},"empresa":{"column":"empresa","type":"text"},"detalle":{"column":"detalle","type":"text"},"choferId":{"column":"chofer_id","type":"text"},"vehiculoId":{"column":"vehiculo_id","type":"text"},"ingreso":{"column":"ingreso","type":"text"},"salida":{"column":"salida","type":"text"},"modo":{"column":"modo","type":"text"},"tarifa":{"column":"tarifa","type":"numeric"},"cobrado":{"column":"cobrado","type":"boolean"},"pagadoChofer":{"column":"pagado_chofer","type":"text"}},"omit":[],"read":["transporte"],"write":["transporteGestionar"],"scope":null,"kind":"array"}'::jsonb,47);

create table public."viajes_proveedor"(
 "id" text not null,
 "fecha" date,
 "chofer_id" text,
 "vehiculo_id" text,
 "proveedor_id" text,
 "motivo" text,
 "origen" text,
 "destino" text,
 "inicio" text,
 "llegada" text,
 "km" numeric default 0,
 "tara_kg" numeric default 0,
 "bruto_kg" numeric default 0,
 "pago_chofer" numeric default 0,
 "egresos" jsonb default '{}'::jsonb,
 "observaciones" text,
 "litros" numeric default 0,
 "pagado_chofer" text,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."viajes_proveedor" enable row level security;
revoke all on public."viajes_proveedor" from public,anon,authenticated;
grant select on public."viajes_proveedor" to authenticated;

create index "viajes_proveedor_chofer_id_idx" on public."viajes_proveedor"("chofer_id");

create index "viajes_proveedor_vehiculo_id_idx" on public."viajes_proveedor"("vehiculo_id");

create index "viajes_proveedor_proveedor_id_idx" on public."viajes_proveedor"("proveedor_id");

insert into business_internal.models values('viajes_proveedor','{"path":"transporte.viajesCorralon","table":"viajes_proveedor","key":"id","columns":{"id":{"column":"id","type":"text"},"fecha":{"column":"fecha","type":"date"},"choferId":{"column":"chofer_id","type":"text"},"vehiculoId":{"column":"vehiculo_id","type":"text"},"proveedorId":{"column":"proveedor_id","type":"text"},"motivo":{"column":"motivo","type":"text"},"origen":{"column":"origen","type":"text"},"destino":{"column":"destino","type":"text"},"inicio":{"column":"inicio","type":"text"},"llegada":{"column":"llegada","type":"text"},"km":{"column":"km","type":"numeric"},"taraKg":{"column":"tara_kg","type":"numeric"},"brutoKg":{"column":"bruto_kg","type":"numeric"},"pagoChofer":{"column":"pago_chofer","type":"numeric"},"egresos":{"column":"egresos","type":"jsonb"},"observaciones":{"column":"observaciones","type":"text"},"litros":{"column":"litros","type":"numeric"},"pagadoChofer":{"column":"pagado_chofer","type":"text"}},"omit":[],"read":["transporte"],"write":["transporteGestionar"],"scope":null,"kind":"array"}'::jsonb,48);

create table public."adelantos_chofer"(
 "id" text not null,
 "empleado_id" text,
 "fecha" date,
 "monto" numeric default 0,
 "observacion" text,
 "descontado" text,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."adelantos_chofer" enable row level security;
revoke all on public."adelantos_chofer" from public,anon,authenticated;
grant select on public."adelantos_chofer" to authenticated;

create index "adelantos_chofer_empleado_id_idx" on public."adelantos_chofer"("empleado_id");

insert into business_internal.models values('adelantos_chofer','{"path":"transporte.adelantos","table":"adelantos_chofer","key":"id","columns":{"id":{"column":"id","type":"text"},"empleadoId":{"column":"empleado_id","type":"text"},"fecha":{"column":"fecha","type":"date"},"monto":{"column":"monto","type":"numeric"},"observacion":{"column":"observacion","type":"text"},"descontado":{"column":"descontado","type":"text"}},"omit":[],"read":["transporte"],"write":["transporteGestionar"],"scope":null,"kind":"array"}'::jsonb,49);

create table public."pagos_chofer"(
 "id" text not null,
 "empleado_id" text,
 "fecha" date,
 "modalidad" text,
 "bruto" numeric default 0,
 "adelantos" numeric default 0,
 "neto" numeric default 0,
 "detalle" jsonb default '{}'::jsonb,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."pagos_chofer" enable row level security;
revoke all on public."pagos_chofer" from public,anon,authenticated;
grant select on public."pagos_chofer" to authenticated;

create index "pagos_chofer_empleado_id_idx" on public."pagos_chofer"("empleado_id");

insert into business_internal.models values('pagos_chofer','{"path":"transporte.pagosChofer","table":"pagos_chofer","key":"id","columns":{"id":{"column":"id","type":"text"},"empleadoId":{"column":"empleado_id","type":"text"},"fecha":{"column":"fecha","type":"date"},"modalidad":{"column":"modalidad","type":"text"},"bruto":{"column":"bruto","type":"numeric"},"adelantos":{"column":"adelantos","type":"numeric"},"neto":{"column":"neto","type":"numeric"},"detalle":{"column":"detalle","type":"jsonb"}},"omit":[],"read":["transporte"],"write":["transporteGestionar"],"scope":null,"kind":"array"}'::jsonb,50);

create table public."movimientos_transporte"(
 "id" text not null,
 "fecha" date,
 "tipo" text,
 "concepto" text,
 "monto" numeric default 0,
 "usuario" text,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."movimientos_transporte" enable row level security;
revoke all on public."movimientos_transporte" from public,anon,authenticated;
grant select on public."movimientos_transporte" to authenticated;

insert into business_internal.models values('movimientos_transporte','{"path":"transporte.movimientos","table":"movimientos_transporte","key":"id","columns":{"id":{"column":"id","type":"text"},"fecha":{"column":"fecha","type":"date"},"tipo":{"column":"tipo","type":"text"},"concepto":{"column":"concepto","type":"text"},"monto":{"column":"monto","type":"numeric"},"usuario":{"column":"usuario","type":"text"}},"omit":[],"read":["transporte"],"write":["transporteGestionar"],"scope":null,"kind":"array"}'::jsonb,51);

create table public."historial_precios"(
 "id" text not null,
 "fecha" date,
 "categoria" text,
 "proveedor_id" text,
 "pct" numeric default 0,
 "usuario" text,
 "productos" numeric default 0,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."historial_precios" enable row level security;
revoke all on public."historial_precios" from public,anon,authenticated;
grant select on public."historial_precios" to authenticated;

create index "historial_precios_proveedor_id_idx" on public."historial_precios"("proveedor_id");

insert into business_internal.models values('historial_precios','{"path":"historialPrecios","table":"historial_precios","key":"id","columns":{"id":{"column":"id","type":"text"},"fecha":{"column":"fecha","type":"date"},"categoria":{"column":"categoria","type":"text"},"proveedorId":{"column":"proveedor_id","type":"text"},"pct":{"column":"pct","type":"numeric"},"usuario":{"column":"usuario","type":"text"},"productos":{"column":"productos","type":"numeric"}},"omit":[],"read":["inventario","configuracion"],"write":["articulosGestionar","editarListas"],"scope":null,"kind":"array"}'::jsonb,52);

create table public."cuenta_corriente_movimientos"(
 "fecha" date,
 "tipo" text,
 "monto" numeric default 0,
 "comprobante" text,
 "observacion" text,
 "usuario" text,
 "concepto" text,
 "id" text not null,
 "cliente_id" text,
 "orden" integer default 0,
 metadata jsonb not null default '{}'::jsonb,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."cuenta_corriente_movimientos" enable row level security;
revoke all on public."cuenta_corriente_movimientos" from public,anon,authenticated;
grant select on public."cuenta_corriente_movimientos" to authenticated;

create index "cuenta_corriente_movimientos_cliente_id_idx" on public."cuenta_corriente_movimientos"("cliente_id");

insert into business_internal.models values('cuenta_corriente_movimientos','{"path":"cuentasCorrientes","table":"cuenta_corriente_movimientos","key":"__key","columns":{"fecha":{"column":"fecha","type":"date"},"tipo":{"column":"tipo","type":"text"},"monto":{"column":"monto","type":"numeric"},"comprobante":{"column":"comprobante","type":"text"},"observacion":{"column":"observacion","type":"text"},"usuario":{"column":"usuario","type":"text"},"concepto":{"column":"concepto","type":"text"},"__key":{"column":"id","type":"text"},"clienteId":{"column":"cliente_id","type":"text"},"__position":{"column":"orden","type":"integer"}},"omit":[],"read":["cuentascorrientes","caja","clientes","reportes"],"write":["ctaCtePago","ctaCteCompensar","devolucion","cajaPos","cajaPedidos","pedidoCobrar"],"scope":null,"kind":"accounts"}'::jsonb,53);

create table public."cajas"(
 "abierta" boolean default false,
 "usuario" text,
 "fecha_apertura" date,
 "hora_apertura" text,
 "monto_inicial" numeric default 0,
 "turno" text,
 "id" text not null,
 "canal" text,
 "sucursal" text,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."cajas" enable row level security;
revoke all on public."cajas" from public,anon,authenticated;
grant select on public."cajas" to authenticated;

create index "cajas_sucursal_idx" on public."cajas"("sucursal");

insert into business_internal.models values('cajas','{"path":"cajas","table":"cajas","key":"__key","columns":{"abierta":{"column":"abierta","type":"boolean"},"usuario":{"column":"usuario","type":"text"},"fechaApertura":{"column":"fecha_apertura","type":"date"},"horaApertura":{"column":"hora_apertura","type":"text"},"montoInicial":{"column":"monto_inicial","type":"numeric"},"turno":{"column":"turno","type":"text"},"__key":{"column":"id","type":"text"},"canal":{"column":"canal","type":"text"},"sucursal":{"column":"sucursal","type":"text"}},"omit":["movimientos","movimientos"],"read":["caja","cajadiaria"],"write":["cajaPos","cajaPedidos"],"scope":"sucursal","kind":"cash"}'::jsonb,54);

create table public."caja_movimientos"(
 "tipo" text,
 "descripcion" text,
 "monto" numeric default 0,
 "hora" text,
 "medio_pago" text,
 "id" text not null,
 "caja_id" text,
 "orden" integer default 0,
 "usuario" text,
 metadata jsonb not null default '{}'::jsonb,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id"),
 foreign key ("caja_id") references public."cajas"("id") on delete cascade deferrable initially deferred,
 unique("caja_id",orden)
);
alter table public."caja_movimientos" enable row level security;
revoke all on public."caja_movimientos" from public,anon,authenticated;
grant select on public."caja_movimientos" to authenticated;

create index "caja_movimientos_caja_id_idx" on public."caja_movimientos"("caja_id");

insert into business_internal.models values('caja_movimientos','{"path":"cajas.movimientos","table":"caja_movimientos","key":"__key","columns":{"tipo":{"column":"tipo","type":"text"},"descripcion":{"column":"descripcion","type":"text"},"monto":{"column":"monto","type":"numeric"},"hora":{"column":"hora","type":"text"},"medioPago":{"column":"medio_pago","type":"text"},"__key":{"column":"id","type":"text"},"__parent":{"column":"caja_id","type":"text"},"__position":{"column":"orden","type":"integer"},"usuario":{"column":"usuario","type":"text"}},"omit":[],"read":["caja","cajadiaria"],"write":["cajaPos","cajaPedidos"],"scope":null,"kind":"child","parent":"cajas","parentPath":"cajas","childProp":"movimientos"}'::jsonb,55);

create table public."cierres_caja"(
 "fecha" date,
 "usuario" text,
 "monto_inicial" numeric default 0,
 "esperado" numeric default 0,
 "contado" numeric default 0,
 "diferencia" numeric default 0,
 "id" text not null,
 "turno" text,
 "fondo_siguiente" numeric default 0,
 "otros_medios" jsonb default '{}'::jsonb,
 "estado" text,
 "controlado_por" text,
 "fecha_control" date,
 "recontado" numeric default 0,
 "canal" text,
 "sucursal" text,
 metadata jsonb not null default '{}'::jsonb,
 orden integer not null default 0,
 row_revision bigint not null default 1,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id),
 updated_by uuid default auth.uid() references auth.users(id),
 primary key ("id")
);
alter table public."cierres_caja" enable row level security;
revoke all on public."cierres_caja" from public,anon,authenticated;
grant select on public."cierres_caja" to authenticated;

create index "cierres_caja_sucursal_idx" on public."cierres_caja"("sucursal");

insert into business_internal.models values('cierres_caja','{"path":"cierresCaja","table":"cierres_caja","key":"id","columns":{"fecha":{"column":"fecha","type":"date"},"usuario":{"column":"usuario","type":"text"},"montoInicial":{"column":"monto_inicial","type":"numeric"},"esperado":{"column":"esperado","type":"numeric"},"contado":{"column":"contado","type":"numeric"},"diferencia":{"column":"diferencia","type":"numeric"},"id":{"column":"id","type":"text"},"turno":{"column":"turno","type":"text"},"fondoSiguiente":{"column":"fondo_siguiente","type":"numeric"},"otrosMedios":{"column":"otros_medios","type":"jsonb"},"estado":{"column":"estado","type":"text"},"controladoPor":{"column":"controlado_por","type":"text"},"fechaControl":{"column":"fecha_control","type":"date"},"recontado":{"column":"recontado","type":"numeric"},"canal":{"column":"canal","type":"text"},"sucursal":{"column":"sucursal","type":"text"}},"omit":[],"read":["cajadiaria","caja"],"write":["cajaPos","cajaPedidos","cierreFinalCaja"],"scope":"sucursal","kind":"closings"}'::jsonb,56);

alter table public."clientes" add foreign key ("zona_id") references public."zonas_entrega"("id") deferrable initially deferred;

alter table public."obras" add foreign key ("cliente_id") references public."clientes"("id") deferrable initially deferred;

alter table public."obras" add foreign key ("zona_id") references public."zonas_entrega"("id") deferrable initially deferred;

alter table public."stock_sucursal" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

alter table public."producto_proveedores" add foreign key ("proveedor_id") references public."proveedores"("id") deferrable initially deferred;

alter table public."ventas" add foreign key ("cliente_id") references public."clientes"("id") deferrable initially deferred;

alter table public."ventas" add foreign key ("obra_id") references public."obras"("id") deferrable initially deferred;

alter table public."ventas" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

alter table public."pedidos_venta" add foreign key ("cliente_id") references public."clientes"("id") deferrable initially deferred;

alter table public."pedidos_venta" add foreign key ("obra_id") references public."obras"("id") deferrable initially deferred;

alter table public."pedidos_venta" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

alter table public."pedidos_venta" add foreign key ("sucursal_entrega") references public."sucursales"("id") deferrable initially deferred;

alter table public."movimientos_caja" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

alter table public."movimientos_manuales" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

alter table public."movimientos_stock" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

alter table public."entregas" add foreign key ("cliente_id") references public."clientes"("id") deferrable initially deferred;

alter table public."entregas" add foreign key ("zona_id") references public."zonas_entrega"("id") deferrable initially deferred;

alter table public."entregas" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

alter table public."acopios" add foreign key ("cliente_id") references public."clientes"("id") deferrable initially deferred;

alter table public."acopios" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

alter table public."presupuestos" add foreign key ("cliente_id") references public."clientes"("id") deferrable initially deferred;

alter table public."presupuestos" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

alter table public."ordenes_compra" add foreign key ("proveedor_id") references public."proveedores"("id") deferrable initially deferred;

alter table public."ordenes_compra" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

alter table public."notas_credito" add foreign key ("cliente_id") references public."clientes"("id") deferrable initially deferred;

alter table public."notas_credito" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

alter table public."hojas_reparto" add foreign key ("chofer_id") references public."empleados"("id") deferrable initially deferred;

alter table public."hojas_reparto" add foreign key ("vehiculo_id") references public."vehiculos"("id") deferrable initially deferred;

alter table public."hojas_reparto" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

alter table public."empleados" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

alter table public."asistencias" add foreign key ("empleado_id") references public."empleados"("id") deferrable initially deferred;

alter table public."adelantos_sueldo" add foreign key ("empleado_id") references public."empleados"("id") deferrable initially deferred;

alter table public."liquidaciones_sueldo" add foreign key ("empleado_id") references public."empleados"("id") deferrable initially deferred;

alter table public."cheques" add foreign key ("cliente_id") references public."clientes"("id") deferrable initially deferred;

alter table public."cheques" add foreign key ("proveedor_id") references public."proveedores"("id") deferrable initially deferred;

alter table public."cheques" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

alter table public."movimientos_proveedor" add foreign key ("proveedor_id") references public."proveedores"("id") deferrable initially deferred;

alter table public."vehiculos" add foreign key ("chofer_id") references public."empleados"("id") deferrable initially deferred;

alter table public."fletes" add foreign key ("chofer_id") references public."empleados"("id") deferrable initially deferred;

alter table public."fletes" add foreign key ("vehiculo_id") references public."vehiculos"("id") deferrable initially deferred;

alter table public."trabajos_transporte" add foreign key ("chofer_id") references public."empleados"("id") deferrable initially deferred;

alter table public."trabajos_transporte" add foreign key ("vehiculo_id") references public."vehiculos"("id") deferrable initially deferred;

alter table public."viajes_proveedor" add foreign key ("proveedor_id") references public."proveedores"("id") deferrable initially deferred;

alter table public."viajes_proveedor" add foreign key ("chofer_id") references public."empleados"("id") deferrable initially deferred;

alter table public."viajes_proveedor" add foreign key ("vehiculo_id") references public."vehiculos"("id") deferrable initially deferred;

alter table public."adelantos_chofer" add foreign key ("empleado_id") references public."empleados"("id") deferrable initially deferred;

alter table public."pagos_chofer" add foreign key ("empleado_id") references public."empleados"("id") deferrable initially deferred;

alter table public."historial_precios" add foreign key ("proveedor_id") references public."proveedores"("id") deferrable initially deferred;

alter table public."cuenta_corriente_movimientos" add foreign key ("cliente_id") references public."clientes"("id") deferrable initially deferred;

alter table public."cajas" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

alter table public."cierres_caja" add foreign key ("sucursal") references public."sucursales"("id") deferrable initially deferred;

create table public.perfiles(
 id uuid primary key references auth.users(id) on delete cascade,
 nombre text not null check(length(trim(nombre))>0),
 email text not null unique check(email=lower(email)),
 rol_id text not null references public.roles(id),
 todas_sucursales boolean not null default false,
 activo boolean not null default true,
 comision_pos numeric not null default 0 check(comision_pos between 0 and 100),
 comision_pedidos numeric not null default 0 check(comision_pedidos between 0 and 100),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create table public.usuario_sucursales(usuario_id uuid references public.perfiles(id) on delete cascade,sucursal_id text references public.sucursales(id),primary key(usuario_id,sucursal_id));
alter table public.perfiles enable row level security;
alter table public.usuario_sucursales enable row level security;
revoke all on public.perfiles,public.usuario_sucursales from public,anon,authenticated;
grant select on public.perfiles,public.usuario_sucursales to authenticated;

insert into public.roles("id","nombre","sistema","descripcion","modulos","acciones") select "id","nombre","sistema","descripcion","modulos","acciones" from jsonb_populate_record(null::public.roles,'{"id":"dueno","nombre":"Dueño","sistema":true,"descripcion":"Acceso total. Termina de cerrar las cajas de cada turno (controla el efectivo contado contra lo esperado), ve todos los montos, reportes y ganancias.","modulos":["inicio","pos","pedidos","caja","cajadiaria","cuentascorrientes","cheques","inventario","intercambios","proveedores","compras","entregas","acopios","clientes","personal","transporte","sucursales","comprobantes","reportes","estadisticas","usuarios","configuracion"],"acciones":["ctaCtePago","ctaCteCompensar","ctaCteLimite","devolucion","entregaEstado","hojaReparto","acopioRetiro","inventarioMov","articulosGestionar","transferirStock","intercambioSolicitar","intercambioGestionar","compras","proveedoresPagos","chequesGestionar","verMontos","verPrecios","verCostos","editarListas","descuentoManual","pedidoCrear","pedidoCobrar","pedidoGestionar","cajaPos","cajaPedidos","cierreFinalCaja","verificarTransferencias","asistenciaRegistrar","sueldosGestionar","transporteGestionar","reporteGlobal","comprobantesTodos","alertasStock","gestionarSucursales","gestionarUsuarios","gestionarRoles","gestionarConfig"]}'::jsonb);

insert into public.roles("id","nombre","sistema","descripcion","modulos","acciones") select "id","nombre","sistema","descripcion","modulos","acciones" from jsonb_populate_record(null::public.roles,'{"id":"admin_general","nombre":"Administrador general","sistema":true,"descripcion":"Gestiona el sistema: permisos y accesos, márgenes, descuentos, horarios, fletes, recargos de tarjetas, valor del día laboral y el servicio de transporte. Todo lo que se autogestiona sin programador.","modulos":["inicio","pos","pedidos","caja","cajadiaria","cuentascorrientes","cheques","inventario","intercambios","proveedores","compras","entregas","acopios","clientes","personal","transporte","sucursales","comprobantes","reportes","estadisticas","usuarios","configuracion"],"acciones":["ctaCtePago","ctaCteCompensar","ctaCteLimite","devolucion","entregaEstado","hojaReparto","acopioRetiro","inventarioMov","articulosGestionar","transferirStock","intercambioSolicitar","intercambioGestionar","compras","proveedoresPagos","chequesGestionar","verMontos","verPrecios","verCostos","editarListas","descuentoManual","pedidoCrear","pedidoCobrar","pedidoGestionar","cajaPos","cajaPedidos","verificarTransferencias","asistenciaRegistrar","sueldosGestionar","transporteGestionar","reporteGlobal","comprobantesTodos","alertasStock","gestionarSucursales","gestionarUsuarios","gestionarRoles","gestionarConfig"]}'::jsonb);

insert into public.roles("id","nombre","sistema","descripcion","modulos","acciones") select "id","nombre","sistema","descripcion","modulos","acciones" from jsonb_populate_record(null::public.roles,'{"id":"administrativo","nombre":"Administración","sistema":false,"descripcion":"Opera la CAJA: cobra las ventas de mostrador y de pedidos, abre y cierra el turno ingresando solo el efectivo contado (cierre ciego). Clientes, cuentas corrientes y sus márgenes, artículos, proveedores (pedidos y pagos), cheques, acopios y asistencia. No ve reportes, balances ni el control de cierres de caja.","modulos":["inicio","caja","cajadiaria","cuentascorrientes","cheques","inventario","intercambios","proveedores","compras","entregas","acopios","clientes","personal","comprobantes"],"acciones":["cajaPos","cajaPedidos","pedidoCobrar","pedidoGestionar","verPrecios","ctaCtePago","ctaCteCompensar","ctaCteLimite","devolucion","acopioRetiro","inventarioMov","articulosGestionar","compras","proveedoresPagos","chequesGestionar","intercambioSolicitar","verificarTransferencias","asistenciaRegistrar","comprobantesTodos","alertasStock"]}'::jsonb);

insert into public.roles("id","nombre","sistema","descripcion","modulos","acciones") select "id","nombre","sistema","descripcion","modulos","acciones" from jsonb_populate_record(null::public.roles,'{"id":"vendedor_pos","nombre":"Punto de venta","sistema":false,"descripcion":"Carga la venta de mostrador (productos, cantidades, cliente y entrega) y las ventas por pedidos en su capa aparte; el ticket pasa a la Caja de Administración, que cobra. No ve precios, importes, reportes, comprobantes ni nada referido a montos $.","modulos":["inicio","pos","pedidos","inventario","intercambios","acopios","clientes"],"acciones":["pedidoCrear","pedidoGestionar","acopioRetiro","intercambioSolicitar","alertasStock"]}'::jsonb);

insert into public.roles("id","nombre","sistema","descripcion","modulos","acciones") select "id","nombre","sistema","descripcion","modulos","acciones" from jsonb_populate_record(null::public.roles,'{"id":"preventista","nombre":"Preventista","sistema":false,"descripcion":"Consulta stock, factura y ve únicamente sus propias ventas y comisiones.","modulos":["inicio","pos","inventario","clientes","reportes"],"acciones":["verPrecios"]}'::jsonb);

insert into public.roles("id","nombre","sistema","descripcion","modulos","acciones") select "id","nombre","sistema","descripcion","modulos","acciones" from jsonb_populate_record(null::public.roles,'{"id":"despacho","nombre":"Despacho","sistema":false,"descripcion":"Recibe todo lo que sale del corralón (entregas inmediatas, reparto, pedidos y retiros de acopio) y arma las hojas de reparto por zona según la capacidad del vehículo.","modulos":["inicio","entregas","acopios","clientes","inventario"],"acciones":["entregaEstado","hojaReparto","acopioRetiro"]}'::jsonb);

insert into public.configuracion_empresa("id","empresa","cuit","direccion_fiscal","telefono","email","whatsapp_pedidos","medios_pago","tarjetas","flete","sena_pct_default","horarios","transporte","puestos","descuentos_activos") select "id","empresa","cuit","direccion_fiscal","telefono","email","whatsapp_pedidos","medios_pago","tarjetas","flete","sena_pct_default","horarios","transporte","puestos","descuentos_activos" from jsonb_populate_record(null::public.configuracion_empresa,'{"id":"empresa","empresa":"Corralón Don Peuser","cuit":"","direccion_fiscal":"","telefono":"","email":"","whatsapp_pedidos":"","medios_pago":["Efectivo","Transferencia","Tarjeta","Cuenta corriente","Billetera virtual / QR","Cheque"],"tarjetas":[],"flete":{"pctDefault":0,"recargoRural":0,"precioKmRural":0},"sena_pct_default":0,"horarios":{"mananaDesde":"08:00","mananaHasta":"12:00","tardeDesde":"16:00","tardeHasta":"20:00","sabadoDesde":"08:00","sabadoHasta":"12:00","toleranciaMin":0},"transporte":{"pctChofer":0,"retencionAfipPct":0,"pagoViajeCorralon":0,"ivaPct":21},"puestos":[],"descuentos_activos":false}'::jsonb);

insert into public.unidades(nombre) values('Unidad'),('Bolsa'),('Kilogramo'),('Metro'),('Metro cuadrado'),('Metro cúbico');
insert into public.listas_precios(id,nombre,margen_pct,overrides) values('pos','Mostrador',0,'{}'),('pedidos','Ventas por pedidos',0,'{}');
insert into public.perfiles(id,nombre,email,rol_id,todas_sucursales) select u.id,coalesce(nullif(u.raw_user_meta_data->>'full_name',''),u.email),lower(u.email),case when m.role='owner' then 'dueno' else 'admin_general' end,true from auth.users u join public.business_members m on m.user_id=u.id where u.email_confirmed_at is not null;
