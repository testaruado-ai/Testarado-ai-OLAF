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
      actividad: {
        Row: {
          actor: string | null
          area: string | null
          at: string
          detalle: string | null
          id: string
          objeto: string | null
          restaurant_id: string
          tipo: string
        }
        Insert: {
          actor?: string | null
          area?: string | null
          at?: string
          detalle?: string | null
          id?: string
          objeto?: string | null
          restaurant_id: string
          tipo: string
        }
        Update: {
          actor?: string | null
          area?: string | null
          at?: string
          detalle?: string | null
          id?: string
          objeto?: string | null
          restaurant_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "actividad_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      asistente_mensajes: {
        Row: {
          accion: Json | null
          at: string
          de: string
          estado: string | null
          id: string
          restaurant_id: string
          texto: string
          tokens_cache: number | null
          tokens_in: number | null
          tokens_out: number | null
          user_id: string
        }
        Insert: {
          accion?: Json | null
          at?: string
          de: string
          estado?: string | null
          id?: string
          restaurant_id: string
          texto: string
          tokens_cache?: number | null
          tokens_in?: number | null
          tokens_out?: number | null
          user_id?: string
        }
        Update: {
          accion?: Json | null
          at?: string
          de?: string
          estado?: string | null
          id?: string
          restaurant_id?: string
          texto?: string
          tokens_cache?: number | null
          tokens_in?: number | null
          tokens_out?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "asistente_mensajes_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      asistente_notas: {
        Row: {
          created_at: string
          id: string
          restaurant_id: string
          texto: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          restaurant_id: string
          texto: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          restaurant_id?: string
          texto?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "asistente_notas_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_adjust: {
        Row: {
          delta: number
          id: string
          restaurant_id: string
          staff_id: string
          total: number | null
          tip_delta: number
          tip_total: number | null
          updated_at: string
          week: string
        }
        Insert: {
          delta: number
          id?: string
          restaurant_id: string
          staff_id: string
          total?: number | null
          tip_delta?: number
          tip_total?: number | null
          updated_at?: string
          week: string
        }
        Update: {
          delta?: number
          id?: string
          restaurant_id?: string
          staff_id?: string
          total?: number | null
          tip_delta?: number
          tip_total?: number | null
          updated_at?: string
          week?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_adjust_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_adjust_staff_id_restaurant_id_fkey"
            columns: ["staff_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "restaurant_id"]
          },
        ]
      }
      attendance_marks: {
        Row: {
          accuracy_m: number | null
          at: string
          day: string
          distance_m: number | null
          id: string
          kind: string
          method: string
          restaurant_id: string
          result: string
          staff_id: string
        }
        Insert: {
          accuracy_m?: number | null
          at?: string
          day: string
          distance_m?: number | null
          id?: string
          kind: string
          method: string
          restaurant_id: string
          result: string
          staff_id: string
        }
        Update: {
          accuracy_m?: number | null
          at?: string
          day?: string
          distance_m?: number | null
          id?: string
          kind?: string
          method?: string
          restaurant_id?: string
          result?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_marks_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_marks_staff_id_restaurant_id_fkey"
            columns: ["staff_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "restaurant_id"]
          },
        ]
      }
      attendance: {
        Row: {
          created_at: string
          day: string
          id: string
          points: number
          restaurant_id: string
          source: string
          staff_id: string
        }
        Insert: {
          created_at?: string
          day: string
          id?: string
          points: number
          restaurant_id: string
          source?: string
          staff_id: string
        }
        Update: {
          created_at?: string
          day?: string
          id?: string
          points?: number
          restaurant_id?: string
          source?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_staff_id_restaurant_id_fkey"
            columns: ["staff_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "restaurant_id"]
          },
        ]
      }
      cortes: {
        Row: {
          bebidas: number | null
          cash: number
          cash_tips: number
          credit: number
          credit_tips: number
          day: string
          debit: number
          debit_tips: number
          estado: string
          foto: string
          fotos: string[]
          id: string
          motivo: string | null
          nota: string | null
          restaurant_id: string
          revisado_at: string | null
          revisado_por: string | null
          subido_at: string
          subido_por: string | null
          terminal_total: number | null
        }
        Insert: {
          bebidas?: number | null
          cash: number
          cash_tips: number
          credit: number
          credit_tips?: number
          day: string
          debit: number
          debit_tips?: number
          estado?: string
          foto: string
          fotos?: string[]
          id?: string
          motivo?: string | null
          nota?: string | null
          restaurant_id: string
          revisado_at?: string | null
          revisado_por?: string | null
          subido_at?: string
          subido_por?: string | null
          terminal_total?: number | null
        }
        Update: {
          bebidas?: number | null
          cash?: number
          cash_tips?: number
          credit?: number
          credit_tips?: number
          day?: string
          debit?: number
          debit_tips?: number
          estado?: string
          foto?: string
          fotos?: string[]
          id?: string
          motivo?: string | null
          nota?: string | null
          restaurant_id?: string
          revisado_at?: string | null
          revisado_por?: string | null
          subido_at?: string
          subido_por?: string | null
          terminal_total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "cortes_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      firma_revisiones: {
        Row: {
          id: string
          modelo: string | null
          nota: string
          restaurant_id: string
          resultado: string
          revisado_at: string
          staff_id: string
          week_payment_id: string
          tipo: string
        }
        Insert: {
          id?: string
          tipo?: string
          modelo?: string | null
          nota: string
          restaurant_id: string
          resultado: string
          revisado_at?: string
          staff_id: string
          week_payment_id: string
        }
        Update: {
          id?: string
          tipo?: string
          modelo?: string | null
          nota?: string
          restaurant_id?: string
          resultado?: string
          revisado_at?: string
          staff_id?: string
          week_payment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "firma_revisiones_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firma_revisiones_staff_id_restaurant_id_fkey"
            columns: ["staff_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "restaurant_id"]
          },
          {
            foreignKeyName: "firma_revisiones_week_payment_id_fkey"
            columns: ["week_payment_id"]
            isOneToOne: false
            referencedRelation: "week_payments"
            referencedColumns: ["id"]
          },
        ]
      }
      gastos: {
        Row: {
          categoria: string | null
          concepto: string
          created_at: string
          creado_por: string | null
          day: string
          foto: string | null
          id: string
          monto: number
          origen: string
          restaurant_id: string
        }
        Insert: {
          categoria?: string | null
          concepto: string
          created_at?: string
          creado_por?: string | null
          day: string
          foto?: string | null
          id?: string
          monto: number
          origen: string
          restaurant_id: string
        }
        Update: {
          categoria?: string | null
          concepto?: string
          created_at?: string
          creado_por?: string | null
          day?: string
          foto?: string | null
          id?: string
          monto?: number
          origen?: string
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gastos_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_counts: {
        Row: {
          bottles: number
          counted_by: string | null
          counted_on: string
          created_at: string
          id: string
          points: number
          product_id: string
          restaurant_id: string
        }
        Insert: {
          bottles?: number
          counted_by?: string | null
          counted_on?: string
          created_at?: string
          id?: string
          points?: number
          product_id: string
          restaurant_id: string
        }
        Update: {
          bottles?: number
          counted_by?: string | null
          counted_on?: string
          created_at?: string
          id?: string
          points?: number
          product_id?: string
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_counts_product_id_restaurant_id_fkey"
            columns: ["product_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "restaurant_id"]
          },
          {
            foreignKeyName: "inventory_counts_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      memberships: {
        Row: {
          areas: string[]
          created_at: string
          display_name: string | null
          modulos: string[] | null
          restaurant_id: string
          role: string
          user_id: string
          username: string | null
        }
        Insert: {
          areas?: string[]
          created_at?: string
          display_name?: string | null
          modulos?: string[] | null
          restaurant_id: string
          role: string
          user_id: string
          username?: string | null
        }
        Update: {
          areas?: string[]
          created_at?: string
          display_name?: string | null
          modulos?: string[] | null
          restaurant_id?: string
          role?: string
          user_id?: string
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "memberships_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      notificaciones: {
        Row: {
          borrada_at: string | null
          clave: string
          created_at: string
          cuerpo: string
          id: string
          push: boolean
          push_sent_at: string | null
          read_at: string | null
          restaurant_id: string
          tipo: string
          titulo: string
          url: string
          user_id: string
        }
        Insert: {
          borrada_at?: string | null
          clave: string
          created_at?: string
          cuerpo: string
          id?: string
          push: boolean
          push_sent_at?: string | null
          read_at?: string | null
          restaurant_id: string
          tipo: string
          titulo: string
          url: string
          user_id: string
        }
        Update: {
          borrada_at?: string | null
          clave?: string
          created_at?: string
          cuerpo?: string
          id?: string
          push?: boolean
          push_sent_at?: string | null
          read_at?: string | null
          restaurant_id?: string
          tipo?: string
          titulo?: string
          url?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notificaciones_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          created_at: string
          from_week: string | null
          id: string
          order_id: string
          product_id: string
          qty: number
          restaurant_id: string
          status: string
          unit: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          from_week?: string | null
          id?: string
          order_id: string
          product_id: string
          qty?: number
          restaurant_id: string
          status?: string
          unit?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          from_week?: string | null
          id?: string
          order_id?: string
          product_id?: string
          qty?: number
          restaurant_id?: string
          status?: string
          unit?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_restaurant_id_fkey"
            columns: ["order_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id", "restaurant_id"]
          },
          {
            foreignKeyName: "order_items_product_id_restaurant_id_fkey"
            columns: ["product_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "restaurant_id"]
          },
          {
            foreignKeyName: "order_items_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          restaurant_id: string
          week_start: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          restaurant_id: string
          week_start: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          restaurant_id?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      packs: {
        Row: {
          day: string
          lista: Json | null
          people: number
          reservations: number
          restaurant_id: string
          service: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          day: string
          lista?: Json | null
          people?: number
          reservations?: number
          restaurant_id: string
          service: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          day?: string
          lista?: Json | null
          people?: number
          reservations?: number
          restaurant_id?: string
          service?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "packs_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          active: boolean
          area: string
          created_at: string
          id: string
          max_qty: number | null
          min_qty: number | null
          name: string
          purchase_unit: string | null
          restaurant_id: string
          section: string | null
          sort: number
          supplier_id: string | null
          unit: string
          units_per_purchase: number
        }
        Insert: {
          active?: boolean
          area: string
          created_at?: string
          id?: string
          max_qty?: number | null
          min_qty?: number | null
          name: string
          purchase_unit?: string | null
          restaurant_id: string
          section?: string | null
          sort?: number
          supplier_id?: string | null
          unit: string
          units_per_purchase?: number
        }
        Update: {
          active?: boolean
          area?: string
          created_at?: string
          id?: string
          max_qty?: number | null
          min_qty?: number | null
          name?: string
          purchase_unit?: string | null
          restaurant_id?: string
          section?: string | null
          sort?: number
          supplier_id?: string | null
          unit?: string
          units_per_purchase?: number
        }
        Relationships: [
          {
            foreignKeyName: "products_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_supplier_id_restaurant_id_fkey"
            columns: ["supplier_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id", "restaurant_id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: []
      }
      restaurants: {
        Row: {
          brand: Json
          created_at: string
          id: string
          modules: string[]
          name: string
          settings: Json
          slug: string
        }
        Insert: {
          brand?: Json
          created_at?: string
          id?: string
          modules?: string[]
          name: string
          settings?: Json
          slug: string
        }
        Update: {
          brand?: Json
          created_at?: string
          id?: string
          modules?: string[]
          name?: string
          settings?: Json
          slug?: string
        }
        Relationships: []
      }
      resumen_bot: {
        Row: {
          created_at: string
          dia: string
          huella: string
          restaurant_id: string
          texto: string
        }
        Insert: {
          created_at?: string
          dia: string
          huella: string
          restaurant_id: string
          texto: string
        }
        Update: {
          created_at?: string
          dia?: string
          huella?: string
          restaurant_id?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "resumen_bot_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_days: {
        Row: {
          bebidas: number | null
          cash: number
          cash_tips: number
          created_at: string
          credit: number
          credit_tips: number
          day: string
          debit: number
          debit_tips: number
          id: string
          restaurant_id: string
        }
        Insert: {
          bebidas?: number | null
          cash?: number
          cash_tips?: number
          created_at?: string
          credit?: number
          credit_tips?: number
          day: string
          debit?: number
          debit_tips?: number
          id?: string
          restaurant_id: string
        }
        Update: {
          bebidas?: number | null
          cash?: number
          cash_tips?: number
          created_at?: string
          credit?: number
          credit_tips?: number
          day?: string
          debit?: number
          debit_tips?: number
          id?: string
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_days_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      shifts: {
        Row: {
          created_at: string
          day: string
          ends_at: string | null
          id: string
          restaurant_id: string
          staff_id: string
          starts_at: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          day: string
          ends_at?: string | null
          id?: string
          restaurant_id: string
          staff_id: string
          starts_at: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          day?: string
          ends_at?: string | null
          id?: string
          restaurant_id?: string
          staff_id?: string
          starts_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shifts_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shifts_staff_id_restaurant_id_fkey"
            columns: ["staff_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "restaurant_id"]
          },
        ]
      }
      shortages: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          area: string
          created_at: string
          created_by: string | null
          description: string
          id: string
          product_id: string | null
          qty: string | null
          restaurant_id: string
          status: string
          updated_at: string
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          area: string
          created_at?: string
          created_by?: string | null
          description: string
          id?: string
          product_id?: string | null
          qty?: string | null
          restaurant_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          area?: string
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          product_id?: string | null
          qty?: string | null
          restaurant_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "shortages_product_id_restaurant_id_fkey"
            columns: ["product_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id", "restaurant_id"]
          },
          {
            foreignKeyName: "shortages_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      staff: {
        Row: {
          ine_frente: string | null
          ine_vuelta: string | null
          apellido_materno: string | null
          apellido_paterno: string | null
          active: boolean
          area: string | null
          created_at: string
          fixed_weekly: number | null
          gets_tips: boolean
          id: string
          monthly_salary: number
          weekly_salary: number
          name: string
          restaurant_id: string
          tip_offset: number
          user_id: string | null
        }
        Insert: {
          ine_frente?: string | null
          ine_vuelta?: string | null
          apellido_materno?: string | null
          apellido_paterno?: string | null
          active?: boolean
          area?: string | null
          created_at?: string
          fixed_weekly?: number | null
          gets_tips?: boolean
          id?: string
          monthly_salary?: number
          weekly_salary?: number
          name: string
          restaurant_id: string
          tip_offset?: number
          user_id?: string | null
        }
        Update: {
          ine_frente?: string | null
          ine_vuelta?: string | null
          apellido_materno?: string | null
          apellido_paterno?: string | null
          active?: boolean
          area?: string | null
          created_at?: string
          fixed_weekly?: number | null
          gets_tips?: boolean
          id?: string
          monthly_salary?: number
          weekly_salary?: number
          name?: string
          restaurant_id?: string
          tip_offset?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          phone: string | null
          restaurant_id: string
        }
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          restaurant_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      task_checks: {
        Row: {
          day: string
          done_at: string
          done_by_user: string | null
          foto: string | null
          id: string
          restaurant_id: string
          staff_id: string | null
          template_id: string
          texto: string
        }
        Insert: {
          day: string
          done_at?: string
          done_by_user?: string | null
          foto?: string | null
          id?: string
          restaurant_id: string
          staff_id?: string | null
          template_id: string
          texto: string
        }
        Update: {
          day?: string
          done_at?: string
          done_by_user?: string | null
          foto?: string | null
          id?: string
          restaurant_id?: string
          staff_id?: string | null
          template_id?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_checks_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_checks_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_checks_template_id_restaurant_id_fkey"
            columns: ["template_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "task_templates"
            referencedColumns: ["id", "restaurant_id"]
          },
        ]
      }
      task_extras: {
        Row: {
          area: string
          aviso_area_at: string | null
          created_at: string
          created_by: string | null
          day: string
          done_at: string | null
          done_by: string | null
          done_by_user: string | null
          id: string
          restaurant_id: string
          staff_id: string
          texto: string
        }
        Insert: {
          area: string
          aviso_area_at?: string | null
          created_at?: string
          created_by?: string | null
          day: string
          done_at?: string | null
          done_by?: string | null
          done_by_user?: string | null
          id?: string
          restaurant_id: string
          staff_id: string
          texto: string
        }
        Update: {
          area?: string
          aviso_area_at?: string | null
          created_at?: string
          created_by?: string | null
          day?: string
          done_at?: string | null
          done_by?: string | null
          done_by_user?: string | null
          id?: string
          restaurant_id?: string
          staff_id?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_extras_done_by_fkey"
            columns: ["done_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_extras_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_extras_staff_id_restaurant_id_fkey"
            columns: ["staff_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "restaurant_id"]
          },
        ]
      }
      task_templates: {
        Row: {
          activa: boolean
          area: string
          created_at: string
          desactivada_at: string | null
          id: string
          momento: string
          orden: number
          pide_foto: boolean
          restaurant_id: string
          texto: string
          updated_at: string
        }
        Insert: {
          activa?: boolean
          area: string
          created_at?: string
          desactivada_at?: string | null
          id?: string
          momento: string
          orden?: number
          pide_foto?: boolean
          restaurant_id: string
          texto: string
          updated_at?: string
        }
        Update: {
          activa?: boolean
          area?: string
          created_at?: string
          desactivada_at?: string | null
          id?: string
          momento?: string
          orden?: number
          pide_foto?: boolean
          restaurant_id?: string
          texto?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_templates_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      tip_deductions: {
        Row: {
          amount: number
          created_at: string
          id: string
          note: string
          restaurant_id: string
          week: string
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          note: string
          restaurant_id: string
          week: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          note?: string
          restaurant_id?: string
          week?: string
        }
        Relationships: [
          {
            foreignKeyName: "tip_deductions_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      units: {
        Row: {
          created_at: string
          id: string
          name: string
          restaurant_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          restaurant_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          restaurant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "units_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      week_payments: {
        Row: {
          signed_firma: string | null
          signed_asistencia: Json | null
          signed_turnos: Json | null
          signed_ajuste: number | null
          dias: number
          id: string
          nomina: number
          paid_at: string
          propina: number
          puntos: number
          restaurant_id: string
          staff_id: string
          week: string
          bolsa: number | null
          propina_paid_at: string | null
          pago_fijo: boolean | null
          puntos_total: number | null
          signed_at: string | null
          signed_by: string | null
          signed_name: string | null
          signed_user: string | null
          sueldo_mensual: number | null
          sueldo_semanal: number | null
          propina_signed_at: string | null
          propina_signed_name: string | null
          propina_signed_by: string | null
          propina_signed_user: string | null
          propina_signed_firma: string | null
        }
        Insert: {
          signed_firma?: string | null
          signed_asistencia?: Json | null
          signed_turnos?: Json | null
          signed_ajuste?: number | null
          dias: number
          id?: string
          nomina: number
          paid_at?: string
          propina: number
          puntos: number
          restaurant_id: string
          staff_id: string
          week: string
          bolsa?: number | null
          propina_paid_at?: string | null
          pago_fijo?: boolean | null
          puntos_total?: number | null
          signed_at?: string | null
          signed_by?: string | null
          signed_name?: string | null
          signed_user?: string | null
          sueldo_mensual?: number | null
          sueldo_semanal?: number | null
          propina_signed_at?: string | null
          propina_signed_name?: string | null
          propina_signed_by?: string | null
          propina_signed_user?: string | null
          propina_signed_firma?: string | null
        }
        Update: {
          signed_firma?: string | null
          signed_asistencia?: Json | null
          signed_turnos?: Json | null
          signed_ajuste?: number | null
          dias?: number
          id?: string
          nomina?: number
          paid_at?: string
          propina?: number
          puntos?: number
          restaurant_id?: string
          staff_id?: string
          week?: string
          bolsa?: number | null
          propina_paid_at?: string | null
          pago_fijo?: boolean | null
          puntos_total?: number | null
          signed_at?: string | null
          signed_by?: string | null
          signed_name?: string | null
          signed_user?: string | null
          sueldo_mensual?: number | null
          sueldo_semanal?: number | null
          propina_signed_at?: string | null
          propina_signed_name?: string | null
          propina_signed_by?: string | null
          propina_signed_user?: string | null
          propina_signed_firma?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "week_payments_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "week_payments_staff_id_restaurant_id_fkey"
            columns: ["staff_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "restaurant_id"]
          },
        ]
      }
      wine_order_lines: {
        Row: {
          created_at: string
          id: string
          qty: number
          received_at: string | null
          restaurant_id: string
          unit_cost: number
          wine_id: string
          wine_order_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          qty: number
          received_at?: string | null
          restaurant_id: string
          unit_cost?: number
          wine_id: string
          wine_order_id: string
        }
        Update: {
          created_at?: string
          id?: string
          qty?: number
          received_at?: string | null
          restaurant_id?: string
          unit_cost?: number
          wine_id?: string
          wine_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wine_order_lines_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wine_order_lines_wine_id_restaurant_id_fkey"
            columns: ["wine_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "wines"
            referencedColumns: ["id", "restaurant_id"]
          },
          {
            foreignKeyName: "wine_order_lines_wine_order_id_restaurant_id_fkey"
            columns: ["wine_order_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "wine_orders"
            referencedColumns: ["id", "restaurant_id"]
          },
        ]
      }
      wine_orders: {
        Row: {
          created_at: string
          id: string
          ordered_on: string
          restaurant_id: string
          supplier_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          ordered_on?: string
          restaurant_id: string
          supplier_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          ordered_on?: string
          restaurant_id?: string
          supplier_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wine_orders_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wine_orders_supplier_id_restaurant_id_fkey"
            columns: ["supplier_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id", "restaurant_id"]
          },
        ]
      }
      wines: {
        Row: {
          abv: number | null
          bottle_price_override: number | null
          color: string | null
          cost: number | null
          created_at: string
          denomination: string | null
          glass_price: number | null
          grape: string | null
          id: string
          is_new: boolean
          name: string
          on_list: boolean
          restaurant_id: string
          stock: number
          supplier_id: string | null
          vintage: number | null
          winery: string | null
        }
        Insert: {
          abv?: number | null
          bottle_price_override?: number | null
          color?: string | null
          cost?: number | null
          created_at?: string
          denomination?: string | null
          glass_price?: number | null
          grape?: string | null
          id?: string
          is_new?: boolean
          name: string
          on_list?: boolean
          restaurant_id: string
          stock?: number
          supplier_id?: string | null
          vintage?: number | null
          winery?: string | null
        }
        Update: {
          abv?: number | null
          bottle_price_override?: number | null
          color?: string | null
          cost?: number | null
          created_at?: string
          denomination?: string | null
          glass_price?: number | null
          grape?: string | null
          id?: string
          is_new?: boolean
          name?: string
          on_list?: boolean
          restaurant_id?: string
          stock?: number
          supplier_id?: string | null
          vintage?: number | null
          winery?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wines_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wines_supplier_id_restaurant_id_fkey"
            columns: ["supplier_id", "restaurant_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id", "restaurant_id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      asignar_extra: {
        Args: {
          p_day: string
          p_restaurant: string
          p_staff: string
          p_texto: string
        }
        Returns: string
      }
      avisar_area: {
        Args: { p_area: string; p_restaurant: string; p_texto: string }
        Returns: number
      }
      demo_refresh: { Args: { rid: string }; Returns: undefined }
      enviar_corte: {
        Args: {
          p_cash: number
          p_cash_tips: number
          p_credit: number
          p_day: string
          p_debit: number
          p_foto: string
          p_nota: string | null
          p_restaurant: string
          p_bebidas?: number | null
          p_credit_tips?: number
          p_debit_tips?: number
          p_terminal?: number | null
          p_fotos?: string[]
        }
        Returns: string
      }
      aprobar_corte: { Args: { p_corte: string }; Returns: undefined }
      rechazar_corte: {
        Args: { p_corte: string; p_motivo: string }
        Returns: undefined
      }
      firmar_recibo: {
        Args: { p_id: string; p_nombre: string; p_firma?: string; p_tipo?: string; p_monto?: number }
        Returns: {
          signed_at: string
          signed_name: string
        }[]
      }
      historial_tareas: {
        Args: { p_area: string; p_day: string; p_restaurant: string }
        Returns: Json
      }
      reasignar_extra: {
        Args: { p_extra: string; p_staff: string }
        Returns: undefined
      }
      guardar_suscripcion: {
        Args: { p_auth: string; p_endpoint: string; p_p256dh: string }
        Returns: undefined
      }
      guardar_factura_vinos: {
        Args: { p_restaurant: string; p_proveedor: string | null; p_lineas: Json; p_forzar?: boolean }
        Returns: Json
      }
      guardar_modulos: {
        Args: { p_restaurant: string; p_user: string; p_modulos: string[] | null }
        Returns: undefined
      }
      ine_para_firmar: { Args: { p_recibo: string; p_tipo?: string }; Returns: string }
      registrar_revision_firma: {
        Args: { p_recibo: string; p_resultado: string; p_nota: string; p_modelo?: string; p_tipo?: string }
        Returns: undefined
      }
      marcar_asistencia: {
        Args: {
          p_accuracy?: number
          p_kind: string
          p_lat?: number
          p_lng?: number
          p_pase?: string
          p_restaurant: string
        }
        Returns: {
          at: string
          day: string
          distance_m: number | null
          kind: string
          points: number
          result: string
        }[]
      }
      marcar_asistencia_sin_senal: {
        Args: { p_restaurant: string; p_codigo: string; p_at: string; p_confirmada?: boolean }
        Returns: {
          at: string
          day: string
          distance_m: number | null
          kind: string
          points: number
          result: string
        }[]
      }
      marcar_extra: {
        Args: { p_day: string; p_extra: string; p_hecha: boolean }
        Returns: undefined
      }
      marcar_tarea: {
        Args: {
          p_day: string
          p_foto?: string
          p_hecha: boolean
          p_template: string
        }
        Returns: Json
      }
      mi_asistencia: { Args: { p_restaurant: string }; Returns: Json }
      mi_persona_tareas: { Args: { p_restaurant: string }; Returns: Json }
      mis_recibos: {
        Args: never
        Returns: {
          id: string
          week: string
          dias: number
          nomina: number
          propina: number | null
          pago_fijo: boolean
          signed_at: string | null
          signed_name: string | null
          signed_firma: string | null
          propina_signed_at: string | null
          propina_signed_name: string | null
          propina_signed_firma: string | null
          staff_name: string
          staff_area: string | null
          asistencia: Json
          turnos: Json
          ajuste: number
          propina_pagada: boolean
        }[]
      }
      pase_qr: { Args: { p_codigo: string; p_slug: string }; Returns: string | null }
      qr_asistencia: {
        Args: { p_restaurant: string }
        Returns: {
          codigo: string
          vence: string
        }[]
      }
      crear_pantalla_qr: { Args: { p_restaurant: string }; Returns: string }
      qr_de_pantalla: {
        Args: { p_token: string }
        Returns: {
          codigo: string
          vence: string
          zona: string
        }[]
      }
      cerrar_pantalla_qr: { Args: { p_token: string }; Returns: undefined }
      nombres_equipo: {
        Args: { rid: string }
        Returns: {
          user_id: string
          nombre: string
        }[]
      }
      staff_roster: {
        Args: { rid: string }
        Returns: {
          area: string
          id: string
          name: string
        }[]
      }
      tareas_del_dia: {
        Args: { p_area: string; p_day?: string; p_restaurant: string }
        Returns: Json
      }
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
