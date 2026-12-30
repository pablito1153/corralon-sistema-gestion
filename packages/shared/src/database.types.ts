export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      acopio_materiales: {
        Row: {
          acopio_id: string
          codigo: string | null
          comprado: number | null
          created_at: string
          created_by: string | null
          id: string
          metadata: Json
          nombre: string | null
          orden: number | null
          retirado: number | null
          row_revision: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          acopio_id: string
          codigo?: string | null
          comprado?: number | null
          created_at?: string
          created_by?: string | null
          id: string
          metadata?: Json
          nombre?: string | null
          orden?: number | null
          retirado?: number | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          acopio_id?: string
          codigo?: string | null
          comprado?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: Json
          nombre?: string | null
          orden?: number | null
          retirado?: number | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "acopio_materiales_acopio_id_fkey"
            columns: ["acopio_id"]
            isOneToOne: false
            referencedRelation: "acopios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acopio_materiales_codigo_fkey"
            columns: ["codigo"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["codigo"]
          },
        ]
      }
      acopio_pagos: {
        Row: {
          acopio_id: string
          created_at: string
          created_by: string | null
          fecha: string | null
          id: string
          medio: string | null
          metadata: Json
          monto: number | null
          orden: number | null
          row_revision: number
          tipo: string | null
          updated_at: string
          updated_by: string | null
          usuario: string | null
        }
        Insert: {
          acopio_id: string
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          id: string
          medio?: string | null
          metadata?: Json
          monto?: number | null
          orden?: number | null
          row_revision?: number
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Update: {
          acopio_id?: string
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          id?: string
          medio?: string | null
          metadata?: Json
          monto?: number | null
          orden?: number | null
          row_revision?: number
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "acopio_pagos_acopio_id_fkey"
            columns: ["acopio_id"]
            isOneToOne: false
            referencedRelation: "acopios"
            referencedColumns: ["id"]
          },
        ]
      }
      acopios: {
        Row: {
          cliente_id: string
          created_at: string
          created_by: string | null
          fecha: string | null
          historial: Json | null
          id: string
          metadata: Json
          orden: number
          pedido_numero: number | null
          pedido_venta_numero: number | null
          row_revision: number
          sucursal: string
          total_venta: number | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          cliente_id: string
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          historial?: Json | null
          id: string
          metadata?: Json
          orden?: number
          pedido_numero?: number | null
          pedido_venta_numero?: number | null
          row_revision?: number
          sucursal: string
          total_venta?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cliente_id?: string
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          historial?: Json | null
          id?: string
          metadata?: Json
          orden?: number
          pedido_numero?: number | null
          pedido_venta_numero?: number | null
          row_revision?: number
          sucursal?: string
          total_venta?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "acopios_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acopios_pedido_numero_fkey"
            columns: ["pedido_numero"]
            isOneToOne: false
            referencedRelation: "ventas"
            referencedColumns: ["numero"]
          },
          {
            foreignKeyName: "acopios_pedido_venta_numero_fkey"
            columns: ["pedido_venta_numero"]
            isOneToOne: false
            referencedRelation: "pedidos_venta"
            referencedColumns: ["numero"]
          },
          {
            foreignKeyName: "acopios_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      adelantos_chofer: {
        Row: {
          created_at: string
          created_by: string | null
          descontado: string | null
          empleado_id: string | null
          fecha: string | null
          id: string
          metadata: Json
          monto: number | null
          observacion: string | null
          orden: number
          row_revision: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          descontado?: string | null
          empleado_id?: string | null
          fecha?: string | null
          id: string
          metadata?: Json
          monto?: number | null
          observacion?: string | null
          orden?: number
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          descontado?: string | null
          empleado_id?: string | null
          fecha?: string | null
          id?: string
          metadata?: Json
          monto?: number | null
          observacion?: string | null
          orden?: number
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "adelantos_chofer_empleado_id_fkey"
            columns: ["empleado_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
        ]
      }
      adelantos_sueldo: {
        Row: {
          created_at: string
          created_by: string | null
          empleado_id: string | null
          fecha: string | null
          id: string
          metadata: Json
          monto: number | null
          observacion: string | null
          orden: number
          row_revision: number
          updated_at: string
          updated_by: string | null
          usuario: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          empleado_id?: string | null
          fecha?: string | null
          id: string
          metadata?: Json
          monto?: number | null
          observacion?: string | null
          orden?: number
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          empleado_id?: string | null
          fecha?: string | null
          id?: string
          metadata?: Json
          monto?: number | null
          observacion?: string | null
          orden?: number
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "adelantos_sueldo_empleado_id_fkey"
            columns: ["empleado_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
        ]
      }
      asistencias: {
        Row: {
          created_at: string
          created_by: string | null
          empleado_id: string | null
          fecha: string | null
          id: string
          ingreso: string | null
          metadata: Json
          orden: number
          row_revision: number
          salida: string | null
          turno: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          empleado_id?: string | null
          fecha?: string | null
          id: string
          ingreso?: string | null
          metadata?: Json
          orden?: number
          row_revision?: number
          salida?: string | null
          turno?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          empleado_id?: string | null
          fecha?: string | null
          id?: string
          ingreso?: string | null
          metadata?: Json
          orden?: number
          row_revision?: number
          salida?: string | null
          turno?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "asistencias_empleado_id_fkey"
            columns: ["empleado_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
        ]
      }
      auditoria: {
        Row: {
          antes: Json | null
          created_at: string
          despues: Json | null
          id: number
          operacion: string
          registro: string
          tabla: string
          usuario_id: string | null
        }
        Insert: {
          antes?: Json | null
          created_at?: string
          despues?: Json | null
          id?: never
          operacion: string
          registro: string
          tabla: string
          usuario_id?: string | null
        }
        Update: {
          antes?: Json | null
          created_at?: string
          despues?: Json | null
          id?: never
          operacion?: string
          registro?: string
          tabla?: string
          usuario_id?: string | null
        }
        Relationships: []
      }
      business_members: {
        Row: {
          created_at: string
          role: string
          user_id: string
        }
        Insert: {
          created_at?: string
          role: string
          user_id: string
        }
        Update: {
          created_at?: string
          role?: string
          user_id?: string
        }
        Relationships: []
      }
      business_owner_invites: {
        Row: {
          consumed_by: string | null
          created_at: string
          email: string
        }
        Insert: {
          consumed_by?: string | null
          created_at?: string
          email: string
        }
        Update: {
          consumed_by?: string | null
          created_at?: string
          email?: string
        }
        Relationships: []
      }
      business_revision: {
        Row: {
          id: boolean
          revision: number
          updated_at: string
        }
        Insert: {
          id?: boolean
          revision?: number
          updated_at?: string
        }
        Update: {
          id?: boolean
          revision?: number
          updated_at?: string
        }
        Relationships: []
      }
      caja_movimientos: {
        Row: {
          caja_id: string
          created_at: string
          created_by: string | null
          descripcion: string | null
          hora: string | null
          id: string
          medio_pago: string | null
          metadata: Json
          monto: number | null
          orden: number | null
          row_revision: number
          tipo: string | null
          updated_at: string
          updated_by: string | null
          usuario: string | null
        }
        Insert: {
          caja_id: string
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          hora?: string | null
          id: string
          medio_pago?: string | null
          metadata?: Json
          monto?: number | null
          orden?: number | null
          row_revision?: number
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Update: {
          caja_id?: string
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          hora?: string | null
          id?: string
          medio_pago?: string | null
          metadata?: Json
          monto?: number | null
          orden?: number | null
          row_revision?: number
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "caja_movimientos_caja_id_fkey"
            columns: ["caja_id"]
            isOneToOne: false
            referencedRelation: "cajas"
            referencedColumns: ["id"]
          },
        ]
      }
      cajas: {
        Row: {
          abierta: boolean | null
          canal: string
          created_at: string
          created_by: string | null
          fecha_apertura: string | null
          hora_apertura: string | null
          id: string
          metadata: Json
          monto_inicial: number | null
          orden: number
          row_revision: number
          sucursal: string
          turno: string | null
          updated_at: string
          updated_by: string | null
          usuario: string | null
        }
        Insert: {
          abierta?: boolean | null
          canal: string
          created_at?: string
          created_by?: string | null
          fecha_apertura?: string | null
          hora_apertura?: string | null
          id: string
          metadata?: Json
          monto_inicial?: number | null
          orden?: number
          row_revision?: number
          sucursal: string
          turno?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Update: {
          abierta?: boolean | null
          canal?: string
          created_at?: string
          created_by?: string | null
          fecha_apertura?: string | null
          hora_apertura?: string | null
          id?: string
          metadata?: Json
          monto_inicial?: number | null
          orden?: number
          row_revision?: number
          sucursal?: string
          turno?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cajas_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_branches: {
        Row: {
          activa: boolean
          direccion: string
          id: string
          localidad: string
          nombre: string
          telefono: string
        }
        Insert: {
          activa?: boolean
          direccion?: string
          id: string
          localidad?: string
          nombre: string
          telefono?: string
        }
        Update: {
          activa?: boolean
          direccion?: string
          id?: string
          localidad?: string
          nombre?: string
          telefono?: string
        }
        Relationships: []
      }
      catalog_business: {
        Row: {
          calculadoras: Json
          direccion: string
          email: string
          horarios: Json
          id: string
          nombre: string
          telefono: string
          whatsapp: string
        }
        Insert: {
          calculadoras?: Json
          direccion?: string
          email?: string
          horarios?: Json
          id: string
          nombre: string
          telefono?: string
          whatsapp?: string
        }
        Update: {
          calculadoras?: Json
          direccion?: string
          email?: string
          horarios?: Json
          id?: string
          nombre?: string
          telefono?: string
          whatsapp?: string
        }
        Relationships: []
      }
      catalog_categories: {
        Row: {
          icono: string
          id: string
          nombre: string
          orden: number
        }
        Insert: {
          icono?: string
          id: string
          nombre: string
          orden?: number
        }
        Update: {
          icono?: string
          id?: string
          nombre?: string
          orden?: number
        }
        Relationships: []
      }
      catalog_inquiries: {
        Row: {
          cantidad: string
          created_at: string
          email: string
          estado: string
          id: string
          mensaje: string
          nombre: string
          origen: string
          producto_codigo: string | null
          telefono: string
        }
        Insert: {
          cantidad?: string
          created_at?: string
          email?: string
          estado?: string
          id?: string
          mensaje: string
          nombre: string
          origen: string
          producto_codigo?: string | null
          telefono?: string
        }
        Update: {
          cantidad?: string
          created_at?: string
          email?: string
          estado?: string
          id?: string
          mensaje?: string
          nombre?: string
          origen?: string
          producto_codigo?: string | null
          telefono?: string
        }
        Relationships: []
      }
      catalog_products: {
        Row: {
          categoria: string
          codigo: string
          descripcion: string
          destacado: boolean
          disponibilidad: string
          imagen: string
          nombre: string
          observaciones: string
          presentacion: string
          tiempo_entrega: string
          unidad: string
          updated_at: string
          usos: string
          visible: boolean
        }
        Insert: {
          categoria: string
          codigo: string
          descripcion?: string
          destacado?: boolean
          disponibilidad?: string
          imagen?: string
          nombre: string
          observaciones?: string
          presentacion?: string
          tiempo_entrega?: string
          unidad?: string
          updated_at?: string
          usos?: string
          visible?: boolean
        }
        Update: {
          categoria?: string
          codigo?: string
          descripcion?: string
          destacado?: boolean
          disponibilidad?: string
          imagen?: string
          nombre?: string
          observaciones?: string
          presentacion?: string
          tiempo_entrega?: string
          unidad?: string
          updated_at?: string
          usos?: string
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "catalog_products_categoria_fkey"
            columns: ["categoria"]
            isOneToOne: false
            referencedRelation: "catalog_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      categorias: {
        Row: {
          "0": string | null
          "1": string | null
          "10": string | null
          "11": string | null
          "12": string | null
          "13": string | null
          "14": string | null
          "15": string | null
          "16": string | null
          "17": string | null
          "18": string | null
          "19": string | null
          "2": string | null
          "3": string | null
          "4": string | null
          "5": string | null
          "6": string | null
          "7": string | null
          "8": string | null
          "9": string | null
          created_at: string
          created_by: string | null
          metadata: Json
          nombre: string
          orden: number
          row_revision: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          "0"?: string | null
          "1"?: string | null
          "10"?: string | null
          "11"?: string | null
          "12"?: string | null
          "13"?: string | null
          "14"?: string | null
          "15"?: string | null
          "16"?: string | null
          "17"?: string | null
          "18"?: string | null
          "19"?: string | null
          "2"?: string | null
          "3"?: string | null
          "4"?: string | null
          "5"?: string | null
          "6"?: string | null
          "7"?: string | null
          "8"?: string | null
          "9"?: string | null
          created_at?: string
          created_by?: string | null
          metadata?: Json
          nombre: string
          orden?: number
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          "0"?: string | null
          "1"?: string | null
          "10"?: string | null
          "11"?: string | null
          "12"?: string | null
          "13"?: string | null
          "14"?: string | null
          "15"?: string | null
          "16"?: string | null
          "17"?: string | null
          "18"?: string | null
          "19"?: string | null
          "2"?: string | null
          "3"?: string | null
          "4"?: string | null
          "5"?: string | null
          "6"?: string | null
          "7"?: string | null
          "8"?: string | null
          "9"?: string | null
          created_at?: string
          created_by?: string | null
          metadata?: Json
          nombre?: string
          orden?: number
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      cheques: {
        Row: {
          banco: string | null
          cliente_id: string | null
          created_at: string
          created_by: string | null
          cuit: string | null
          endosado_a: string | null
          estado: string | null
          fecha_cobro: string | null
          fecha_emision: string | null
          fecha_ingreso: string | null
          historial: Json | null
          id: string
          librador: string | null
          metadata: Json
          monto: number | null
          numero: string | null
          orden: number
          origen: string | null
          proveedor_id: string | null
          row_revision: number
          sucursal: string | null
          tipo: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          banco?: string | null
          cliente_id?: string | null
          created_at?: string
          created_by?: string | null
          cuit?: string | null
          endosado_a?: string | null
          estado?: string | null
          fecha_cobro?: string | null
          fecha_emision?: string | null
          fecha_ingreso?: string | null
          historial?: Json | null
          id: string
          librador?: string | null
          metadata?: Json
          monto?: number | null
          numero?: string | null
          orden?: number
          origen?: string | null
          proveedor_id?: string | null
          row_revision?: number
          sucursal?: string | null
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          banco?: string | null
          cliente_id?: string | null
          created_at?: string
          created_by?: string | null
          cuit?: string | null
          endosado_a?: string | null
          estado?: string | null
          fecha_cobro?: string | null
          fecha_emision?: string | null
          fecha_ingreso?: string | null
          historial?: Json | null
          id?: string
          librador?: string | null
          metadata?: Json
          monto?: number | null
          numero?: string | null
          orden?: number
          origen?: string | null
          proveedor_id?: string | null
          row_revision?: number
          sucursal?: string | null
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cheques_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cheques_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cheques_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      cierres_caja: {
        Row: {
          canal: string
          contado: number | null
          controlado_por: string | null
          created_at: string
          created_by: string | null
          diferencia: number | null
          esperado: number | null
          estado: string | null
          fecha: string | null
          fecha_control: string | null
          fondo_siguiente: number | null
          id: string
          metadata: Json
          monto_inicial: number | null
          orden: number
          otros_medios: Json | null
          recontado: number | null
          row_revision: number
          sucursal: string
          turno: string | null
          updated_at: string
          updated_by: string | null
          usuario: string | null
        }
        Insert: {
          canal: string
          contado?: number | null
          controlado_por?: string | null
          created_at?: string
          created_by?: string | null
          diferencia?: number | null
          esperado?: number | null
          estado?: string | null
          fecha?: string | null
          fecha_control?: string | null
          fondo_siguiente?: number | null
          id: string
          metadata?: Json
          monto_inicial?: number | null
          orden?: number
          otros_medios?: Json | null
          recontado?: number | null
          row_revision?: number
          sucursal: string
          turno?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Update: {
          canal?: string
          contado?: number | null
          controlado_por?: string | null
          created_at?: string
          created_by?: string | null
          diferencia?: number | null
          esperado?: number | null
          estado?: string | null
          fecha?: string | null
          fecha_control?: string | null
          fondo_siguiente?: number | null
          id?: string
          metadata?: Json
          monto_inicial?: number | null
          orden?: number
          otros_medios?: Json | null
          recontado?: number | null
          row_revision?: number
          sucursal?: string
          turno?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cierres_caja_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      clientes: {
        Row: {
          created_at: string
          created_by: string | null
          direccion: string | null
          dni: string | null
          email: string | null
          id: string
          limite_credito: number | null
          localidad: string | null
          metadata: Json
          nombre: string | null
          orden: number
          row_revision: number
          telefono: string | null
          ubicacion: string | null
          updated_at: string
          updated_by: string | null
          zona_id: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          direccion?: string | null
          dni?: string | null
          email?: string | null
          id: string
          limite_credito?: number | null
          localidad?: string | null
          metadata?: Json
          nombre?: string | null
          orden?: number
          row_revision?: number
          telefono?: string | null
          ubicacion?: string | null
          updated_at?: string
          updated_by?: string | null
          zona_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          direccion?: string | null
          dni?: string | null
          email?: string | null
          id?: string
          limite_credito?: number | null
          localidad?: string | null
          metadata?: Json
          nombre?: string | null
          orden?: number
          row_revision?: number
          telefono?: string | null
          ubicacion?: string | null
          updated_at?: string
          updated_by?: string | null
          zona_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clientes_zona_id_fkey"
            columns: ["zona_id"]
            isOneToOne: false
            referencedRelation: "zonas_entrega"
            referencedColumns: ["id"]
          },
        ]
      }
      combo_componentes: {
        Row: {
          cantidad: number | null
          codigo: string | null
          combo_id: string
          created_at: string
          created_by: string | null
          id: string
          metadata: Json
          orden: number | null
          row_revision: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          cantidad?: number | null
          codigo?: string | null
          combo_id: string
          created_at?: string
          created_by?: string | null
          id: string
          metadata?: Json
          orden?: number | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cantidad?: number | null
          codigo?: string | null
          combo_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: Json
          orden?: number | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "combo_componentes_codigo_fkey"
            columns: ["codigo"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "combo_componentes_combo_id_fkey"
            columns: ["combo_id"]
            isOneToOne: false
            referencedRelation: "combos"
            referencedColumns: ["id"]
          },
        ]
      }
      combos: {
        Row: {
          created_at: string
          created_by: string | null
          descripcion: string | null
          id: string
          metadata: Json
          nombre: string | null
          orden: number
          precio: number | null
          precio_pedidos: number | null
          publicado: boolean | null
          row_revision: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          id: string
          metadata?: Json
          nombre?: string | null
          orden?: number
          precio?: number | null
          precio_pedidos?: number | null
          publicado?: boolean | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          id?: string
          metadata?: Json
          nombre?: string | null
          orden?: number
          precio?: number | null
          precio_pedidos?: number | null
          publicado?: boolean | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      configuracion_empresa: {
        Row: {
          created_at: string
          created_by: string | null
          cuit: string | null
          descuentos_activos: boolean | null
          direccion_fiscal: string | null
          email: string | null
          empresa: string | null
          flete: Json | null
          horarios: Json | null
          id: string
          medios_pago: Json | null
          metadata: Json
          orden: number
          puestos: Json | null
          row_revision: number
          sena_pct_default: number | null
          tarjetas: Json | null
          telefono: string | null
          transporte: Json | null
          updated_at: string
          updated_by: string | null
          whatsapp_pedidos: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          cuit?: string | null
          descuentos_activos?: boolean | null
          direccion_fiscal?: string | null
          email?: string | null
          empresa?: string | null
          flete?: Json | null
          horarios?: Json | null
          id: string
          medios_pago?: Json | null
          metadata?: Json
          orden?: number
          puestos?: Json | null
          row_revision?: number
          sena_pct_default?: number | null
          tarjetas?: Json | null
          telefono?: string | null
          transporte?: Json | null
          updated_at?: string
          updated_by?: string | null
          whatsapp_pedidos?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          cuit?: string | null
          descuentos_activos?: boolean | null
          direccion_fiscal?: string | null
          email?: string | null
          empresa?: string | null
          flete?: Json | null
          horarios?: Json | null
          id?: string
          medios_pago?: Json | null
          metadata?: Json
          orden?: number
          puestos?: Json | null
          row_revision?: number
          sena_pct_default?: number | null
          tarjetas?: Json | null
          telefono?: string | null
          transporte?: Json | null
          updated_at?: string
          updated_by?: string | null
          whatsapp_pedidos?: string | null
        }
        Relationships: []
      }
      cuenta_corriente_movimientos: {
        Row: {
          cliente_id: string | null
          comprobante: string | null
          concepto: string | null
          created_at: string
          created_by: string | null
          fecha: string | null
          id: string
          metadata: Json
          monto: number | null
          observacion: string | null
          orden: number | null
          row_revision: number
          tipo: string | null
          updated_at: string
          updated_by: string | null
          usuario: string | null
        }
        Insert: {
          cliente_id?: string | null
          comprobante?: string | null
          concepto?: string | null
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          id: string
          metadata?: Json
          monto?: number | null
          observacion?: string | null
          orden?: number | null
          row_revision?: number
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Update: {
          cliente_id?: string | null
          comprobante?: string | null
          concepto?: string | null
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          id?: string
          metadata?: Json
          monto?: number | null
          observacion?: string | null
          orden?: number | null
          row_revision?: number
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cuenta_corriente_movimientos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
        ]
      }
      descuentos_cantidad: {
        Row: {
          created_at: string
          created_by: string | null
          desde: number
          margen_pct: number | null
          metadata: Json
          orden: number
          row_revision: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          desde: number
          margen_pct?: number | null
          metadata?: Json
          orden?: number
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          desde?: number
          margen_pct?: number | null
          metadata?: Json
          orden?: number
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      empleados: {
        Row: {
          activo: boolean | null
          cnrt: Json | null
          created_at: string
          created_by: string | null
          id: string
          licencia: Json | null
          metadata: Json
          nombre: string | null
          orden: number
          puesto: string | null
          row_revision: number
          sucursal: string | null
          telefono: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          activo?: boolean | null
          cnrt?: Json | null
          created_at?: string
          created_by?: string | null
          id: string
          licencia?: Json | null
          metadata?: Json
          nombre?: string | null
          orden?: number
          puesto?: string | null
          row_revision?: number
          sucursal?: string | null
          telefono?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          activo?: boolean | null
          cnrt?: Json | null
          created_at?: string
          created_by?: string | null
          id?: string
          licencia?: Json | null
          metadata?: Json
          nombre?: string | null
          orden?: number
          puesto?: string | null
          row_revision?: number
          sucursal?: string | null
          telefono?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "empleados_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      entrega_items: {
        Row: {
          cantidad: number | null
          codigo: string | null
          costo: number | null
          created_at: string
          created_by: string | null
          entrega_id: string
          id: string
          metadata: Json
          nombre: string | null
          orden: number | null
          precio: number | null
          row_revision: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          cantidad?: number | null
          codigo?: string | null
          costo?: number | null
          created_at?: string
          created_by?: string | null
          entrega_id: string
          id: string
          metadata?: Json
          nombre?: string | null
          orden?: number | null
          precio?: number | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cantidad?: number | null
          codigo?: string | null
          costo?: number | null
          created_at?: string
          created_by?: string | null
          entrega_id?: string
          id?: string
          metadata?: Json
          nombre?: string | null
          orden?: number | null
          precio?: number | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "entrega_items_codigo_fkey"
            columns: ["codigo"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "entrega_items_entrega_id_fkey"
            columns: ["entrega_id"]
            isOneToOne: false
            referencedRelation: "entregas"
            referencedColumns: ["id"]
          },
        ]
      }
      entregas: {
        Row: {
          acopio_id: string | null
          cliente_id: string | null
          created_at: string
          created_by: string | null
          direccion: string | null
          estado: string | null
          fecha_prevista: string | null
          historial: Json | null
          id: string
          localidad: string | null
          metadata: Json
          observaciones: string | null
          orden: number
          pedido_numero: number | null
          pedido_venta_numero: number | null
          row_revision: number
          sucursal: string | null
          telefono: string | null
          updated_at: string
          updated_by: string | null
          zona_id: string | null
        }
        Insert: {
          acopio_id?: string | null
          cliente_id?: string | null
          created_at?: string
          created_by?: string | null
          direccion?: string | null
          estado?: string | null
          fecha_prevista?: string | null
          historial?: Json | null
          id: string
          localidad?: string | null
          metadata?: Json
          observaciones?: string | null
          orden?: number
          pedido_numero?: number | null
          pedido_venta_numero?: number | null
          row_revision?: number
          sucursal?: string | null
          telefono?: string | null
          updated_at?: string
          updated_by?: string | null
          zona_id?: string | null
        }
        Update: {
          acopio_id?: string | null
          cliente_id?: string | null
          created_at?: string
          created_by?: string | null
          direccion?: string | null
          estado?: string | null
          fecha_prevista?: string | null
          historial?: Json | null
          id?: string
          localidad?: string | null
          metadata?: Json
          observaciones?: string | null
          orden?: number
          pedido_numero?: number | null
          pedido_venta_numero?: number | null
          row_revision?: number
          sucursal?: string | null
          telefono?: string | null
          updated_at?: string
          updated_by?: string | null
          zona_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "entregas_acopio_id_fkey"
            columns: ["acopio_id"]
            isOneToOne: false
            referencedRelation: "acopios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entregas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entregas_pedido_numero_fkey"
            columns: ["pedido_numero"]
            isOneToOne: false
            referencedRelation: "ventas"
            referencedColumns: ["numero"]
          },
          {
            foreignKeyName: "entregas_pedido_venta_numero_fkey"
            columns: ["pedido_venta_numero"]
            isOneToOne: false
            referencedRelation: "pedidos_venta"
            referencedColumns: ["numero"]
          },
          {
            foreignKeyName: "entregas_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entregas_zona_id_fkey"
            columns: ["zona_id"]
            isOneToOne: false
            referencedRelation: "zonas_entrega"
            referencedColumns: ["id"]
          },
        ]
      }
      fletes: {
        Row: {
          chofer_id: string | null
          created_at: string
          created_by: string | null
          cuit_empresa: string | null
          detalle: string | null
          egresos: Json | null
          empresa: string | null
          factura: Json | null
          fecha: string | null
          id: string
          litros: number | null
          metadata: Json
          neto_tn: number | null
          numero: number | null
          orden: number
          pagado_chofer: string | null
          row_revision: number
          tara_tn: number | null
          tarifa: number | null
          tramos: Json | null
          updated_at: string
          updated_by: string | null
          vehiculo_id: string | null
        }
        Insert: {
          chofer_id?: string | null
          created_at?: string
          created_by?: string | null
          cuit_empresa?: string | null
          detalle?: string | null
          egresos?: Json | null
          empresa?: string | null
          factura?: Json | null
          fecha?: string | null
          id: string
          litros?: number | null
          metadata?: Json
          neto_tn?: number | null
          numero?: number | null
          orden?: number
          pagado_chofer?: string | null
          row_revision?: number
          tara_tn?: number | null
          tarifa?: number | null
          tramos?: Json | null
          updated_at?: string
          updated_by?: string | null
          vehiculo_id?: string | null
        }
        Update: {
          chofer_id?: string | null
          created_at?: string
          created_by?: string | null
          cuit_empresa?: string | null
          detalle?: string | null
          egresos?: Json | null
          empresa?: string | null
          factura?: Json | null
          fecha?: string | null
          id?: string
          litros?: number | null
          metadata?: Json
          neto_tn?: number | null
          numero?: number | null
          orden?: number
          pagado_chofer?: string | null
          row_revision?: number
          tara_tn?: number | null
          tarifa?: number | null
          tramos?: Json | null
          updated_at?: string
          updated_by?: string | null
          vehiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fletes_chofer_id_fkey"
            columns: ["chofer_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fletes_vehiculo_id_fkey"
            columns: ["vehiculo_id"]
            isOneToOne: false
            referencedRelation: "vehiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      historial_precios: {
        Row: {
          categoria: string | null
          created_at: string
          created_by: string | null
          fecha: string | null
          id: string
          metadata: Json
          orden: number
          pct: number | null
          productos: number | null
          proveedor_id: string | null
          row_revision: number
          updated_at: string
          updated_by: string | null
          usuario: string | null
        }
        Insert: {
          categoria?: string | null
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          id: string
          metadata?: Json
          orden?: number
          pct?: number | null
          productos?: number | null
          proveedor_id?: string | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Update: {
          categoria?: string | null
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          id?: string
          metadata?: Json
          orden?: number
          pct?: number | null
          productos?: number | null
          proveedor_id?: string | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "historial_precios_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
        ]
      }
      hoja_reparto_entregas: {
        Row: {
          created_at: string
          created_by: string | null
          entrega_id: string
          hoja_reparto_id: string
          id: string
          metadata: Json
          orden: number
          row_revision: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          entrega_id: string
          hoja_reparto_id: string
          id: string
          metadata?: Json
          orden?: number
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          entrega_id?: string
          hoja_reparto_id?: string
          id?: string
          metadata?: Json
          orden?: number
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hoja_reparto_entregas_entrega_id_fkey"
            columns: ["entrega_id"]
            isOneToOne: false
            referencedRelation: "entregas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hoja_reparto_entregas_hoja_reparto_id_fkey"
            columns: ["hoja_reparto_id"]
            isOneToOne: false
            referencedRelation: "hojas_reparto"
            referencedColumns: ["id"]
          },
        ]
      }
      hojas_reparto: {
        Row: {
          chofer_id: string | null
          created_at: string
          created_by: string | null
          entregas: Json | null
          estado: string | null
          fecha: string | null
          historial: Json | null
          id: string
          metadata: Json
          numero: number | null
          observaciones: string | null
          orden: number
          row_revision: number
          sucursal: string | null
          updated_at: string
          updated_by: string | null
          usuario: string | null
          vehiculo_id: string | null
          zona_id: string | null
        }
        Insert: {
          chofer_id?: string | null
          created_at?: string
          created_by?: string | null
          entregas?: Json | null
          estado?: string | null
          fecha?: string | null
          historial?: Json | null
          id: string
          metadata?: Json
          numero?: number | null
          observaciones?: string | null
          orden?: number
          row_revision?: number
          sucursal?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
          vehiculo_id?: string | null
          zona_id?: string | null
        }
        Update: {
          chofer_id?: string | null
          created_at?: string
          created_by?: string | null
          entregas?: Json | null
          estado?: string | null
          fecha?: string | null
          historial?: Json | null
          id?: string
          metadata?: Json
          numero?: number | null
          observaciones?: string | null
          orden?: number
          row_revision?: number
          sucursal?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
          vehiculo_id?: string | null
          zona_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hojas_reparto_chofer_id_fkey"
            columns: ["chofer_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hojas_reparto_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hojas_reparto_vehiculo_id_fkey"
            columns: ["vehiculo_id"]
            isOneToOne: false
            referencedRelation: "vehiculos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hojas_reparto_zona_id_fkey"
            columns: ["zona_id"]
            isOneToOne: false
            referencedRelation: "zonas_entrega"
            referencedColumns: ["id"]
          },
        ]
      }
      intercambios_stock: {
        Row: {
          cantidad: number | null
          codigo: string | null
          created_at: string
          created_by: string | null
          destino: string
          estado: string | null
          fecha: string | null
          historial: Json | null
          hora: string | null
          id: string
          metadata: Json
          motivo: string | null
          nombre: string | null
          numero: number | null
          orden: number
          origen: string
          row_revision: number
          solicitado_por: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          cantidad?: number | null
          codigo?: string | null
          created_at?: string
          created_by?: string | null
          destino: string
          estado?: string | null
          fecha?: string | null
          historial?: Json | null
          hora?: string | null
          id: string
          metadata?: Json
          motivo?: string | null
          nombre?: string | null
          numero?: number | null
          orden?: number
          origen: string
          row_revision?: number
          solicitado_por?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cantidad?: number | null
          codigo?: string | null
          created_at?: string
          created_by?: string | null
          destino?: string
          estado?: string | null
          fecha?: string | null
          historial?: Json | null
          hora?: string | null
          id?: string
          metadata?: Json
          motivo?: string | null
          nombre?: string | null
          numero?: number | null
          orden?: number
          origen?: string
          row_revision?: number
          solicitado_por?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "intercambios_stock_codigo_fkey"
            columns: ["codigo"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "intercambios_stock_destino_fkey"
            columns: ["destino"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "intercambios_stock_origen_fkey"
            columns: ["origen"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      liquidaciones_sueldo: {
        Row: {
          adelantos: number | null
          bruto: number | null
          created_at: string
          created_by: string | null
          desde: string | null
          detalle: Json | null
          empleado_id: string | null
          fecha: string | null
          hasta: string | null
          id: string
          jornadas: number | null
          metadata: Json
          neto: number | null
          orden: number
          row_revision: number
          semana_desde: string | null
          semana_hasta: string | null
          updated_at: string
          updated_by: string | null
          usuario: string | null
        }
        Insert: {
          adelantos?: number | null
          bruto?: number | null
          created_at?: string
          created_by?: string | null
          desde?: string | null
          detalle?: Json | null
          empleado_id?: string | null
          fecha?: string | null
          hasta?: string | null
          id: string
          jornadas?: number | null
          metadata?: Json
          neto?: number | null
          orden?: number
          row_revision?: number
          semana_desde?: string | null
          semana_hasta?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Update: {
          adelantos?: number | null
          bruto?: number | null
          created_at?: string
          created_by?: string | null
          desde?: string | null
          detalle?: Json | null
          empleado_id?: string | null
          fecha?: string | null
          hasta?: string | null
          id?: string
          jornadas?: number | null
          metadata?: Json
          neto?: number | null
          orden?: number
          row_revision?: number
          semana_desde?: string | null
          semana_hasta?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "liquidaciones_sueldo_empleado_id_fkey"
            columns: ["empleado_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
        ]
      }
      listas_precios: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          margen_pct: number | null
          metadata: Json
          nombre: string | null
          orden: number
          overrides: Json | null
          row_revision: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id: string
          margen_pct?: number | null
          metadata?: Json
          nombre?: string | null
          orden?: number
          overrides?: Json | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          margen_pct?: number | null
          metadata?: Json
          nombre?: string | null
          orden?: number
          overrides?: Json | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      movimientos_caja: {
        Row: {
          acreditacion: string | null
          canal: string | null
          created_at: string
          created_by: string | null
          cupon: string | null
          fecha: string | null
          hora: string | null
          id: string
          medio_pago: string | null
          metadata: Json
          monto: number | null
          orden: number
          pedido_numero: number | null
          pedido_venta_numero: number | null
          plan_id: string | null
          recargo: number | null
          referencia: string | null
          row_revision: number
          sucursal: string | null
          tipo: string | null
          updated_at: string
          updated_by: string | null
          usuario: string | null
        }
        Insert: {
          acreditacion?: string | null
          canal?: string | null
          created_at?: string
          created_by?: string | null
          cupon?: string | null
          fecha?: string | null
          hora?: string | null
          id: string
          medio_pago?: string | null
          metadata?: Json
          monto?: number | null
          orden?: number
          pedido_numero?: number | null
          pedido_venta_numero?: number | null
          plan_id?: string | null
          recargo?: number | null
          referencia?: string | null
          row_revision?: number
          sucursal?: string | null
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Update: {
          acreditacion?: string | null
          canal?: string | null
          created_at?: string
          created_by?: string | null
          cupon?: string | null
          fecha?: string | null
          hora?: string | null
          id?: string
          medio_pago?: string | null
          metadata?: Json
          monto?: number | null
          orden?: number
          pedido_numero?: number | null
          pedido_venta_numero?: number | null
          plan_id?: string | null
          recargo?: number | null
          referencia?: string | null
          row_revision?: number
          sucursal?: string | null
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "movimientos_caja_pedido_numero_fkey"
            columns: ["pedido_numero"]
            isOneToOne: false
            referencedRelation: "ventas"
            referencedColumns: ["numero"]
          },
          {
            foreignKeyName: "movimientos_caja_pedido_venta_numero_fkey"
            columns: ["pedido_venta_numero"]
            isOneToOne: false
            referencedRelation: "pedidos_venta"
            referencedColumns: ["numero"]
          },
          {
            foreignKeyName: "movimientos_caja_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      movimientos_manuales: {
        Row: {
          caja: string | null
          categoria: string | null
          created_at: string
          created_by: string | null
          descripcion: string | null
          fecha: string | null
          hora: string | null
          id: string
          metadata: Json
          monto: number | null
          orden: number
          row_revision: number
          sucursal: string | null
          tipo: string | null
          updated_at: string
          updated_by: string | null
          usuario: string | null
        }
        Insert: {
          caja?: string | null
          categoria?: string | null
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          fecha?: string | null
          hora?: string | null
          id: string
          metadata?: Json
          monto?: number | null
          orden?: number
          row_revision?: number
          sucursal?: string | null
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Update: {
          caja?: string | null
          categoria?: string | null
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          fecha?: string | null
          hora?: string | null
          id?: string
          metadata?: Json
          monto?: number | null
          orden?: number
          row_revision?: number
          sucursal?: string | null
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "movimientos_manuales_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      movimientos_proveedor: {
        Row: {
          cheque_id: string | null
          comprobante: string | null
          created_at: string
          created_by: string | null
          detalle: string | null
          fecha: string | null
          id: string
          iva: number | null
          medio: string | null
          metadata: Json
          neto: number | null
          oc_id: string | null
          orden: number
          proveedor_id: string | null
          provisoria: boolean | null
          row_revision: number
          tipo: string | null
          total: number | null
          updated_at: string
          updated_by: string | null
          usuario: string | null
          vencimiento: string | null
        }
        Insert: {
          cheque_id?: string | null
          comprobante?: string | null
          created_at?: string
          created_by?: string | null
          detalle?: string | null
          fecha?: string | null
          id: string
          iva?: number | null
          medio?: string | null
          metadata?: Json
          neto?: number | null
          oc_id?: string | null
          orden?: number
          proveedor_id?: string | null
          provisoria?: boolean | null
          row_revision?: number
          tipo?: string | null
          total?: number | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
          vencimiento?: string | null
        }
        Update: {
          cheque_id?: string | null
          comprobante?: string | null
          created_at?: string
          created_by?: string | null
          detalle?: string | null
          fecha?: string | null
          id?: string
          iva?: number | null
          medio?: string | null
          metadata?: Json
          neto?: number | null
          oc_id?: string | null
          orden?: number
          proveedor_id?: string | null
          provisoria?: boolean | null
          row_revision?: number
          tipo?: string | null
          total?: number | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
          vencimiento?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "movimientos_proveedor_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
        ]
      }
      movimientos_stock: {
        Row: {
          cantidad: number | null
          codigo: string
          costo_unit: number | null
          created_at: string
          created_by: string | null
          fecha: string | null
          hora: string | null
          id: string
          metadata: Json
          observacion: string | null
          orden: number
          row_revision: number
          sucursal: string
          tipo: string | null
          updated_at: string
          updated_by: string | null
          usuario: string | null
        }
        Insert: {
          cantidad?: number | null
          codigo: string
          costo_unit?: number | null
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          hora?: string | null
          id: string
          metadata?: Json
          observacion?: string | null
          orden?: number
          row_revision?: number
          sucursal: string
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Update: {
          cantidad?: number | null
          codigo?: string
          costo_unit?: number | null
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          hora?: string | null
          id?: string
          metadata?: Json
          observacion?: string | null
          orden?: number
          row_revision?: number
          sucursal?: string
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "movimientos_stock_codigo_fkey"
            columns: ["codigo"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "movimientos_stock_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      movimientos_transporte: {
        Row: {
          concepto: string | null
          created_at: string
          created_by: string | null
          fecha: string | null
          id: string
          metadata: Json
          monto: number | null
          orden: number
          row_revision: number
          tipo: string | null
          updated_at: string
          updated_by: string | null
          usuario: string | null
        }
        Insert: {
          concepto?: string | null
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          id: string
          metadata?: Json
          monto?: number | null
          orden?: number
          row_revision?: number
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Update: {
          concepto?: string | null
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          id?: string
          metadata?: Json
          monto?: number | null
          orden?: number
          row_revision?: number
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Relationships: []
      }
      nota_credito_items: {
        Row: {
          cantidad: number | null
          codigo: string | null
          created_at: string
          created_by: string | null
          id: string
          metadata: Json
          notas_credit_id: string
          orden: number | null
          precio: number | null
          row_revision: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          cantidad?: number | null
          codigo?: string | null
          created_at?: string
          created_by?: string | null
          id: string
          metadata?: Json
          notas_credit_id: string
          orden?: number | null
          precio?: number | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cantidad?: number | null
          codigo?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: Json
          notas_credit_id?: string
          orden?: number | null
          precio?: number | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nota_credito_items_codigo_fkey"
            columns: ["codigo"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "nota_credito_items_notas_credit_id_fkey"
            columns: ["notas_credit_id"]
            isOneToOne: false
            referencedRelation: "notas_credito"
            referencedColumns: ["id"]
          },
        ]
      }
      notas_credito: {
        Row: {
          cliente_id: string | null
          created_at: string
          created_by: string | null
          fecha: string | null
          id: string
          metadata: Json
          numero: string | null
          observacion: string | null
          orden: number
          pedido_numero: number | null
          row_revision: number
          sucursal: string | null
          total: number | null
          updated_at: string
          updated_by: string | null
          usuario: string | null
        }
        Insert: {
          cliente_id?: string | null
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          id: string
          metadata?: Json
          numero?: string | null
          observacion?: string | null
          orden?: number
          pedido_numero?: number | null
          row_revision?: number
          sucursal?: string | null
          total?: number | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Update: {
          cliente_id?: string | null
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          id?: string
          metadata?: Json
          numero?: string | null
          observacion?: string | null
          orden?: number
          pedido_numero?: number | null
          row_revision?: number
          sucursal?: string | null
          total?: number | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notas_credito_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notas_credito_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      notificaciones: {
        Row: {
          created_at: string
          created_by: string | null
          fecha: string | null
          hora: string | null
          id: string
          leido_por: Json | null
          metadata: Json
          modulo: string | null
          orden: number
          row_revision: number
          sucursales: Json | null
          texto: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          hora?: string | null
          id: string
          leido_por?: Json | null
          metadata?: Json
          modulo?: string | null
          orden?: number
          row_revision?: number
          sucursales?: Json | null
          texto?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          hora?: string | null
          id?: string
          leido_por?: Json | null
          metadata?: Json
          modulo?: string | null
          orden?: number
          row_revision?: number
          sucursales?: Json | null
          texto?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      obras: {
        Row: {
          cliente_id: string | null
          created_at: string
          created_by: string | null
          direccion: string | null
          estado: string | null
          fecha_inicio: string | null
          id: string
          metadata: Json
          nombre: string | null
          orden: number
          row_revision: number
          ubicacion: string | null
          updated_at: string
          updated_by: string | null
          zona_id: string | null
        }
        Insert: {
          cliente_id?: string | null
          created_at?: string
          created_by?: string | null
          direccion?: string | null
          estado?: string | null
          fecha_inicio?: string | null
          id: string
          metadata?: Json
          nombre?: string | null
          orden?: number
          row_revision?: number
          ubicacion?: string | null
          updated_at?: string
          updated_by?: string | null
          zona_id?: string | null
        }
        Update: {
          cliente_id?: string | null
          created_at?: string
          created_by?: string | null
          direccion?: string | null
          estado?: string | null
          fecha_inicio?: string | null
          id?: string
          metadata?: Json
          nombre?: string | null
          orden?: number
          row_revision?: number
          ubicacion?: string | null
          updated_at?: string
          updated_by?: string | null
          zona_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "obras_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "obras_zona_id_fkey"
            columns: ["zona_id"]
            isOneToOne: false
            referencedRelation: "zonas_entrega"
            referencedColumns: ["id"]
          },
        ]
      }
      orden_compra_items: {
        Row: {
          cantidad: number | null
          cantidad_recibida: number | null
          codigo: string | null
          costo_unitario: number | null
          created_at: string
          created_by: string | null
          id: string
          metadata: Json
          nombre: string | null
          orden: number | null
          orden_compra_id: string
          row_revision: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          cantidad?: number | null
          cantidad_recibida?: number | null
          codigo?: string | null
          costo_unitario?: number | null
          created_at?: string
          created_by?: string | null
          id: string
          metadata?: Json
          nombre?: string | null
          orden?: number | null
          orden_compra_id: string
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cantidad?: number | null
          cantidad_recibida?: number | null
          codigo?: string | null
          costo_unitario?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: Json
          nombre?: string | null
          orden?: number | null
          orden_compra_id?: string
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orden_compra_items_codigo_fkey"
            columns: ["codigo"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "orden_compra_items_orden_compra_id_fkey"
            columns: ["orden_compra_id"]
            isOneToOne: false
            referencedRelation: "ordenes_compra"
            referencedColumns: ["id"]
          },
        ]
      }
      ordenes_compra: {
        Row: {
          created_at: string
          created_by: string | null
          estado: string | null
          factura_id: string | null
          fecha: string | null
          id: string
          metadata: Json
          numero: number | null
          observaciones: string | null
          orden: number
          pago: Json | null
          pedido_numero: number | null
          proveedor_id: string
          row_revision: number
          sucursal: string
          updated_at: string
          updated_by: string | null
          usuario: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          estado?: string | null
          factura_id?: string | null
          fecha?: string | null
          id: string
          metadata?: Json
          numero?: number | null
          observaciones?: string | null
          orden?: number
          pago?: Json | null
          pedido_numero?: number | null
          proveedor_id: string
          row_revision?: number
          sucursal: string
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          estado?: string | null
          factura_id?: string | null
          fecha?: string | null
          id?: string
          metadata?: Json
          numero?: number | null
          observaciones?: string | null
          orden?: number
          pago?: Json | null
          pedido_numero?: number | null
          proveedor_id?: string
          row_revision?: number
          sucursal?: string
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ordenes_compra_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordenes_compra_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      pagos_chofer: {
        Row: {
          adelantos: number | null
          bruto: number | null
          created_at: string
          created_by: string | null
          detalle: Json | null
          empleado_id: string | null
          fecha: string | null
          id: string
          metadata: Json
          modalidad: string | null
          neto: number | null
          orden: number
          row_revision: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          adelantos?: number | null
          bruto?: number | null
          created_at?: string
          created_by?: string | null
          detalle?: Json | null
          empleado_id?: string | null
          fecha?: string | null
          id: string
          metadata?: Json
          modalidad?: string | null
          neto?: number | null
          orden?: number
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          adelantos?: number | null
          bruto?: number | null
          created_at?: string
          created_by?: string | null
          detalle?: Json | null
          empleado_id?: string | null
          fecha?: string | null
          id?: string
          metadata?: Json
          modalidad?: string | null
          neto?: number | null
          orden?: number
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pagos_chofer_empleado_id_fkey"
            columns: ["empleado_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
        ]
      }
      pedido_venta_items: {
        Row: {
          cantidad: number | null
          codigo: string | null
          costo: number | null
          created_at: string
          created_by: string | null
          id: string
          metadata: Json
          nombre: string | null
          orden: number | null
          pedido_numero: number
          precio: number | null
          row_revision: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          cantidad?: number | null
          codigo?: string | null
          costo?: number | null
          created_at?: string
          created_by?: string | null
          id: string
          metadata?: Json
          nombre?: string | null
          orden?: number | null
          pedido_numero?: number
          precio?: number | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cantidad?: number | null
          codigo?: string | null
          costo?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: Json
          nombre?: string | null
          orden?: number | null
          pedido_numero?: number
          precio?: number | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pedido_venta_items_codigo_fkey"
            columns: ["codigo"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "pedido_venta_items_pedido_numero_fkey"
            columns: ["pedido_numero"]
            isOneToOne: false
            referencedRelation: "pedidos_venta"
            referencedColumns: ["numero"]
          },
        ]
      }
      pedido_venta_pagos: {
        Row: {
          acreditacion: string | null
          created_at: string
          created_by: string | null
          fecha: string | null
          hora: string | null
          id: string
          legacy_id: string | null
          medio: string | null
          metadata: Json
          monto: number | null
          orden: number | null
          pedido_numero: number
          referencia: string | null
          row_revision: number
          tipo: string | null
          updated_at: string
          updated_by: string | null
          usuario: string | null
        }
        Insert: {
          acreditacion?: string | null
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          hora?: string | null
          id: string
          legacy_id?: string | null
          medio?: string | null
          metadata?: Json
          monto?: number | null
          orden?: number | null
          pedido_numero?: number
          referencia?: string | null
          row_revision?: number
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Update: {
          acreditacion?: string | null
          created_at?: string
          created_by?: string | null
          fecha?: string | null
          hora?: string | null
          id?: string
          legacy_id?: string | null
          medio?: string | null
          metadata?: Json
          monto?: number | null
          orden?: number | null
          pedido_numero?: number
          referencia?: string | null
          row_revision?: number
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pedido_venta_pagos_pedido_numero_fkey"
            columns: ["pedido_numero"]
            isOneToOne: false
            referencedRelation: "pedidos_venta"
            referencedColumns: ["numero"]
          },
        ]
      }
      pedidos_venta: {
        Row: {
          cliente_id: string
          created_at: string
          created_by: string | null
          descuento: number | null
          descuento_pct: number | null
          encargo: Json | null
          entrega: Json | null
          etapa: string | null
          fecha: string | null
          fecha_confirmacion: string | null
          fecha_entregado: string | null
          fecha_llegada_estimada: string | null
          fecha_recibido: string | null
          fecha_vencimiento: string | null
          flete: Json | null
          flete_monto: number | null
          historial: Json | null
          hora: string | null
          metadata: Json
          numero: number
          obra_id: string | null
          observaciones: string | null
          orden: number
          origen: string | null
          row_revision: number
          subtotal: number | null
          sucursal: string
          sucursal_entrega: string | null
          total: number | null
          updated_at: string
          updated_by: string | null
          vendedor: string | null
          vendedor_id: string | null
        }
        Insert: {
          cliente_id: string
          created_at?: string
          created_by?: string | null
          descuento?: number | null
          descuento_pct?: number | null
          encargo?: Json | null
          entrega?: Json | null
          etapa?: string | null
          fecha?: string | null
          fecha_confirmacion?: string | null
          fecha_entregado?: string | null
          fecha_llegada_estimada?: string | null
          fecha_recibido?: string | null
          fecha_vencimiento?: string | null
          flete?: Json | null
          flete_monto?: number | null
          historial?: Json | null
          hora?: string | null
          metadata?: Json
          numero: number
          obra_id?: string | null
          observaciones?: string | null
          orden?: number
          origen?: string | null
          row_revision?: number
          subtotal?: number | null
          sucursal: string
          sucursal_entrega?: string | null
          total?: number | null
          updated_at?: string
          updated_by?: string | null
          vendedor?: string | null
          vendedor_id?: string | null
        }
        Update: {
          cliente_id?: string
          created_at?: string
          created_by?: string | null
          descuento?: number | null
          descuento_pct?: number | null
          encargo?: Json | null
          entrega?: Json | null
          etapa?: string | null
          fecha?: string | null
          fecha_confirmacion?: string | null
          fecha_entregado?: string | null
          fecha_llegada_estimada?: string | null
          fecha_recibido?: string | null
          fecha_vencimiento?: string | null
          flete?: Json | null
          flete_monto?: number | null
          historial?: Json | null
          hora?: string | null
          metadata?: Json
          numero?: number
          obra_id?: string | null
          observaciones?: string | null
          orden?: number
          origen?: string | null
          row_revision?: number
          subtotal?: number | null
          sucursal?: string
          sucursal_entrega?: string | null
          total?: number | null
          updated_at?: string
          updated_by?: string | null
          vendedor?: string | null
          vendedor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_venta_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_venta_obra_id_fkey"
            columns: ["obra_id"]
            isOneToOne: false
            referencedRelation: "obras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_venta_sucursal_entrega_fkey"
            columns: ["sucursal_entrega"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_venta_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_venta_vendedor_id_fkey"
            columns: ["vendedor_id"]
            isOneToOne: false
            referencedRelation: "perfiles"
            referencedColumns: ["id"]
          },
        ]
      }
      perfiles: {
        Row: {
          activo: boolean
          comision_pedidos: number
          comision_pos: number
          created_at: string
          email: string
          id: string
          nombre: string
          rol_id: string
          todas_sucursales: boolean
          updated_at: string
        }
        Insert: {
          activo?: boolean
          comision_pedidos?: number
          comision_pos?: number
          created_at?: string
          email: string
          id: string
          nombre: string
          rol_id: string
          todas_sucursales?: boolean
          updated_at?: string
        }
        Update: {
          activo?: boolean
          comision_pedidos?: number
          comision_pos?: number
          created_at?: string
          email?: string
          id?: string
          nombre?: string
          rol_id?: string
          todas_sucursales?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "perfiles_rol_id_fkey"
            columns: ["rol_id"]
            isOneToOne: false
            referencedRelation: "roles"
            referencedColumns: ["id"]
          },
        ]
      }
      presupuesto_items: {
        Row: {
          cantidad: number | null
          codigo: string | null
          created_at: string
          created_by: string | null
          id: string
          metadata: Json
          nombre: string | null
          orden: number | null
          precio: number | null
          presupuesto_id: string
          row_revision: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          cantidad?: number | null
          codigo?: string | null
          created_at?: string
          created_by?: string | null
          id: string
          metadata?: Json
          nombre?: string | null
          orden?: number | null
          precio?: number | null
          presupuesto_id: string
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cantidad?: number | null
          codigo?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: Json
          nombre?: string | null
          orden?: number | null
          precio?: number | null
          presupuesto_id?: string
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "presupuesto_items_codigo_fkey"
            columns: ["codigo"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "presupuesto_items_presupuesto_id_fkey"
            columns: ["presupuesto_id"]
            isOneToOne: false
            referencedRelation: "presupuestos"
            referencedColumns: ["numero"]
          },
        ]
      }
      presupuestos: {
        Row: {
          cliente_id: string | null
          created_at: string
          created_by: string | null
          estado: string | null
          fecha: string | null
          fecha_vencimiento: string | null
          metadata: Json
          numero: string
          orden: number
          pedido_numero: number | null
          row_revision: number
          sucursal: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          cliente_id?: string | null
          created_at?: string
          created_by?: string | null
          estado?: string | null
          fecha?: string | null
          fecha_vencimiento?: string | null
          metadata?: Json
          numero: string
          orden?: number
          pedido_numero?: number | null
          row_revision?: number
          sucursal?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cliente_id?: string | null
          created_at?: string
          created_by?: string | null
          estado?: string | null
          fecha?: string | null
          fecha_vencimiento?: string | null
          metadata?: Json
          numero?: string
          orden?: number
          pedido_numero?: number | null
          row_revision?: number
          sucursal?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "presupuestos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "presupuestos_pedido_numero_fkey"
            columns: ["pedido_numero"]
            isOneToOne: false
            referencedRelation: "ventas"
            referencedColumns: ["numero"]
          },
          {
            foreignKeyName: "presupuestos_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      producto_proveedores: {
        Row: {
          costo: number | null
          created_at: string
          created_by: string | null
          id: string
          metadata: Json
          orden: number | null
          principal: boolean | null
          producto_codigo: string
          proveedor_id: string | null
          row_revision: number
          tiempo_entrega: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          costo?: number | null
          created_at?: string
          created_by?: string | null
          id: string
          metadata?: Json
          orden?: number | null
          principal?: boolean | null
          producto_codigo: string
          proveedor_id?: string | null
          row_revision?: number
          tiempo_entrega?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          costo?: number | null
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: Json
          orden?: number | null
          principal?: boolean | null
          producto_codigo?: string
          proveedor_id?: string | null
          row_revision?: number
          tiempo_entrega?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "producto_proveedores_producto_codigo_fkey"
            columns: ["producto_codigo"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "producto_proveedores_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
        ]
      }
      productos: {
        Row: {
          categoria: string
          codigo: string
          costo: number
          created_at: string
          created_by: string | null
          descripcion: string | null
          destacado: boolean | null
          estado: string | null
          metadata: Json
          nombre: string
          observaciones: string | null
          orden: number
          peso_kg: number | null
          por_encargo: boolean | null
          presentacion: string | null
          publicado: boolean | null
          row_revision: number
          stock_minimo: number
          tiempo_entrega: string | null
          unidad: string
          updated_at: string
          updated_by: string | null
          usos: string | null
        }
        Insert: {
          categoria: string
          codigo: string
          costo?: number
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          destacado?: boolean | null
          estado?: string | null
          metadata?: Json
          nombre: string
          observaciones?: string | null
          orden?: number
          peso_kg?: number | null
          por_encargo?: boolean | null
          presentacion?: string | null
          publicado?: boolean | null
          row_revision?: number
          stock_minimo?: number
          tiempo_entrega?: string | null
          unidad: string
          updated_at?: string
          updated_by?: string | null
          usos?: string | null
        }
        Update: {
          categoria?: string
          codigo?: string
          costo?: number
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          destacado?: boolean | null
          estado?: string | null
          metadata?: Json
          nombre?: string
          observaciones?: string | null
          orden?: number
          peso_kg?: number | null
          por_encargo?: boolean | null
          presentacion?: string | null
          publicado?: boolean | null
          row_revision?: number
          stock_minimo?: number
          tiempo_entrega?: string | null
          unidad?: string
          updated_at?: string
          updated_by?: string | null
          usos?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "productos_categoria_fkey"
            columns: ["categoria"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["nombre"]
          },
          {
            foreignKeyName: "productos_unidad_fkey"
            columns: ["unidad"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["nombre"]
          },
        ]
      }
      proveedores: {
        Row: {
          condicion_iva: string | null
          contacto: string | null
          created_at: string
          created_by: string | null
          cuit: string | null
          email: string | null
          id: string
          metadata: Json
          modalidades: Json | null
          nombre: string | null
          notas: string | null
          orden: number
          plazo_dias: number | null
          row_revision: number
          rubros: Json | null
          telefono: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          condicion_iva?: string | null
          contacto?: string | null
          created_at?: string
          created_by?: string | null
          cuit?: string | null
          email?: string | null
          id: string
          metadata?: Json
          modalidades?: Json | null
          nombre?: string | null
          notas?: string | null
          orden?: number
          plazo_dias?: number | null
          row_revision?: number
          rubros?: Json | null
          telefono?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          condicion_iva?: string | null
          contacto?: string | null
          created_at?: string
          created_by?: string | null
          cuit?: string | null
          email?: string | null
          id?: string
          metadata?: Json
          modalidades?: Json | null
          nombre?: string | null
          notas?: string | null
          orden?: number
          plazo_dias?: number | null
          row_revision?: number
          rubros?: Json | null
          telefono?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      roles: {
        Row: {
          acciones: string[] | null
          created_at: string
          created_by: string | null
          descripcion: string | null
          id: string
          metadata: Json
          modulos: string[] | null
          nombre: string | null
          orden: number
          row_revision: number
          sistema: boolean | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          acciones?: string[] | null
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          id: string
          metadata?: Json
          modulos?: string[] | null
          nombre?: string | null
          orden?: number
          row_revision?: number
          sistema?: boolean | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          acciones?: string[] | null
          created_at?: string
          created_by?: string | null
          descripcion?: string | null
          id?: string
          metadata?: Json
          modulos?: string[] | null
          nombre?: string | null
          orden?: number
          row_revision?: number
          sistema?: boolean | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      stock_sucursal: {
        Row: {
          cantidad: number
          created_at: string
          created_by: string | null
          id: string
          metadata: Json
          orden: number
          producto_codigo: string
          row_revision: number
          sucursal: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          cantidad?: number
          created_at?: string
          created_by?: string | null
          id: string
          metadata?: Json
          orden?: number
          producto_codigo: string
          row_revision?: number
          sucursal: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cantidad?: number
          created_at?: string
          created_by?: string | null
          id?: string
          metadata?: Json
          orden?: number
          producto_codigo?: string
          row_revision?: number
          sucursal?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_sucursal_producto_codigo_fkey"
            columns: ["producto_codigo"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "stock_sucursal_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
        ]
      }
      sucursales: {
        Row: {
          activa: boolean | null
          created_at: string
          created_by: string | null
          direccion: string | null
          id: string
          localidad: string | null
          metadata: Json
          nombre: string | null
          orden: number
          row_revision: number
          telefono: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          activa?: boolean | null
          created_at?: string
          created_by?: string | null
          direccion?: string | null
          id: string
          localidad?: string | null
          metadata?: Json
          nombre?: string | null
          orden?: number
          row_revision?: number
          telefono?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          activa?: boolean | null
          created_at?: string
          created_by?: string | null
          direccion?: string | null
          id?: string
          localidad?: string | null
          metadata?: Json
          nombre?: string | null
          orden?: number
          row_revision?: number
          telefono?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      trabajos_transporte: {
        Row: {
          chofer_id: string | null
          cobrado: boolean | null
          created_at: string
          created_by: string | null
          detalle: string | null
          empresa: string | null
          fecha: string | null
          id: string
          ingreso: string | null
          metadata: Json
          modo: string | null
          orden: number
          pagado_chofer: string | null
          row_revision: number
          salida: string | null
          tarifa: number | null
          updated_at: string
          updated_by: string | null
          vehiculo_id: string | null
        }
        Insert: {
          chofer_id?: string | null
          cobrado?: boolean | null
          created_at?: string
          created_by?: string | null
          detalle?: string | null
          empresa?: string | null
          fecha?: string | null
          id: string
          ingreso?: string | null
          metadata?: Json
          modo?: string | null
          orden?: number
          pagado_chofer?: string | null
          row_revision?: number
          salida?: string | null
          tarifa?: number | null
          updated_at?: string
          updated_by?: string | null
          vehiculo_id?: string | null
        }
        Update: {
          chofer_id?: string | null
          cobrado?: boolean | null
          created_at?: string
          created_by?: string | null
          detalle?: string | null
          empresa?: string | null
          fecha?: string | null
          id?: string
          ingreso?: string | null
          metadata?: Json
          modo?: string | null
          orden?: number
          pagado_chofer?: string | null
          row_revision?: number
          salida?: string | null
          tarifa?: number | null
          updated_at?: string
          updated_by?: string | null
          vehiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trabajos_transporte_chofer_id_fkey"
            columns: ["chofer_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trabajos_transporte_vehiculo_id_fkey"
            columns: ["vehiculo_id"]
            isOneToOne: false
            referencedRelation: "vehiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      unidades: {
        Row: {
          "0": string | null
          "1": string | null
          "10": string | null
          "11": string | null
          "12": string | null
          "13": string | null
          "2": string | null
          "3": string | null
          "4": string | null
          "5": string | null
          "6": string | null
          "7": string | null
          "8": string | null
          "9": string | null
          created_at: string
          created_by: string | null
          metadata: Json
          nombre: string
          orden: number
          row_revision: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          "0"?: string | null
          "1"?: string | null
          "10"?: string | null
          "11"?: string | null
          "12"?: string | null
          "13"?: string | null
          "2"?: string | null
          "3"?: string | null
          "4"?: string | null
          "5"?: string | null
          "6"?: string | null
          "7"?: string | null
          "8"?: string | null
          "9"?: string | null
          created_at?: string
          created_by?: string | null
          metadata?: Json
          nombre: string
          orden?: number
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          "0"?: string | null
          "1"?: string | null
          "10"?: string | null
          "11"?: string | null
          "12"?: string | null
          "13"?: string | null
          "2"?: string | null
          "3"?: string | null
          "4"?: string | null
          "5"?: string | null
          "6"?: string | null
          "7"?: string | null
          "8"?: string | null
          "9"?: string | null
          created_at?: string
          created_by?: string | null
          metadata?: Json
          nombre?: string
          orden?: number
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      usuario_sucursales: {
        Row: {
          sucursal_id: string
          usuario_id: string
        }
        Insert: {
          sucursal_id: string
          usuario_id: string
        }
        Update: {
          sucursal_id?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "usuario_sucursales_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "usuario_sucursales_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "perfiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehiculos: {
        Row: {
          activo: boolean | null
          anio: number | null
          capacidad_kg: number | null
          chasis_nro: string | null
          chofer_id: string | null
          created_at: string
          created_by: string | null
          documentos: Json | null
          dominio: string | null
          id: string
          marca: string | null
          metadata: Json
          modelo: string | null
          motor_nro: string | null
          nombre: string | null
          orden: number
          row_revision: number
          seguro: Json | null
          tipo: string | null
          updated_at: string
          updated_by: string | null
          uso: string | null
        }
        Insert: {
          activo?: boolean | null
          anio?: number | null
          capacidad_kg?: number | null
          chasis_nro?: string | null
          chofer_id?: string | null
          created_at?: string
          created_by?: string | null
          documentos?: Json | null
          dominio?: string | null
          id: string
          marca?: string | null
          metadata?: Json
          modelo?: string | null
          motor_nro?: string | null
          nombre?: string | null
          orden?: number
          row_revision?: number
          seguro?: Json | null
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          uso?: string | null
        }
        Update: {
          activo?: boolean | null
          anio?: number | null
          capacidad_kg?: number | null
          chasis_nro?: string | null
          chofer_id?: string | null
          created_at?: string
          created_by?: string | null
          documentos?: Json | null
          dominio?: string | null
          id?: string
          marca?: string | null
          metadata?: Json
          modelo?: string | null
          motor_nro?: string | null
          nombre?: string | null
          orden?: number
          row_revision?: number
          seguro?: Json | null
          tipo?: string | null
          updated_at?: string
          updated_by?: string | null
          uso?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "vehiculos_chofer_id_fkey"
            columns: ["chofer_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
        ]
      }
      venta_items: {
        Row: {
          cantidad: number
          codigo: string | null
          componentes: Json | null
          costo: number | null
          created_at: string
          created_by: string | null
          es_combo: boolean | null
          id: string
          metadata: Json
          nombre: string | null
          orden: number | null
          precio: number | null
          precio_fijo: boolean | null
          producto_codigo: string | null
          row_revision: number
          updated_at: string
          updated_by: string | null
          venta_numero: number
        }
        Insert: {
          cantidad?: number
          codigo?: string | null
          componentes?: Json | null
          costo?: number | null
          created_at?: string
          created_by?: string | null
          es_combo?: boolean | null
          id: string
          metadata?: Json
          nombre?: string | null
          orden?: number | null
          precio?: number | null
          precio_fijo?: boolean | null
          producto_codigo?: string | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
          venta_numero?: number
        }
        Update: {
          cantidad?: number
          codigo?: string | null
          componentes?: Json | null
          costo?: number | null
          created_at?: string
          created_by?: string | null
          es_combo?: boolean | null
          id?: string
          metadata?: Json
          nombre?: string | null
          orden?: number | null
          precio?: number | null
          precio_fijo?: boolean | null
          producto_codigo?: string | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
          venta_numero?: number
        }
        Relationships: [
          {
            foreignKeyName: "venta_items_producto_codigo_fkey"
            columns: ["producto_codigo"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["codigo"]
          },
          {
            foreignKeyName: "venta_items_venta_numero_fkey"
            columns: ["venta_numero"]
            isOneToOne: false
            referencedRelation: "ventas"
            referencedColumns: ["numero"]
          },
        ]
      }
      venta_pagos: {
        Row: {
          cheque: Json | null
          created_at: string
          created_by: string | null
          cupon: string | null
          id: string
          medio: string | null
          metadata: Json
          monto: number | null
          orden: number | null
          plan_id: string | null
          recargo: number | null
          referencia: string | null
          row_revision: number
          updated_at: string
          updated_by: string | null
          venta_numero: number
        }
        Insert: {
          cheque?: Json | null
          created_at?: string
          created_by?: string | null
          cupon?: string | null
          id: string
          medio?: string | null
          metadata?: Json
          monto?: number | null
          orden?: number | null
          plan_id?: string | null
          recargo?: number | null
          referencia?: string | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
          venta_numero?: number
        }
        Update: {
          cheque?: Json | null
          created_at?: string
          created_by?: string | null
          cupon?: string | null
          id?: string
          medio?: string | null
          metadata?: Json
          monto?: number | null
          orden?: number | null
          plan_id?: string | null
          recargo?: number | null
          referencia?: string | null
          row_revision?: number
          updated_at?: string
          updated_by?: string | null
          venta_numero?: number
        }
        Relationships: [
          {
            foreignKeyName: "venta_pagos_venta_numero_fkey"
            columns: ["venta_numero"]
            isOneToOne: false
            referencedRelation: "ventas"
            referencedColumns: ["numero"]
          },
        ]
      }
      ventas: {
        Row: {
          cliente_id: string
          cobrado_por: string | null
          condicion: string | null
          created_at: string
          created_by: string | null
          descuento: number | null
          descuento_pct: number | null
          encargo: Json | null
          entrega: Json | null
          estado: string | null
          fecha: string | null
          fecha_cobro: string | null
          hora: string | null
          medio_pago: string | null
          metadata: Json
          modalidad: string | null
          numero: number
          obra_id: string | null
          observaciones: string | null
          orden: number
          row_revision: number
          subtotal: number | null
          sucursal: string
          total: number | null
          updated_at: string
          updated_by: string | null
          vendedor: string | null
          vendedor_id: string | null
          vuelto: number | null
        }
        Insert: {
          cliente_id: string
          cobrado_por?: string | null
          condicion?: string | null
          created_at?: string
          created_by?: string | null
          descuento?: number | null
          descuento_pct?: number | null
          encargo?: Json | null
          entrega?: Json | null
          estado?: string | null
          fecha?: string | null
          fecha_cobro?: string | null
          hora?: string | null
          medio_pago?: string | null
          metadata?: Json
          modalidad?: string | null
          numero: number
          obra_id?: string | null
          observaciones?: string | null
          orden?: number
          row_revision?: number
          subtotal?: number | null
          sucursal: string
          total?: number | null
          updated_at?: string
          updated_by?: string | null
          vendedor?: string | null
          vendedor_id?: string | null
          vuelto?: number | null
        }
        Update: {
          cliente_id?: string
          cobrado_por?: string | null
          condicion?: string | null
          created_at?: string
          created_by?: string | null
          descuento?: number | null
          descuento_pct?: number | null
          encargo?: Json | null
          entrega?: Json | null
          estado?: string | null
          fecha?: string | null
          fecha_cobro?: string | null
          hora?: string | null
          medio_pago?: string | null
          metadata?: Json
          modalidad?: string | null
          numero?: number
          obra_id?: string | null
          observaciones?: string | null
          orden?: number
          row_revision?: number
          subtotal?: number | null
          sucursal?: string
          total?: number | null
          updated_at?: string
          updated_by?: string | null
          vendedor?: string | null
          vendedor_id?: string | null
          vuelto?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ventas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ventas_obra_id_fkey"
            columns: ["obra_id"]
            isOneToOne: false
            referencedRelation: "obras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ventas_sucursal_fkey"
            columns: ["sucursal"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ventas_vendedor_id_fkey"
            columns: ["vendedor_id"]
            isOneToOne: false
            referencedRelation: "perfiles"
            referencedColumns: ["id"]
          },
        ]
      }
      viajes_proveedor: {
        Row: {
          bruto_kg: number | null
          chofer_id: string | null
          created_at: string
          created_by: string | null
          destino: string | null
          egresos: Json | null
          fecha: string | null
          id: string
          inicio: string | null
          km: number | null
          litros: number | null
          llegada: string | null
          metadata: Json
          motivo: string | null
          observaciones: string | null
          orden: number
          origen: string | null
          pagado_chofer: string | null
          pago_chofer: number | null
          proveedor_id: string | null
          row_revision: number
          tara_kg: number | null
          updated_at: string
          updated_by: string | null
          vehiculo_id: string | null
        }
        Insert: {
          bruto_kg?: number | null
          chofer_id?: string | null
          created_at?: string
          created_by?: string | null
          destino?: string | null
          egresos?: Json | null
          fecha?: string | null
          id: string
          inicio?: string | null
          km?: number | null
          litros?: number | null
          llegada?: string | null
          metadata?: Json
          motivo?: string | null
          observaciones?: string | null
          orden?: number
          origen?: string | null
          pagado_chofer?: string | null
          pago_chofer?: number | null
          proveedor_id?: string | null
          row_revision?: number
          tara_kg?: number | null
          updated_at?: string
          updated_by?: string | null
          vehiculo_id?: string | null
        }
        Update: {
          bruto_kg?: number | null
          chofer_id?: string | null
          created_at?: string
          created_by?: string | null
          destino?: string | null
          egresos?: Json | null
          fecha?: string | null
          id?: string
          inicio?: string | null
          km?: number | null
          litros?: number | null
          llegada?: string | null
          metadata?: Json
          motivo?: string | null
          observaciones?: string | null
          orden?: number
          origen?: string | null
          pagado_chofer?: string | null
          pago_chofer?: number | null
          proveedor_id?: string | null
          row_revision?: number
          tara_kg?: number | null
          updated_at?: string
          updated_by?: string | null
          vehiculo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "viajes_proveedor_chofer_id_fkey"
            columns: ["chofer_id"]
            isOneToOne: false
            referencedRelation: "empleados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "viajes_proveedor_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "viajes_proveedor_vehiculo_id_fkey"
            columns: ["vehiculo_id"]
            isOneToOne: false
            referencedRelation: "vehiculos"
            referencedColumns: ["id"]
          },
        ]
      }
      zonas_entrega: {
        Row: {
          created_at: string
          created_by: string | null
          flete_fijo: number | null
          id: string
          km_default: number | null
          metadata: Json
          nombre: string | null
          orden: number
          row_revision: number
          rural: boolean | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          flete_fijo?: number | null
          id: string
          km_default?: number | null
          metadata?: Json
          nombre?: string | null
          orden?: number
          row_revision?: number
          rural?: boolean | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          flete_fijo?: number | null
          id?: string
          km_default?: number | null
          metadata?: Json
          nombre?: string | null
          orden?: number
          row_revision?: number
          rural?: boolean | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      business_branch_allowed: { Args: { branch: string }; Returns: boolean }
      business_can: { Args: { requested: string }; Returns: boolean }
      business_archive_user: { Args: { target: string; reason: string; archive?: boolean }; Returns: Json }
      business_client_ip: { Args: Record<PropertyKey, never>; Returns: string | null }
      business_view_user_password: { Args: { target: string }; Returns: string | null }
      business_store_user_password: { Args: { target_user_id: string; user_password: string }; Returns: undefined }
      commit_business_operation: {
        Args: { operation: string; changes: Json; expected_revision: number; request_id: string; operation_context?: Json };
        Returns: Json;
      };
      commit_business_changes: {
        Args: { changes: Json; expected_revision: number; request_id: string }
        Returns: Json
      }
      commit_product_code_change: {
        Args: { changes: Json; expected_revision: number; request_id: string; old_code: string; new_code: string }
        Returns: Json
      }
      get_business_identity: { Args: never; Returns: Json }
      initialize_business: {
        Args: {
          branch_address: string
          branch_name: string
          branch_phone?: string
          company_name: string
        }
        Returns: Json
      }
      is_business_admin: { Args: never; Returns: boolean }
      load_business_data: { Args: never; Returns: Json }
      sync_changes: { Args: { since: number }; Returns: Json }
      save_business_user: {
        Args: {
          actor_user_id: string
          all_branches: boolean
          branch_ids: string[]
          commission_orders?: number
          commission_pos?: number
          is_active: boolean
          role_id: string
          target_user_id: string
          user_email: string
          user_name: string
        }
        Returns: Json
      }
      submit_catalog_inquiry: { Args: { payload: Json }; Returns: string }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
