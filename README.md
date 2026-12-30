# Corralón Don Peuser: sistema de gestión

Sistema administrativo y catálogo web para un corralón de materiales con varias sucursales. Cubre el recorrido completo de una venta: presupuesto, cobro, stock, reparto, cuenta corriente y cierre de caja.

**Está en uso.** Este repositorio es una copia para portfolio, sin datos reales ni documentación interna del cliente.

| Inventario | Cuentas corrientes |
| --- | --- |
| ![Inventario](docs/capturas/inventario.png) | ![Cuentas corrientes](docs/capturas/cuentas-corrientes.png) |
| **Compras** | **Clientes** |
| ![Compras](docs/capturas/compras.png) | ![Clientes](docs/capturas/clientes.png) |

Las capturas usan datos ficticios.

## Qué resuelve

El sistema tiene 22 módulos:

- **Ventas:** punto de venta, pedidos, presupuestos, ofertas y combos.
- **Caja:** cobros, cierres, transferencias, cheques y cuentas corrientes.
- **Stock:** inventario por sucursal, compras, proveedores, acopios e intercambios entre sucursales.
- **Entregas:** despacho en galpón y mostrador, hojas de reparto, fletes, choferes y vehículos.
- **Personal:** asistencia, horas extra, adelantos y sueldos.
- **Control:** roles y permisos, auditoría, reportes y exportación a CSV.

El **catálogo público** muestra los artículos publicados y tiene buscador, lista de materiales, calculadoras y formulario de consultas.

## Decisiones técnicas

- **Permisos en la base:** cada rol y sucursal accede solo a lo que le corresponde, con Row Level Security y funciones de Postgres. La interfaz no es la barrera de seguridad.
- **Guardado transaccional:** cada operación se guarda completa o no se guarda. Un identificador de solicitud evita duplicados si se reintenta.
- **Trabajo simultáneo:** cada registro tiene una versión. Si dos personas editan lo mismo, el sistema avisa del conflicto en vez de pisar los datos.
- **Precios calculados en el servidor** cuando quien vende no tiene permiso para ver importes.
- **Datos públicos separados:** costos, márgenes, proveedores y stock interno nunca llegan al catálogo.

## Tecnologías

Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · Supabase (Postgres, Auth y Edge Functions) · Playwright · Vercel

## Estructura

| Carpeta | Qué contiene |
| --- | --- |
| `apps/sistema` | Sistema administrativo |
| `apps/catalogo` | Catálogo público |
| `packages/shared` | Reglas de negocio, datos y tipos compartidos |
| `supabase` | Más de 100 migraciones, Edge Function y tests SQL |
| `tests`, `e2e` | Tests de lógica e interfaz, y pruebas de navegador |

## Probarlo sin configurar nada

Requiere Node.js 22.13 o posterior.

```bash
npm install
npm run dev:aislado
```

Abre el sistema en http://localhost:3100 contra un backend simulado en memoria.

- **Usuario:** `dueno@aislado.invalid`
- **Contraseña:** `qa-local-only`

## Tests

```bash
npm test                    # lógica e interfaz
npm run typecheck
npm run test:e2e            # navegador, con el backend simulado
npm run test:security:sql   # permisos y reglas en un Postgres temporal
```

Los tests SQL necesitan PostgreSQL instalado. Si no está en el `PATH`, indicar su carpeta `bin` en `PEUSER_PG_BIN`.

## Derechos

El código se publica como muestra de trabajo. La marca, los textos y las imágenes no se pueden reutilizar sin permiso.
