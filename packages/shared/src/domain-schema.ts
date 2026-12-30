// Reviewed relational model. No sample records.
export const DOMAIN_MODELS=[
  {
    "path": "sucursales",
    "table": "sucursales",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "direccion": {
        "column": "direccion",
        "type": "text"
      },
      "localidad": {
        "column": "localidad",
        "type": "text"
      },
      "telefono": {
        "column": "telefono",
        "type": "text"
      },
      "activa": {
        "column": "activa",
        "type": "boolean"
      }
    },
    "omit": [],
    "read": [],
    "write": [
      "gestionarSucursales"
    ],
    "scope": "id",
    "kind": "array"
  },
  {
    "path": "roles",
    "table": "roles",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "sistema": {
        "column": "sistema",
        "type": "boolean"
      },
      "descripcion": {
        "column": "descripcion",
        "type": "text"
      },
      "modulos": {
        "column": "modulos",
        "type": "text[]"
      },
      "acciones": {
        "column": "acciones",
        "type": "text[]"
      }
    },
    "omit": [],
    "read": [],
    "write": [
      "gestionarRoles"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "categorias",
    "table": "categorias",
    "key": "nombre",
    "columns": {
      "0": {
        "column": "0",
        "type": "text"
      },
      "1": {
        "column": "1",
        "type": "text"
      },
      "2": {
        "column": "2",
        "type": "text"
      },
      "3": {
        "column": "3",
        "type": "text"
      },
      "4": {
        "column": "4",
        "type": "text"
      },
      "5": {
        "column": "5",
        "type": "text"
      },
      "6": {
        "column": "6",
        "type": "text"
      },
      "7": {
        "column": "7",
        "type": "text"
      },
      "8": {
        "column": "8",
        "type": "text"
      },
      "9": {
        "column": "9",
        "type": "text"
      },
      "10": {
        "column": "10",
        "type": "text"
      },
      "11": {
        "column": "11",
        "type": "text"
      },
      "12": {
        "column": "12",
        "type": "text"
      },
      "13": {
        "column": "13",
        "type": "text"
      },
      "14": {
        "column": "14",
        "type": "text"
      },
      "15": {
        "column": "15",
        "type": "text"
      },
      "16": {
        "column": "16",
        "type": "text"
      },
      "17": {
        "column": "17",
        "type": "text"
      },
      "18": {
        "column": "18",
        "type": "text"
      },
      "19": {
        "column": "19",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      }
    },
    "omit": [],
    "read": [],
    "write": [
      "articulosGestionar"
    ],
    "scope": null,
    "kind": "strings"
  },
  {
    "path": "unidades",
    "table": "unidades",
    "key": "nombre",
    "columns": {
      "0": {
        "column": "0",
        "type": "text"
      },
      "1": {
        "column": "1",
        "type": "text"
      },
      "2": {
        "column": "2",
        "type": "text"
      },
      "3": {
        "column": "3",
        "type": "text"
      },
      "4": {
        "column": "4",
        "type": "text"
      },
      "5": {
        "column": "5",
        "type": "text"
      },
      "6": {
        "column": "6",
        "type": "text"
      },
      "7": {
        "column": "7",
        "type": "text"
      },
      "8": {
        "column": "8",
        "type": "text"
      },
      "9": {
        "column": "9",
        "type": "text"
      },
      "10": {
        "column": "10",
        "type": "text"
      },
      "11": {
        "column": "11",
        "type": "text"
      },
      "12": {
        "column": "12",
        "type": "text"
      },
      "13": {
        "column": "13",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      }
    },
    "omit": [],
    "read": [],
    "write": [
      "articulosGestionar"
    ],
    "scope": null,
    "kind": "strings"
  },
  {
    "path": "zonas",
    "table": "zonas_entrega",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "rural": {
        "column": "rural",
        "type": "boolean"
      },
      "fleteFijo": {
        "column": "flete_fijo",
        "type": "numeric"
      },
      "kmDefault": {
        "column": "km_default",
        "type": "numeric"
      },
      "activa": {
        "column": "activa",
        "type": "boolean"
      }
    },
    "omit": [],
    "read": [],
    "write": [
      "gestionarConfig"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "ofertas",
    "table": "ofertas",
    "key": "id",
    "columns": {
      "id": {"column": "id","type": "text"},
      "productoCodigo": {"column": "producto_codigo","type": "text"},
      "tipo": {"column": "tipo","type": "text"},
      "valor": {"column": "valor","type": "numeric"},
      "desde": {"column": "desde","type": "date"},
      "hasta": {"column": "hasta","type": "date"},
      "sucursales": {"column": "sucursales","type": "text[]"},
      "activa": {"column": "activa","type": "boolean"},
      "motivo": {"column": "motivo","type": "text"},
      "topeUnidades": {"column": "tope_unidades","type": "integer","nullable": true}
    },
    "omit": [],
    "read": [],
    "write": [
      "editarListas"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "listasPrecio",
    "table": "listas_precios",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "margenPct": {
        "column": "margen_pct",
        "type": "numeric"
      },
      "overrides": {
        "column": "overrides",
        "type": "jsonb"
      }
    },
    "omit": [],
    "read": [],
    "write": [
      "editarListas"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "descuentosCantidad.tramos",
    "table": "descuentos_cantidad",
    "key": "desde",
    "columns": {
      "desde": {
        "column": "desde",
        "type": "numeric"
      },
      "margenPct": {
        "column": "margen_pct",
        "type": "numeric"
      }
    },
    "omit": [],
    "read": [],
    "write": [
      "editarListas"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "configuracion",
    "table": "configuracion_empresa",
    "key": "id",
    "columns": {
      "empresa": {
        "column": "empresa",
        "type": "text"
      },
      "cuit": {
        "column": "cuit",
        "type": "text"
      },
      "direccionFiscal": {
        "column": "direccion_fiscal",
        "type": "text"
      },
      "telefono": {
        "column": "telefono",
        "type": "text"
      },
      "email": {
        "column": "email",
        "type": "text"
      },
      "whatsappPedidos": {
        "column": "whatsapp_pedidos",
        "type": "text"
      },
      "mediosPago": {
        "column": "medios_pago",
        "type": "jsonb"
      },
      "tarjetas": {
        "column": "tarjetas",
        "type": "jsonb"
      },
      "flete": {
        "column": "flete",
        "type": "jsonb"
      },
      "senaPctDefault": {
        "column": "sena_pct_default",
        "type": "numeric"
      },
      "horarios": {
        "column": "horarios",
        "type": "jsonb"
      },
      "transporte": {
        "column": "transporte",
        "type": "jsonb"
      },
      "puestos": {
        "column": "puestos",
        "type": "jsonb"
      },
      "id": {
        "column": "id",
        "type": "text"
      },
      "descuentosActivos": {
        "column": "descuentos_activos",
        "type": "boolean"
      }
    },
    "omit": [],
    "read": [],
    "write": [
      "gestionarConfig",
      "editarListas"
    ],
    "scope": null,
    "kind": "settings"
  },
  {
    "path": "clientes",
    "table": "clientes",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "dni": {
        "column": "dni",
        "type": "text"
      },
      "telefono": {
        "column": "telefono",
        "type": "text"
      },
      "email": {
        "column": "email",
        "type": "text"
      },
      "direccion": {
        "column": "direccion",
        "type": "text"
      },
      "localidad": {
        "column": "localidad",
        "type": "text"
      },
      "limiteCredito": {
        "column": "limite_credito",
        "type": "numeric"
      },
      "zonaId": {
        "column": "zona_id",
        "type": "text"
      },
      "ubicacion": {
        "column": "ubicacion",
        "type": "text"
      },
      "numero": {
        "column": "numero",
        "type": "integer",
        "nullable": true
      }
    },
    "omit": [],
    "read": [
      "pos",
      "caja",
      "pedidos",
      "clientes",
      "cuentascorrientes",
      "acopios",
      "entregas",
      "mostrador",
      "comprobantes",
      "reportes",
      "estadisticas"
    ],
    "write": [
      "module:clientes",
      "module:pos",
      "pedidoCrear",
      "ctaCteLimite"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "proveedores",
    "table": "proveedores",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "cuit": {
        "column": "cuit",
        "type": "text"
      },
      "contacto": {
        "column": "contacto",
        "type": "text"
      },
      "telefono": {
        "column": "telefono",
        "type": "text"
      },
      "email": {
        "column": "email",
        "type": "text"
      },
      "rubros": {
        "column": "rubros",
        "type": "jsonb"
      },
      "notas": {
        "column": "notas",
        "type": "text"
      },
      "condicionIva": {
        "column": "condicion_iva",
        "type": "text"
      },
      "plazoDias": {
        "column": "plazo_dias",
        "type": "numeric"
      },
      "modalidades": {
        "column": "modalidades",
        "type": "jsonb"
      }
    },
    "omit": [],
    "read": [
      "proveedores",
      "compras",
      "inventario",
      "transporte"
    ],
    "write": [
      "module:proveedores",
      "compras"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "obras",
    "table": "obras",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "clienteId": {
        "column": "cliente_id",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "direccion": {
        "column": "direccion",
        "type": "text"
      },
      "fechaInicio": {
        "column": "fecha_inicio",
        "type": "date"
      },
      "estado": {
        "column": "estado",
        "type": "text"
      },
      "zonaId": {
        "column": "zona_id",
        "type": "text"
      },
      "ubicacion": {
        "column": "ubicacion",
        "type": "text"
      }
    },
    "omit": [],
    "read": [
      "pos",
      "pedidos",
      "clientes",
      "acopios",
      "entregas",
      "mostrador"
    ],
    "write": [
      "module:clientes",
      "module:pos",
      "pedidoCrear"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "productos",
    "table": "productos",
    "key": "codigo",
    "columns": {
      "codigo": {
        "column": "codigo",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "categoria": {
        "column": "categoria",
        "type": "text"
      },
      "costo": {
        "column": "costo",
        "type": "numeric"
      },
      "unidad": {
        "column": "unidad",
        "type": "text"
      },
      "stockMinimo": {
        "column": "stock_minimo",
        "type": "numeric"
      },
      "publicado": {
        "column": "publicado",
        "type": "boolean"
      },
      "estado": {
        "column": "estado",
        "type": "text"
      },
      "porEncargo": {
        "column": "por_encargo",
        "type": "boolean"
      },
      "tiempoEntrega": {
        "column": "tiempo_entrega",
        "type": "text"
      },
      "pesoKg": {
        "column": "peso_kg",
        "type": "numeric"
      },
      "presentacion": {
        "column": "presentacion",
        "type": "text"
      },
      "descripcion": {
        "column": "descripcion",
        "type": "text"
      },
      "usos": {
        "column": "usos",
        "type": "text"
      },
      "observaciones": {
        "column": "observaciones",
        "type": "text"
      },
      "destacado": {
        "column": "destacado",
        "type": "boolean"
      },
      "margenPct": {
        "column": "margen_pct",
        "type": "numeric"
,
        "nullable": true
      }
    },
    "omit": [
      "stock",
      "proveedores",
      "proveedores"
    ],
    "read": [],
    "write": [
      "articulosGestionar"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "productos.stock",
    "table": "stock_sucursal",
    "key": "__key",
    "columns": {
      "__key": {
        "column": "id",
        "type": "text"
      },
      "productoCodigo": {
        "column": "producto_codigo",
        "type": "text"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      },
      "cantidad": {
        "column": "cantidad",
        "type": "numeric"
      }
    },
    "omit": [],
    "read": [],
    "write": [
      "inventarioMov",
      "transferirStock",
      "intercambioGestionar",
      "acopioRetiro",
      "compras",
      "cajaPos",
      "cajaPedidos",
      "pedidoCobrar",
      "devolucion",
      "ctaCtePago",
      "proveedoresPagos",
      "sueldosGestionar",
      "transporteGestionar"
    ],
    "scope": "sucursal",
    "kind": "stock"
  },
  {
    "path": "productos.proveedores",
    "table": "producto_proveedores",
    "key": "__key",
    "columns": {
      "proveedorId": {
        "column": "proveedor_id",
        "type": "text"
      },
      "costo": {
        "column": "costo",
        "type": "numeric"
      },
      "tiempoEntrega": {
        "column": "tiempo_entrega",
        "type": "text"
      },
      "principal": {
        "column": "principal",
        "type": "boolean"
      },
      "__key": {
        "column": "id",
        "type": "text"
      },
      "__parent": {
        "column": "producto_codigo",
        "type": "text"
      },
      "__position": {
        "column": "orden",
        "type": "integer"
      }
    },
    "omit": [],
    "read": [],
    "write": [
      "articulosGestionar"
    ],
    "scope": null,
    "kind": "child",
    "parent": "productos",
    "parentPath": "productos",
    "childProp": "proveedores"
  },
  {
    "path": "combos",
    "table": "combos",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "descripcion": {
        "column": "descripcion",
        "type": "text"
      },
      "precio": {
        "column": "precio",
        "type": "numeric"
      },
      "precioPedidos": {
        "column": "precio_pedidos",
        "type": "numeric"
      },
      "publicado": {
        "column": "publicado",
        "type": "boolean"
      },
      "archivado": {
        "column": "archivado",
        "type": "boolean"
      },
      "topeUnidades": {
        "column": "tope_unidades",
        "type": "integer"
,
        "nullable": true
      },
      "vigenteDesde": {
        "column": "vigente_desde",
        "type": "date"
,
        "nullable": true
      },
      "vigenteHasta": {
        "column": "vigente_hasta",
        "type": "date"
,
        "nullable": true
      }
    },
    "omit": [
      "componentes"
    ],
    "read": [],
    "write": [
      "articulosGestionar"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "combos.componentes",
    "table": "combo_componentes",
    "key": "__key",
    "columns": {
      "codigo": {
        "column": "codigo",
        "type": "text"
      },
      "cantidad": {
        "column": "cantidad",
        "type": "numeric"
      },
      "__key": {
        "column": "id",
        "type": "text"
      },
      "__parent": {
        "column": "combo_id",
        "type": "text"
      },
      "__position": {
        "column": "orden",
        "type": "integer"
      }
    },
    "omit": [],
    "read": [],
    "write": [
      "articulosGestionar"
    ],
    "scope": null,
    "kind": "child",
    "parent": "combos",
    "parentPath": "combos",
    "childProp": "componentes"
  },
  {
    "path": "pedidos",
    "table": "ventas",
    "key": "numero",
    "columns": {
      "numero": {
        "column": "numero",
        "type": "bigint"
      },
      "clienteId": {
        "column": "cliente_id",
        "type": "text"
      },
      "vendedor": {
        "column": "vendedor",
        "type": "text"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      },
      "subtotal": {
        "column": "subtotal",
        "type": "numeric"
      },
      "descuento": {
        "column": "descuento",
        "type": "numeric"
      },
      "total": {
        "column": "total",
        "type": "numeric"
      },
      "entrega": {
        "column": "entrega",
        "type": "jsonb"
      },
      "observaciones": {
        "column": "observaciones",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "hora": {
        "column": "hora",
        "type": "text"
      },
      "fechaCobro": {
        "column": "fecha_cobro",
        "type": "date"
      },
      "estado": {
        "column": "estado",
        "type": "text"
      },
      "medioPago": {
        "column": "medio_pago",
        "type": "text"
      },
      "modalidad": {
        "column": "modalidad",
        "type": "text"
      },
      "obraId": {
        "column": "obra_id",
        "type": "text"
      },
      "descuentoPct": {
        "column": "descuento_pct",
        "type": "numeric"
      },
      "condicion": {
        "column": "condicion",
        "type": "text"
      },
      "cobradoPor": {
        "column": "cobrado_por",
        "type": "text"
      },
      "vuelto": {
        "column": "vuelto",
        "type": "numeric"
      },
      "encargo": {
        "column": "encargo",
        "type": "jsonb"
      },
      "vendedorId": {
        "column": "vendedor_id",
        "type": "uuid",
        "nullable": true
      }
    },
    "omit": [
      "items",
      "pagos"
    ],
    "read": [
      "pos",
      "caja",
      "pedidos",
      "entregas",
      "mostrador",
      "cuentascorrientes",
      "acopios",
      "comprobantes",
      "reportes",
      "estadisticas"
    ],
    "write": [
      "module:pos",
      "cajaPos",
      "pedidoGestionar",
      "devolucion"
    ],
    "scope": "sucursal",
    "kind": "array"
  },
  {
    "path": "pedidos.items",
    "table": "venta_items",
    "key": "__key",
    "columns": {
      "codigo": {
        "column": "codigo",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "cantidad": {
        "column": "cantidad",
        "type": "numeric"
      },
      "precio": {
        "column": "precio",
        "type": "numeric"
      },
      "costo": {
        "column": "costo",
        "type": "numeric"
      },
      "__key": {
        "column": "id",
        "type": "text"
      },
      "__parent": {
        "column": "venta_numero",
        "type": "bigint"
      },
      "__position": {
        "column": "orden",
        "type": "integer"
      },
      "esCombo": {
        "column": "es_combo",
        "type": "boolean"
      },
      "componentes": {
        "column": "componentes",
        "type": "jsonb"
      },
      "precioFijo": {
        "column": "precio_fijo",
        "type": "boolean"
      }
    },
    "omit": [],
    "read": [
      "pos",
      "caja",
      "pedidos",
      "entregas",
      "mostrador",
      "cuentascorrientes",
      "acopios",
      "comprobantes",
      "reportes",
      "estadisticas"
    ],
    "write": [
      "module:pos",
      "cajaPos",
      "pedidoGestionar",
      "devolucion"
    ],
    "scope": null,
    "kind": "child",
    "parent": "ventas",
    "parentPath": "pedidos",
    "childProp": "items"
  },
  {
    "path": "pedidos.pagos",
    "table": "venta_pagos",
    "key": "__key",
    "columns": {
      "medio": {
        "column": "medio",
        "type": "text"
      },
      "monto": {
        "column": "monto",
        "type": "numeric"
      },
      "planId": {
        "column": "plan_id",
        "type": "text"
      },
      "recargo": {
        "column": "recargo",
        "type": "numeric"
      },
      "cupon": {
        "column": "cupon",
        "type": "text"
      },
      "__key": {
        "column": "id",
        "type": "text"
      },
      "__parent": {
        "column": "venta_numero",
        "type": "bigint"
      },
      "__position": {
        "column": "orden",
        "type": "integer"
      },
      "referencia": {
        "column": "referencia",
        "type": "text"
      },
      "cheque": {
        "column": "cheque",
        "type": "jsonb"
      }
    },
    "omit": [],
    "read": [
      "pos",
      "caja",
      "pedidos",
      "entregas",
      "mostrador",
      "cuentascorrientes",
      "acopios",
      "comprobantes",
      "reportes",
      "estadisticas"
    ],
    "write": [
      "cajaPos",
      "cajaPedidos",
      "pedidoCobrar",
      "devolucion",
      "ctaCtePago",
      "proveedoresPagos",
      "sueldosGestionar",
      "transporteGestionar"
    ],
    "scope": null,
    "kind": "child",
    "parent": "ventas",
    "parentPath": "pedidos",
    "childProp": "pagos"
  },
  {
    "path": "pedidosVenta",
    "table": "pedidos_venta",
    "key": "numero",
    "columns": {
      "numero": {
        "column": "numero",
        "type": "bigint"
      },
      "etapa": {
        "column": "etapa",
        "type": "text"
      },
      "clienteId": {
        "column": "cliente_id",
        "type": "text"
      },
      "obraId": {
        "column": "obra_id",
        "type": "text"
      },
      "vendedor": {
        "column": "vendedor",
        "type": "text"
      },
      "origen": {
        "column": "origen",
        "type": "text"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      },
      "sucursalEntrega": {
        "column": "sucursal_entrega",
        "type": "text"
      },
      "descuentoPct": {
        "column": "descuento_pct",
        "type": "numeric"
      },
      "subtotal": {
        "column": "subtotal",
        "type": "numeric"
      },
      "descuento": {
        "column": "descuento",
        "type": "numeric"
      },
      "flete": {
        "column": "flete",
        "type": "jsonb"
      },
      "fleteMonto": {
        "column": "flete_monto",
        "type": "numeric"
      },
      "total": {
        "column": "total",
        "type": "numeric"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "hora": {
        "column": "hora",
        "type": "text"
      },
      "fechaConfirmacion": {
        "column": "fecha_confirmacion",
        "type": "date"
      },
      "fechaLlegadaEstimada": {
        "column": "fecha_llegada_estimada",
        "type": "date"
      },
      "fechaVencimiento": {
        "column": "fecha_vencimiento",
        "type": "date"
      },
      "fechaRecibido": {
        "column": "fecha_recibido",
        "type": "date"
      },
      "fechaEntregado": {
        "column": "fecha_entregado",
        "type": "date"
      },
      "entrega": {
        "column": "entrega",
        "type": "jsonb"
      },
      "observaciones": {
        "column": "observaciones",
        "type": "text"
      },
      "historial": {
        "column": "historial",
        "type": "jsonb"
      },
      "encargo": {
        "column": "encargo",
        "type": "jsonb"
      },
      "vendedorId": {
        "column": "vendedor_id",
        "type": "uuid",
        "nullable": true
      }
    },
    "omit": [
      "items",
      "pagos"
    ],
    "read": [
      "pedidos",
      "caja",
      "compras",
      "entregas",
      "mostrador",
      "comprobantes",
      "reportes",
      "estadisticas"
    ],
    "write": [
      "pedidoCrear",
      "pedidoCobrar",
      "pedidoGestionar"
    ],
    "scope": "sucursal",
    "kind": "array"
  },
  {
    "path": "pedidosVenta.items",
    "table": "pedido_venta_items",
    "key": "__key",
    "columns": {
      "codigo": {
        "column": "codigo",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "cantidad": {
        "column": "cantidad",
        "type": "numeric"
      },
      "precio": {
        "column": "precio",
        "type": "numeric"
      },
      "costo": {
        "column": "costo",
        "type": "numeric"
      },
      "__key": {
        "column": "id",
        "type": "text"
      },
      "__parent": {
        "column": "pedido_numero",
        "type": "bigint"
      },
      "__position": {
        "column": "orden",
        "type": "integer"
      }
    },
    "omit": [],
    "read": [
      "pedidos",
      "caja",
      "compras",
      "entregas",
      "mostrador",
      "comprobantes",
      "reportes",
      "estadisticas"
    ],
    "write": [
      "pedidoCrear",
      "pedidoCobrar",
      "pedidoGestionar"
    ],
    "scope": null,
    "kind": "child",
    "parent": "pedidos_venta",
    "parentPath": "pedidosVenta",
    "childProp": "items"
  },
  {
    "path": "pedidosVenta.pagos",
    "table": "pedido_venta_pagos",
    "key": "__key",
    "columns": {
      "id": {
        "column": "legacy_id",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "hora": {
        "column": "hora",
        "type": "text"
      },
      "monto": {
        "column": "monto",
        "type": "numeric"
      },
      "medio": {
        "column": "medio",
        "type": "text"
      },
      "tipo": {
        "column": "tipo",
        "type": "text"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      },
      "referencia": {
        "column": "referencia",
        "type": "text"
      },
      "acreditacion": {
        "column": "acreditacion",
        "type": "text"
      },
      "__key": {
        "column": "id",
        "type": "text"
      },
      "__parent": {
        "column": "pedido_numero",
        "type": "bigint"
      },
      "__position": {
        "column": "orden",
        "type": "integer"
      }
    },
    "omit": [],
    "read": [
      "pedidos",
      "caja",
      "compras",
      "entregas",
      "mostrador",
      "comprobantes",
      "reportes",
      "estadisticas"
    ],
    "write": [
      "pedidoCobrar",
      "cajaPedidos"
    ],
    "scope": null,
    "kind": "child",
    "parent": "pedidos_venta",
    "parentPath": "pedidosVenta",
    "childProp": "pagos"
  },
  {
    "path": "movimientosCaja",
    "table": "movimientos_caja",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "pedidoNumero": {
        "column": "pedido_numero",
        "type": "bigint",
        "nullable": true
      },
      "tipo": {
        "column": "tipo",
        "type": "text"
      },
      "canal": {
        "column": "canal",
        "type": "text"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      },
      "medioPago": {
        "column": "medio_pago",
        "type": "text"
      },
      "monto": {
        "column": "monto",
        "type": "numeric"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "hora": {
        "column": "hora",
        "type": "text"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      },
      "acreditacion": {
        "column": "acreditacion",
        "type": "text"
      },
      "referencia": {
        "column": "referencia",
        "type": "text"
      },
      "planId": {
        "column": "plan_id",
        "type": "text"
      },
      "recargo": {
        "column": "recargo",
        "type": "numeric"
      },
      "cupon": {
        "column": "cupon",
        "type": "text"
      },
      "pedidoVentaNumero": {
        "column": "pedido_venta_numero",
        "type": "bigint",
        "nullable": true
      }
    },
    "omit": [],
    "read": [
      "caja",
      "cajadiaria",
      "reportes",
      "estadisticas",
      "cuentascorrientes",
      "proveedores"
    ],
    "write": [
      "cajaPos",
      "cajaPedidos",
      "pedidoCobrar",
      "devolucion",
      "ctaCtePago",
      "proveedoresPagos",
      "sueldosGestionar",
      "transporteGestionar"
    ],
    "scope": "sucursal",
    "kind": "array"
  },
  {
    "path": "movimientosManuales",
    "table": "movimientos_manuales",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "caja": {
        "column": "caja",
        "type": "text"
      },
      "tipo": {
        "column": "tipo",
        "type": "text"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      },
      "monto": {
        "column": "monto",
        "type": "numeric"
      },
      "descripcion": {
        "column": "descripcion",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "hora": {
        "column": "hora",
        "type": "text"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      },
      "categoria": {
        "column": "categoria",
        "type": "text"
      }
    },
    "omit": [],
    "read": [
      "caja",
      "cajadiaria",
      "reportes",
      "personal"
    ],
    "write": [
      "cajaPos",
      "cajaPedidos",
      "pedidoCobrar",
      "devolucion",
      "ctaCtePago",
      "proveedoresPagos",
      "sueldosGestionar",
      "transporteGestionar"
    ],
    "scope": "sucursal",
    "kind": "array"
  },
  {
    "path": "movimientosStock",
    "table": "movimientos_stock",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "codigo": {
        "column": "codigo",
        "type": "text"
      },
      "tipo": {
        "column": "tipo",
        "type": "text"
      },
      "cantidad": {
        "column": "cantidad",
        "type": "numeric"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      },
      "observacion": {
        "column": "observacion",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "hora": {
        "column": "hora",
        "type": "text"
      },
      "costoUnit": {
        "column": "costo_unit",
        "type": "numeric"
      }
    },
    "omit": [],
    "read": [
      "inventario",
      "compras",
      "acopios",
      "entregas",
      "mostrador",
      "reportes"
    ],
    "write": [
      "inventarioMov",
      "transferirStock",
      "intercambioGestionar",
      "acopioRetiro",
      "compras",
      "cajaPos",
      "cajaPedidos",
      "pedidoCobrar",
      "devolucion",
      "ctaCtePago",
      "proveedoresPagos",
      "sueldosGestionar",
      "transporteGestionar"
    ],
    "scope": "sucursal",
    "kind": "array"
  },
  {
    "path": "entregas",
    "table": "entregas",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "pedidoNumero": {
        "column": "pedido_numero",
        "type": "bigint",
        "nullable": true
      },
      "clienteId": {
        "column": "cliente_id",
        "type": "text"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      },
      "zonaId": {
        "column": "zona_id",
        "type": "text"
      },
      "direccion": {
        "column": "direccion",
        "type": "text"
      },
      "localidad": {
        "column": "localidad",
        "type": "text"
      },
      "telefono": {
        "column": "telefono",
        "type": "text"
      },
      "fechaPrevista": {
        "column": "fecha_prevista",
        "type": "date"
      },
      "observaciones": {
        "column": "observaciones",
        "type": "text"
      },
      "estado": {
        "column": "estado",
        "type": "text"
      },
      "historial": {
        "column": "historial",
        "type": "jsonb"
      },
      "pedidoVentaNumero": {
        "column": "pedido_venta_numero",
        "type": "bigint",
        "nullable": true
      },
      "acopioId": {
        "column": "acopio_id",
        "type": "text",
        "nullable": true
      }
    },
    "omit": [
      "productos"
    ],
    "read": [
      "entregas",
      "mostrador",
      "pos",
      "pedidos",
      "acopios",
      "comprobantes"
    ],
    "write": [
      "entregaEstado",
      "hojaReparto",
      "acopioRetiro",
      "cajaPos",
      "pedidoGestionar",
      "pedidoCobrar"
    ],
    "scope": "sucursal",
    "kind": "array"
  },
  {
    "path": "entregas.productos",
    "table": "entrega_items",
    "key": "__key",
    "columns": {
      "codigo": {
        "column": "codigo",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "cantidad": {
        "column": "cantidad",
        "type": "numeric"
      },
      "precio": {
        "column": "precio",
        "type": "numeric"
      },
      "costo": {
        "column": "costo",
        "type": "numeric"
      },
      "__key": {
        "column": "id",
        "type": "text"
      },
      "__parent": {
        "column": "entrega_id",
        "type": "text"
      },
      "__position": {
        "column": "orden",
        "type": "integer"
      }
    },
    "omit": [],
    "read": [
      "entregas",
      "mostrador",
      "pos",
      "pedidos",
      "acopios",
      "comprobantes"
    ],
    "write": [
      "entregaEstado",
      "hojaReparto",
      "acopioRetiro",
      "cajaPos",
      "pedidoGestionar",
      "pedidoCobrar"
    ],
    "scope": null,
    "kind": "child",
    "parent": "entregas",
    "parentPath": "entregas",
    "childProp": "productos"
  },
  {
    "path": "acopios",
    "table": "acopios",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "clienteId": {
        "column": "cliente_id",
        "type": "text"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "historial": {
        "column": "historial",
        "type": "jsonb"
      },
      "totalVenta": {
        "column": "total_venta",
        "type": "numeric"
      },
      "pedidoNumero": {
        "column": "pedido_numero",
        "type": "bigint",
        "nullable": true
      },
      "pedidoVentaNumero": {
        "column": "pedido_venta_numero",
        "type": "bigint",
        "nullable": true
      }
    },
    "omit": [
      "materiales",
      "pagos"
    ],
    "read": [
      "acopios",
      "pos",
      "caja",
      "entregas",
      "mostrador",
      "cuentascorrientes",
      "comprobantes"
    ],
    "write": [
      "acopioRetiro",
      "cajaPos",
      "cajaPedidos",
      "devolucion",
      "ctaCtePago"
    ],
    "scope": "sucursal",
    "kind": "array"
  },
  {
    "path": "acopios.materiales",
    "table": "acopio_materiales",
    "key": "__key",
    "columns": {
      "codigo": {
        "column": "codigo",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "comprado": {
        "column": "comprado",
        "type": "numeric"
      },
      "retirado": {
        "column": "retirado",
        "type": "numeric"
      },
      "__key": {
        "column": "id",
        "type": "text"
      },
      "__parent": {
        "column": "acopio_id",
        "type": "text"
      },
      "__position": {
        "column": "orden",
        "type": "integer"
      }
    },
    "omit": [],
    "read": [
      "acopios",
      "pos",
      "caja",
      "entregas",
      "mostrador",
      "cuentascorrientes",
      "comprobantes"
    ],
    "write": [
      "acopioRetiro",
      "cajaPos",
      "cajaPedidos",
      "devolucion",
      "ctaCtePago"
    ],
    "scope": null,
    "kind": "child",
    "parent": "acopios",
    "parentPath": "acopios",
    "childProp": "materiales"
  },
  {
    "path": "acopios.pagos",
    "table": "acopio_pagos",
    "key": "__key",
    "columns": {
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "monto": {
        "column": "monto",
        "type": "numeric"
      },
      "medio": {
        "column": "medio",
        "type": "text"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      },
      "tipo": {
        "column": "tipo",
        "type": "text"
      },
      "__key": {
        "column": "id",
        "type": "text"
      },
      "__parent": {
        "column": "acopio_id",
        "type": "text"
      },
      "__position": {
        "column": "orden",
        "type": "integer"
      }
    },
    "omit": [],
    "read": [
      "acopios",
      "pos",
      "caja",
      "entregas",
      "mostrador",
      "cuentascorrientes",
      "comprobantes"
    ],
    "write": [
      "acopioRetiro",
      "cajaPos",
      "cajaPedidos",
      "devolucion",
      "ctaCtePago"
    ],
    "scope": null,
    "kind": "child",
    "parent": "acopios",
    "parentPath": "acopios",
    "childProp": "pagos"
  },
  {
    "path": "presupuestos",
    "table": "presupuestos",
    "key": "numero",
    "columns": {
      "numero": {
        "column": "numero",
        "type": "text"
      },
      "clienteId": {
        "column": "cliente_id",
        "type": "text"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "fechaVencimiento": {
        "column": "fecha_vencimiento",
        "type": "date"
      },
      "estado": {
        "column": "estado",
        "type": "text"
      },
      "pedidoNumero": {
        "column": "pedido_numero",
        "type": "bigint",
        "nullable": true
      }
    },
    "omit": [
      "filas"
    ],
    "read": [
      "pos",
      "pedidos",
      "comprobantes"
    ],
    "write": [
      "pedidoCrear",
      "module:pos"
    ],
    "scope": "sucursal",
    "kind": "array"
  },
  {
    "path": "presupuestos.filas",
    "table": "presupuesto_items",
    "key": "__key",
    "columns": {
      "codigo": {
        "column": "codigo",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "cantidad": {
        "column": "cantidad",
        "type": "numeric"
      },
      "precio": {
        "column": "precio",
        "type": "numeric"
      },
      "__key": {
        "column": "id",
        "type": "text"
      },
      "__parent": {
        "column": "presupuesto_id",
        "type": "text"
      },
      "__position": {
        "column": "orden",
        "type": "integer"
      }
    },
    "omit": [],
    "read": [
      "pos",
      "pedidos",
      "comprobantes"
    ],
    "write": [
      "pedidoCrear",
      "module:pos"
    ],
    "scope": null,
    "kind": "child",
    "parent": "presupuestos",
    "parentPath": "presupuestos",
    "childProp": "filas"
  },
  {
    "path": "ordenesCompra",
    "table": "ordenes_compra",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "numero": {
        "column": "numero",
        "type": "bigint"
      },
      "proveedorId": {
        "column": "proveedor_id",
        "type": "text"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "estado": {
        "column": "estado",
        "type": "text"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      },
      "observaciones": {
        "column": "observaciones",
        "type": "text"
      },
      "pago": {
        "column": "pago",
        "type": "jsonb"
      },
      "facturaId": {
        "column": "factura_id",
        "type": "text"
      },
      "pedidoNumero": {
        "column": "pedido_numero",
        "type": "numeric"
      }
    },
    "omit": [
      "items"
    ],
    "read": [
      "compras",
      "proveedores",
      "inventario",
      "pedidos"
    ],
    "write": [
      "compras",
      "cajaPos",
      "pedidoCobrar",
      "pedidoGestionar"
    ],
    "scope": "sucursal",
    "kind": "array"
  },
  {
    "path": "ordenesCompra.items",
    "table": "orden_compra_items",
    "key": "__key",
    "columns": {
      "codigo": {
        "column": "codigo",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "cantidad": {
        "column": "cantidad",
        "type": "numeric"
      },
      "cantidadRecibida": {
        "column": "cantidad_recibida",
        "type": "numeric"
      },
      "costoUnitario": {
        "column": "costo_unitario",
        "type": "numeric"
      },
      "__key": {
        "column": "id",
        "type": "text"
      },
      "__parent": {
        "column": "orden_compra_id",
        "type": "text"
      },
      "__position": {
        "column": "orden",
        "type": "integer"
      }
    },
    "omit": [],
    "read": [
      "compras",
      "proveedores",
      "inventario",
      "pedidos"
    ],
    "write": [
      "compras",
      "cajaPos",
      "pedidoCobrar",
      "pedidoGestionar"
    ],
    "scope": null,
    "kind": "child",
    "parent": "ordenes_compra",
    "parentPath": "ordenesCompra",
    "childProp": "items"
  },
  {
    "path": "notasCredito",
    "table": "notas_credito",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "numero": {
        "column": "numero",
        "type": "text"
      },
      "pedidoNumero": {
        "column": "pedido_numero",
        "type": "bigint",
        "nullable": true
      },
      "clienteId": {
        "column": "cliente_id",
        "type": "text"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "total": {
        "column": "total",
        "type": "numeric"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      },
      "observacion": {
        "column": "observacion",
        "type": "text"
      }
    },
    "omit": [
      "items"
    ],
    "read": [
      "caja",
      "comprobantes",
      "cuentascorrientes"
    ],
    "write": [
      "devolucion"
    ],
    "scope": "sucursal",
    "kind": "array"
  },
  {
    "path": "notasCredito.items",
    "table": "nota_credito_items",
    "key": "__key",
    "columns": {
      "__key": {
        "column": "id",
        "type": "text"
      },
      "__parent": {
        "column": "notas_credit_id",
        "type": "text"
      },
      "__position": {
        "column": "orden",
        "type": "integer"
      },
      "codigo": {
        "column": "codigo",
        "type": "text"
      },
      "cantidad": {
        "column": "cantidad",
        "type": "numeric"
      },
      "precio": {
        "column": "precio",
        "type": "numeric"
      }
    },
    "omit": [],
    "read": [
      "caja",
      "comprobantes",
      "cuentascorrientes"
    ],
    "write": [
      "devolucion"
    ],
    "scope": null,
    "kind": "child",
    "parent": "notas_credito",
    "parentPath": "notasCredito",
    "childProp": "items"
  },
  {
    "path": "intercambios",
    "table": "intercambios_stock",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "numero": {
        "column": "numero",
        "type": "bigint"
      },
      "codigo": {
        "column": "codigo",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "cantidad": {
        "column": "cantidad",
        "type": "numeric"
      },
      "origen": {
        "column": "origen",
        "type": "text"
      },
      "destino": {
        "column": "destino",
        "type": "text"
      },
      "estado": {
        "column": "estado",
        "type": "text"
      },
      "solicitadoPor": {
        "column": "solicitado_por",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "hora": {
        "column": "hora",
        "type": "text"
      },
      "motivo": {
        "column": "motivo",
        "type": "text"
      },
      "historial": {
        "column": "historial",
        "type": "jsonb"
      }
    },
    "omit": [],
    "read": [
      "intercambios",
      "inventario"
    ],
    "write": [
      "intercambioSolicitar",
      "intercambioGestionar",
      "transferirStock"
    ],
    "scope": "destino",
    "kind": "array",
    "secondaryScope": "origen"
  },
  {
    "path": "notificaciones",
    "table": "notificaciones",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "hora": {
        "column": "hora",
        "type": "text"
      },
      "texto": {
        "column": "texto",
        "type": "text"
      },
      "modulo": {
        "column": "modulo",
        "type": "text"
      },
      "sucursales": {
        "column": "sucursales",
        "type": "jsonb"
      },
      "leidoPor": {
        "column": "leido_por",
        "type": "jsonb"
      }
    },
    "omit": [],
    "read": [],
    "write": [
      "module:inicio",
      "module:transporte",
      "pedidoCrear",
      "pedidoGestionar",
      "entregaEstado",
      "cajaPos",
      "cajaPedidos",
      "intercambioSolicitar",
      "intercambioGestionar"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "hojasReparto",
    "table": "hojas_reparto",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "numero": {
        "column": "numero",
        "type": "bigint"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      },
      "vehiculoId": {
        "column": "vehiculo_id",
        "type": "text"
      },
      "choferId": {
        "column": "chofer_id",
        "type": "text"
      },
      "estado": {
        "column": "estado",
        "type": "text"
      },
      "entregas": {
        "column": "entregas",
        "type": "jsonb"
      },
      "observaciones": {
        "column": "observaciones",
        "type": "text"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      },
      "historial": {
        "column": "historial",
        "type": "jsonb"
      },
      "zonaId": {
        "column": "zona_id",
        "type": "text",
        "nullable": true
      }
    },
    "omit": [
      "entregaIds"
    ],
    "read": [
      "entregas",
      "mostrador"
    ],
    "write": [
      "hojaReparto",
      "entregaEstado"
    ],
    "scope": "sucursal",
    "kind": "array"
  },
  {
    "path": "hojasReparto.entregaIds",
    "table": "hoja_reparto_entregas",
    "key": "__key",
    "columns": {
      "__key": {
        "column": "id",
        "type": "text"
      },
      "__parent": {
        "column": "hoja_reparto_id",
        "type": "text"
      },
      "__position": {
        "column": "orden",
        "type": "integer"
      },
      "entregaId": {
        "column": "entrega_id",
        "type": "text"
      }
    },
    "omit": [],
    "read": [
      "entregas",
      "mostrador"
    ],
    "write": [
      "hojaReparto",
      "entregaEstado"
    ],
    "scope": null,
    "kind": "child",
    "parent": "hojas_reparto",
    "parentPath": "hojasReparto",
    "childProp": "entregaIds",
    "valueProp": "entregaId"
  },
  {
    "path": "empleados",
    "table": "empleados",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "puesto": {
        "column": "puesto",
        "type": "text"
      },
      "telefono": {
        "column": "telefono",
        "type": "text"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      },
      "activo": {
        "column": "activo",
        "type": "boolean"
      },
      "licencia": {
        "column": "licencia",
        "type": "jsonb"
      },
      "cnrt": {
        "column": "cnrt",
        "type": "jsonb"
      },
      "usuarioId": {
        "column": "usuario_id",
        "type": "uuid",
        "nullable": true
      }
    },
    "omit": [],
    "read": [
      "personal",
      "transporte",
      "entregas",
      "mostrador"
    ],
    "write": [
      "empleadosGestionar",
      "sueldosGestionar"
    ],
    "scope": "sucursal",
    "kind": "array"
  },
  {
    "path": "asistencia",
    "table": "asistencias",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "empleadoId": {
        "column": "empleado_id",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "turno": {
        "column": "turno",
        "type": "text"
      },
      "ingreso": {
        "column": "ingreso",
        "type": "text"
      },
      "salida": {
        "column": "salida",
        "type": "text"
      }
    },
    "omit": [],
    "read": [
      "personal"
    ],
    "write": [
      "asistenciaRegistrar",
      "asistenciaCorregir"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "adelantos",
    "table": "adelantos_sueldo",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "empleadoId": {
        "column": "empleado_id",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "monto": {
        "column": "monto",
        "type": "numeric"
      },
      "observacion": {
        "column": "observacion",
        "type": "text"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      }
    },
    "omit": [],
    "read": [
      "personal"
    ],
    "write": [
      "adelantosGestionar",
      "sueldosGestionar"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "pagosSueldo",
    "table": "liquidaciones_sueldo",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "empleadoId": {
        "column": "empleado_id",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "desde": {
        "column": "desde",
        "type": "date"
      },
      "hasta": {
        "column": "hasta",
        "type": "date"
      },
      "bruto": {
        "column": "bruto",
        "type": "numeric"
      },
      "neto": {
        "column": "neto",
        "type": "numeric"
      },
      "adelantos": {
        "column": "adelantos",
        "type": "numeric"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      },
      "detalle": {
        "column": "detalle",
        "type": "jsonb"
      },
      "semanaDesde": {
        "column": "semana_desde",
        "type": "date"
      },
      "semanaHasta": {
        "column": "semana_hasta",
        "type": "date"
      },
      "jornadas": {
        "column": "jornadas",
        "type": "numeric"
      }
    },
    "omit": [],
    "read": [
      "personal"
    ],
    "write": [
      "sueldosGestionar"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "cheques",
    "table": "cheques",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "historial": {
        "column": "historial",
        "type": "jsonb"
      },
      "tipo": {
        "column": "tipo",
        "type": "text"
      },
      "numero": {
        "column": "numero",
        "type": "text"
      },
      "banco": {
        "column": "banco",
        "type": "text"
      },
      "librador": {
        "column": "librador",
        "type": "text"
      },
      "cuit": {
        "column": "cuit",
        "type": "text"
      },
      "fechaEmision": {
        "column": "fecha_emision",
        "type": "date"
      },
      "fechaCobro": {
        "column": "fecha_cobro",
        "type": "date"
      },
      "monto": {
        "column": "monto",
        "type": "numeric"
      },
      "estado": {
        "column": "estado",
        "type": "text"
      },
      "origen": {
        "column": "origen",
        "type": "text"
      },
      "clienteId": {
        "column": "cliente_id",
        "type": "text"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      },
      "fechaIngreso": {
        "column": "fecha_ingreso",
        "type": "date"
      },
      "endosadoA": {
        "column": "endosado_a",
        "type": "text"
      },
      "proveedorId": {
        "column": "proveedor_id",
        "type": "text"
      }
    },
    "omit": [],
    "read": [
      "cheques",
      "caja",
      "proveedores",
      "reportes"
    ],
    "write": [
      "chequesGestionar",
      "cajaPos",
      "cajaPedidos",
      "pedidoCobrar",
      "proveedoresPagos"
    ],
    "scope": "sucursal",
    "kind": "array"
  },
  {
    "path": "provMovimientos",
    "table": "movimientos_proveedor",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "proveedorId": {
        "column": "proveedor_id",
        "type": "text"
      },
      "tipo": {
        "column": "tipo",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "comprobante": {
        "column": "comprobante",
        "type": "text"
      },
      "neto": {
        "column": "neto",
        "type": "numeric"
      },
      "iva": {
        "column": "iva",
        "type": "numeric"
      },
      "total": {
        "column": "total",
        "type": "numeric"
      },
      "vencimiento": {
        "column": "vencimiento",
        "type": "date"
      },
      "ocId": {
        "column": "oc_id",
        "type": "text"
      },
      "detalle": {
        "column": "detalle",
        "type": "text"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      },
      "medio": {
        "column": "medio",
        "type": "text"
      },
      "chequeId": {
        "column": "cheque_id",
        "type": "text"
      },
      "provisoria": {
        "column": "provisoria",
        "type": "boolean"
      }
    },
    "omit": [],
    "read": [
      "proveedores",
      "compras",
      "reportes"
    ],
    "write": [
      "proveedoresPagos",
      "compras",
      "cajaPos",
      "pedidoCobrar"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "flota",
    "table": "vehiculos",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "nombre": {
        "column": "nombre",
        "type": "text"
      },
      "tipo": {
        "column": "tipo",
        "type": "text"
      },
      "dominio": {
        "column": "dominio",
        "type": "text"
      },
      "marca": {
        "column": "marca",
        "type": "text"
      },
      "modelo": {
        "column": "modelo",
        "type": "text"
      },
      "anio": {
        "column": "anio",
        "type": "numeric"
      },
      "motorNro": {
        "column": "motor_nro",
        "type": "text"
      },
      "chasisNro": {
        "column": "chasis_nro",
        "type": "text"
      },
      "capacidadKg": {
        "column": "capacidad_kg",
        "type": "numeric"
      },
      "uso": {
        "column": "uso",
        "type": "text"
      },
      "choferId": {
        "column": "chofer_id",
        "type": "text"
      },
      "activo": {
        "column": "activo",
        "type": "boolean"
      },
      "seguro": {
        "column": "seguro",
        "type": "jsonb"
      },
      "documentos": {
        "column": "documentos",
        "type": "jsonb"
      }
    },
    "omit": [],
    "read": [
      "transporte",
      "entregas",
      "mostrador"
    ],
    "write": [
      "transporteGestionar",
      "hojaReparto"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "transporte.fletes",
    "table": "fletes",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "numero": {
        "column": "numero",
        "type": "bigint"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "detalle": {
        "column": "detalle",
        "type": "text"
      },
      "empresa": {
        "column": "empresa",
        "type": "text"
      },
      "cuitEmpresa": {
        "column": "cuit_empresa",
        "type": "text"
      },
      "choferId": {
        "column": "chofer_id",
        "type": "text"
      },
      "vehiculoId": {
        "column": "vehiculo_id",
        "type": "text"
      },
      "tramos": {
        "column": "tramos",
        "type": "jsonb"
      },
      "netoTn": {
        "column": "neto_tn",
        "type": "numeric"
      },
      "tarifa": {
        "column": "tarifa",
        "type": "numeric"
      },
      "taraTn": {
        "column": "tara_tn",
        "type": "numeric"
      },
      "egresos": {
        "column": "egresos",
        "type": "jsonb"
      },
      "litros": {
        "column": "litros",
        "type": "numeric"
      },
      "factura": {
        "column": "factura",
        "type": "jsonb"
      },
      "pagadoChofer": {
        "column": "pagado_chofer",
        "type": "text"
      }
    },
    "omit": [],
    "read": [
      "transporte"
    ],
    "write": [
      "transporteGestionar"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "transporte.interno",
    "table": "trabajos_transporte",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "empresa": {
        "column": "empresa",
        "type": "text"
      },
      "detalle": {
        "column": "detalle",
        "type": "text"
      },
      "choferId": {
        "column": "chofer_id",
        "type": "text"
      },
      "vehiculoId": {
        "column": "vehiculo_id",
        "type": "text"
      },
      "ingreso": {
        "column": "ingreso",
        "type": "text"
      },
      "salida": {
        "column": "salida",
        "type": "text"
      },
      "modo": {
        "column": "modo",
        "type": "text"
      },
      "tarifa": {
        "column": "tarifa",
        "type": "numeric"
      },
      "cobrado": {
        "column": "cobrado",
        "type": "boolean"
      },
      "pagadoChofer": {
        "column": "pagado_chofer",
        "type": "text"
      }
    },
    "omit": [],
    "read": [
      "transporte"
    ],
    "write": [
      "transporteGestionar"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "transporte.viajesCorralon",
    "table": "viajes_proveedor",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "choferId": {
        "column": "chofer_id",
        "type": "text"
      },
      "vehiculoId": {
        "column": "vehiculo_id",
        "type": "text"
      },
      "proveedorId": {
        "column": "proveedor_id",
        "type": "text"
      },
      "motivo": {
        "column": "motivo",
        "type": "text"
      },
      "origen": {
        "column": "origen",
        "type": "text"
      },
      "destino": {
        "column": "destino",
        "type": "text"
      },
      "inicio": {
        "column": "inicio",
        "type": "text"
      },
      "llegada": {
        "column": "llegada",
        "type": "text"
      },
      "km": {
        "column": "km",
        "type": "numeric"
      },
      "taraKg": {
        "column": "tara_kg",
        "type": "numeric"
      },
      "brutoKg": {
        "column": "bruto_kg",
        "type": "numeric"
      },
      "pagoChofer": {
        "column": "pago_chofer",
        "type": "numeric"
      },
      "egresos": {
        "column": "egresos",
        "type": "jsonb"
      },
      "observaciones": {
        "column": "observaciones",
        "type": "text"
      },
      "litros": {
        "column": "litros",
        "type": "numeric"
      },
      "pagadoChofer": {
        "column": "pagado_chofer",
        "type": "text"
      }
    },
    "omit": [],
    "read": [
      "transporte"
    ],
    "write": [
      "transporteGestionar"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "transporte.adelantos",
    "table": "adelantos_chofer",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "empleadoId": {
        "column": "empleado_id",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "monto": {
        "column": "monto",
        "type": "numeric"
      },
      "observacion": {
        "column": "observacion",
        "type": "text"
      },
      "descontado": {
        "column": "descontado",
        "type": "text"
      }
    },
    "omit": [],
    "read": [
      "transporte"
    ],
    "write": [
      "transporteGestionar"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "transporte.pagosChofer",
    "table": "pagos_chofer",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "empleadoId": {
        "column": "empleado_id",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "modalidad": {
        "column": "modalidad",
        "type": "text"
      },
      "bruto": {
        "column": "bruto",
        "type": "numeric"
      },
      "adelantos": {
        "column": "adelantos",
        "type": "numeric"
      },
      "neto": {
        "column": "neto",
        "type": "numeric"
      },
      "detalle": {
        "column": "detalle",
        "type": "jsonb"
      }
    },
    "omit": [],
    "read": [
      "transporte"
    ],
    "write": [
      "transportePagar"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "transporte.movimientos",
    "table": "movimientos_transporte",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "tipo": {
        "column": "tipo",
        "type": "text"
      },
      "concepto": {
        "column": "concepto",
        "type": "text"
      },
      "monto": {
        "column": "monto",
        "type": "numeric"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      }
    },
    "omit": [],
    "read": [
      "transporte"
    ],
    "write": [
      "transporteGestionar"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "historialPrecios",
    "table": "historial_precios",
    "key": "id",
    "columns": {
      "id": {
        "column": "id",
        "type": "text"
      },
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "categoria": {
        "column": "categoria",
        "type": "text"
      },
      "proveedorId": {
        "column": "proveedor_id",
        "type": "text"
      },
      "pct": {
        "column": "pct",
        "type": "numeric"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      },
      "productos": {
        "column": "productos",
        "type": "numeric"
      }
    },
    "omit": [],
    "read": [
      "inventario",
      "configuracion"
    ],
    "write": [
      "articulosGestionar",
      "editarListas"
    ],
    "scope": null,
    "kind": "array"
  },
  {
    "path": "cuentasCorrientes",
    "table": "cuenta_corriente_movimientos",
    "key": "__key",
    "columns": {
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "tipo": {
        "column": "tipo",
        "type": "text"
      },
      "monto": {
        "column": "monto",
        "type": "numeric"
      },
      "comprobante": {
        "column": "comprobante",
        "type": "text"
      },
      "observacion": {
        "column": "observacion",
        "type": "text"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      },
      "concepto": {
        "column": "concepto",
        "type": "text"
      },
      "__key": {
        "column": "id",
        "type": "text"
      },
      "clienteId": {
        "column": "cliente_id",
        "type": "text"
      },
      "__position": {
        "column": "orden",
        "type": "integer"
      },
      "numero": {
        "column": "numero",
        "type": "integer",
        "nullable": true
      }
    },
    "omit": [],
    "read": [
      "cuentascorrientes",
      "caja",
      "clientes",
      "reportes"
    ],
    "write": [
      "ctaCtePago",
      "ctaCteCompensar",
      "devolucion",
      "cajaPos",
      "cajaPedidos",
      "pedidoCobrar"
    ],
    "scope": null,
    "kind": "accounts"
  },
  {
    "path": "cajas",
    "table": "cajas",
    "key": "__key",
    "columns": {
      "abierta": {
        "column": "abierta",
        "type": "boolean"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      },
      "fechaApertura": {
        "column": "fecha_apertura",
        "type": "date"
      },
      "horaApertura": {
        "column": "hora_apertura",
        "type": "text"
      },
      "montoInicial": {
        "column": "monto_inicial",
        "type": "numeric"
      },
      "turno": {
        "column": "turno",
        "type": "text"
      },
      "__key": {
        "column": "id",
        "type": "text"
      },
      "canal": {
        "column": "canal",
        "type": "text"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      }
    },
    "omit": [
      "movimientos",
      "movimientos"
    ],
    "read": [
      "caja",
      "cajadiaria"
    ],
    "write": [
      "cajaPos",
      "cajaPedidos"
    ],
    "scope": "sucursal",
    "kind": "cash"
  },
  {
    "path": "cajas.movimientos",
    "table": "caja_movimientos",
    "key": "__key",
    "columns": {
      "tipo": {
        "column": "tipo",
        "type": "text"
      },
      "descripcion": {
        "column": "descripcion",
        "type": "text"
      },
      "monto": {
        "column": "monto",
        "type": "numeric"
      },
      "hora": {
        "column": "hora",
        "type": "text"
      },
      "medioPago": {
        "column": "medio_pago",
        "type": "text"
      },
      "__key": {
        "column": "id",
        "type": "text"
      },
      "__parent": {
        "column": "caja_id",
        "type": "text"
      },
      "__position": {
        "column": "orden",
        "type": "integer"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      }
    },
    "omit": [],
    "read": [
      "caja",
      "cajadiaria"
    ],
    "write": [
      "cajaPos",
      "cajaPedidos"
    ],
    "scope": null,
    "kind": "child",
    "parent": "cajas",
    "parentPath": "cajas",
    "childProp": "movimientos"
  },
  {
    "path": "cierresCaja",
    "table": "cierres_caja",
    "key": "id",
    "columns": {
      "fecha": {
        "column": "fecha",
        "type": "date"
      },
      "usuario": {
        "column": "usuario",
        "type": "text"
      },
      "montoInicial": {
        "column": "monto_inicial",
        "type": "numeric"
      },
      "esperado": {
        "column": "esperado",
        "type": "numeric"
      },
      "contado": {
        "column": "contado",
        "type": "numeric"
      },
      "diferencia": {
        "column": "diferencia",
        "type": "numeric"
      },
      "id": {
        "column": "id",
        "type": "text"
      },
      "turno": {
        "column": "turno",
        "type": "text"
      },
      "fondoSiguiente": {
        "column": "fondo_siguiente",
        "type": "numeric"
      },
      "otrosMedios": {
        "column": "otros_medios",
        "type": "jsonb"
      },
      "estado": {
        "column": "estado",
        "type": "text"
      },
      "controladoPor": {
        "column": "controlado_por",
        "type": "text"
      },
      "fechaControl": {
        "column": "fecha_control",
        "type": "date"
      },
      "recontado": {
        "column": "recontado",
        "type": "numeric"
      },
      "canal": {
        "column": "canal",
        "type": "text"
      },
      "sucursal": {
        "column": "sucursal",
        "type": "text"
      }
    },
    "omit": [],
    "read": [
      "cajadiaria",
      "caja"
    ],
    "write": [
      "cajaPos",
      "cajaPedidos",
      "cierreFinalCaja"
    ],
    "scope": "sucursal",
    "kind": "closings"
  }
] as const;
