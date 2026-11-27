import type { Ctx } from "./tipos";

// Solo lectura. `columnas` = las que el modelo puede filtrar u ordenar (nunca sueldos ni ids de cuenta).
// Los joins `staff(name)` salen de las FK compuestas (staff_id, restaurant_id).
type Def = { select: string; columnas: string[]; descripcion: string };

export const TABLAS = {
  sales_days: { select: "day, cash, cash_tips, credit, debit", columnas: ["day", "cash", "cash_tips", "credit", "debit"], descripcion: "Venta por día laboral (efectivo, propinas en efectivo, crédito, débito)." },
  staff: { select: "name, area, active, gets_tips", columnas: ["name", "area", "active", "gets_tips"], descripcion: "Equipo del restaurante (sin sueldos)." },
  shifts: { select: "day, starts_at, ends_at, staff(name)", columnas: ["day", "starts_at", "ends_at"], descripcion: "Turnos programados por persona y día." },
  attendance: { select: "day, points, source, staff(name)", columnas: ["day", "points", "source"], descripcion: "Asistencia diaria por persona (puntos de pago del día)." },
  attendance_marks: { select: "at, day, kind, method, result, distance_m, staff(name)", columnas: ["at", "day", "kind", "method", "result", "distance_m"], descripcion: "Marcas de entrada y salida (QR/ubicación) con su resultado." },
  attendance_adjust: { select: "week, delta, tip_delta, staff(name)", columnas: ["week", "delta", "tip_delta"], descripcion: "Ajustes de puntos y propina por semana y persona." },
  task_templates: { select: "area, momento, texto, orden, pide_foto, activa", columnas: ["area", "momento", "texto", "orden", "pide_foto", "activa"], descripcion: "Tareas globales (las de todos los días, para todos los del área) por área y momento del día." },
  task_checks: { select: "day, texto, done_at, foto, staff(name)", columnas: ["day", "texto", "done_at"], descripcion: "Tareas globales marcadas como hechas, por día, con quién las hizo." },
  task_extras: { select: "day, area, texto, done_at, aviso_area_at, staff:staff!task_extras_staff_id_restaurant_id_fkey(name)", columnas: ["day", "area", "texto", "done_at", "aviso_area_at"], descripcion: "Tareas extra y avisos por área, con la persona asignada." },
  task_log: { select: "at, day, area, accion, texto, con_foto", columnas: ["at", "day", "area", "accion", "texto", "con_foto"], descripcion: "Historial de la lista de tareas (marcó, desmarcó, pasó)." },
  shortages: { select: "created_at, area, description, qty, status, approved_at, products(name)", columnas: ["created_at", "area", "description", "qty", "status", "approved_at"], descripcion: "Faltantes reportados y su estado." },
  orders: { select: "week_start, created_at", columnas: ["week_start", "created_at"], descripcion: "Pedidos semanales a proveedores." },
  order_items: { select: "qty, unit, status, from_week, updated_at, products(name), orders(week_start)", columnas: ["qty", "unit", "status", "from_week", "updated_at"], descripcion: "Renglones de cada pedido semanal con su estado." },
  products: { select: "name, area, section, unit, purchase_unit, units_per_purchase, min_qty, max_qty, active, suppliers(name)", columnas: ["name", "area", "section", "unit", "purchase_unit", "units_per_purchase", "min_qty", "max_qty", "active"], descripcion: "Catálogo de productos con mínimos, máximos y proveedor." },
  inventory_counts: { select: "counted_on, bottles, points, products(name)", columnas: ["counted_on", "bottles", "points"], descripcion: "Conteos de inventario por producto y fecha." },
  wines: { select: "name, winery, grape, color, vintage, denomination, abv, cost, glass_price, bottle_price_override, stock, on_list, is_new, suppliers(name)", columnas: ["name", "winery", "grape", "color", "vintage", "denomination", "abv", "cost", "glass_price", "bottle_price_override", "stock", "on_list", "is_new"], descripcion: "Carta de vinos con costo, precios y existencias." },
  wine_orders: { select: "ordered_on, suppliers(name)", columnas: ["ordered_on"], descripcion: "Pedidos de vino a proveedores." },
  wine_order_lines: { select: "qty, unit_cost, received_at, wines(name), wine_orders(ordered_on)", columnas: ["qty", "unit_cost", "received_at"], descripcion: "Renglones de pedidos de vino y si ya llegaron." },
  suppliers: { select: "name, phone, email, notes", columnas: ["name", "phone", "email", "notes"], descripcion: "Proveedores y sus datos de contacto." },
  cortes: { select: "day, cash, cash_tips, credit, debit, estado, motivo, nota, subido_at, revisado_at", columnas: ["day", "cash", "cash_tips", "credit", "debit", "estado", "motivo", "nota", "subido_at", "revisado_at"], descripcion: "Cortes de caja por día y su estado de revisión." },
  gastos: { select: "day, categoria, concepto, monto, origen", columnas: ["day", "categoria", "concepto", "monto", "origen"], descripcion: "Gastos de caja por día, categoría y origen." },
  week_payments: { select: "week, dias, puntos, puntos_total, bolsa, propina, nomina, pago_fijo, sueldo_mensual, paid_at, propina_paid_at, signed_at, staff(name)", columnas: ["week", "dias", "puntos", "puntos_total", "bolsa", "propina", "nomina", "pago_fijo", "sueldo_mensual", "paid_at", "propina_paid_at", "signed_at"], descripcion: "Pago semanal por persona: nómina, propina y firma." },
  tip_deductions: { select: "week, amount, note", columnas: ["week", "amount", "note"], descripcion: "Descuentos de la bolsa de propinas por semana." },
  // `actor` no se filtra: llega como id y el código lo cambia por el nombre después del select.
  actividad: { select: "at, area, tipo, objeto, detalle, actor", columnas: ["at", "area", "tipo", "objeto", "detalle"], descripcion: "Bitácora de actividad; `actor` es el nombre de quien lo hizo (Sistema si fue automático)." },
} as const satisfies Record<string, Def>;

export type TablaId = keyof typeof TABLAS;
const IDS = Object.keys(TABLAS) as TablaId[];

export type Filtro = { columna: string; op: "eq" | "gte" | "lte" | "ilike" | "in"; valor: string | number | boolean | (string | number)[] };

const TOPE = 50;
const OPS: unknown[] = ["eq", "gte", "lte", "ilike", "in"];

export async function consultar(
  ctx: Ctx,
  input: { tabla: string; filtros?: Filtro[]; orden?: { columna: string; asc: boolean }; limite?: number },
): Promise<{ filas: unknown[]; total: number } | { error: string }> {
  if (!Object.hasOwn(TABLAS, input.tabla)) return { error: "Tabla no permitida." };
  const def: Def = TABLAS[input.tabla as TablaId];
  const filtros = input.filtros ?? [];
  const obj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;
  if (!Array.isArray(filtros) || !filtros.every((f) => obj(f) && typeof f.columna === "string")) return { error: "Consulta mal formada." };
  if (input.orden !== undefined && !(obj(input.orden) && typeof input.orden.columna === "string" && typeof input.orden.asc === "boolean")) {
    return { error: "Consulta mal formada." };
  }
  for (const f of filtros) if (!OPS.includes(f.op)) return { error: `Operador no permitido: ${String(f.op)}.` };
  for (const c of [...filtros.map((f) => f.columna), ...(input.orden ? [input.orden.columna] : [])]) {
    if (!def.columnas.includes(c)) return { error: `Columna no permitida: ${c}.` };
  }

  let data: unknown, error: unknown, count: number | null | undefined;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- la tabla se elige en tiempo de ejecución
    let q: any = ctx.db.from(input.tabla as never).select(def.select, { count: "exact" }).eq("restaurant_id", ctx.tenant.restaurant.id);
    for (const f of filtros) {
      if (f.op === "ilike") q = q.ilike(f.columna, `%${String(f.valor).replace(/[\\%_]/g, "\\$&")}%`);
      else if (f.op === "in") q = q.in(f.columna, Array.isArray(f.valor) ? f.valor : [f.valor]);
      else q = q[f.op](f.columna, f.valor);
    }
    if (input.orden) q = q.order(input.orden.columna, { ascending: input.orden.asc });
    const limite = Math.min(Math.max(Math.floor(input.limite ?? TOPE) || TOPE, 1), TOPE);
    ({ data, error, count } = await q.limit(limite));
  } catch {
    return { error: "No se pudo consultar." };
  }
  if (error) return { error: "No se pudo consultar." };
  let filas = ((data as unknown[] | null) ?? []) as unknown[];
  if (input.tabla === "actividad") {
    // Mismo camino que la pantalla de Actividad; sin nombres no se inventan.
    const { data: miembros, error: e } = await ctx.db.rpc("nombres_equipo", { rid: ctx.tenant.restaurant.id });
    if (e) return { error: "No se pudo consultar." };
    const nombres = new Map((miembros ?? []).map((m) => [m.user_id, m.nombre]));
    filas = (filas as { actor: string | null }[]).map((f) => ({ ...f, actor: (f.actor && nombres.get(f.actor)) || "Sistema" }));
  }
  return { filas, total: count ?? filas.length };
}

export const SCHEMA_CONSULTAR = {
  type: "object",
  properties: {
    tabla: { type: "string", enum: IDS, description: IDS.map((t) => `${t}: ${TABLAS[t].descripcion}`).join(" | ") },
    filtros: {
      type: "array",
      description: "Condiciones; el restaurante ya se filtra solo.",
      items: {
        type: "object",
        properties: {
          columna: { type: "string" },
          op: { type: "string", enum: ["eq", "gte", "lte", "ilike", "in"] },
          valor: { description: "Texto, número, booleano o lista (con `in`)." },
        },
        required: ["columna", "op", "valor"],
      },
    },
    orden: { type: "object", properties: { columna: { type: "string" }, asc: { type: "boolean" } }, required: ["columna", "asc"] },
    limite: { type: "integer", description: "Máximo 50." },
  },
  required: ["tabla"],
} as const;
