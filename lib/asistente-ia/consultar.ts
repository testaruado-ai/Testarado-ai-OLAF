import { sumaDias } from "@/components/tareas/tareas";
import { aLocal, esDia } from "./ayudas";
import { normalizar } from "./nombres";
import type { Ctx } from "./tipos";

// Solo lectura. `columnas` = las que el modelo puede filtrar u ordenar (nunca sueldos ni ids de cuenta).
// Los joins `staff(name)` salen de las FK compuestas (staff_id, restaurant_id).
type Def = { select: string; columnas: string[]; descripcion: string };

export const TABLAS = {
  sales_days: { select: "day, cash, cash_tips, credit, debit, credit_tips, debit_tips, bebidas", columnas: ["day", "cash", "cash_tips", "credit", "debit", "credit_tips", "debit_tips", "bebidas"], descripcion: "Venta por día laboral (efectivo, propinas en efectivo, crédito, débito; todo con IVA). Venta del día = cash + debit + credit (cash_tips, credit_tips y debit_tips son propina, no venta). Ingreso del día = venta + las tres propinas; de ahí sale la bolsa de propina, que no se calcula aquí: su monto está en Finanzas › Pagar. bebidas = parte de bebidas de esa venta, con IVA (null si no se separó); alimentos = venta − bebidas. Venta sin IVA = con IVA ÷ 1.16. Costo de alimentos = gastos 'Proveedores de cocina' ÷ venta de alimentos sin IVA (meta: menos de 30%); costo de bebidas = 'Proveedores de barra' ÷ venta de bebidas sin IVA (meta: menos de 25%); costo global = (cocina + barra) ÷ venta total sin IVA." },
  staff: { select: "name, area, active, gets_tips", columnas: ["name", "area", "active", "gets_tips"], descripcion: "Equipo del restaurante (sin sueldos)." },
  shifts: { select: "day, starts_at, ends_at, staff(name)", columnas: ["day", "starts_at", "ends_at"], descripcion: "Turnos programados por persona y día." },
  attendance: { select: "day, points, source, staff(name)", columnas: ["day", "points", "source"], descripcion: "Asistencia diaria por persona (puntos de pago del día)." },
  attendance_marks: { select: "at, day, kind, method, result, distance_m, staff(name)", columnas: ["at", "day", "kind", "method", "result", "distance_m"], descripcion: "Marcas de entrada y salida (QR/ubicación) con su resultado." },
  attendance_adjust: { select: "week, delta, tip_delta, total, tip_total, staff(name)", columnas: ["week", "delta", "tip_delta", "total", "tip_total"], descripcion: "Ajustes por semana y persona: delta y tip_delta son el ± a asistencias y a puntos de propina; total y tip_total, si no son null, son el número que el dueño dejó fijo (manda sobre el cálculo)." },
  task_templates: { select: "area, momento, texto, orden, pide_foto, activa", columnas: ["area", "momento", "texto", "orden", "pide_foto", "activa"], descripcion: "Tareas globales (las de todos los días, para todos los del área) por área y momento del día." },
  // task_checks, task_extras y task_log no tienen grant de lectura: las tareas del día van por la herramienta `tareas` (tareas.ts).
  shortages: { select: "created_at, area, description, qty, status, approved_at, products(name)", columnas: ["created_at", "area", "description", "qty", "status", "approved_at"], descripcion: "Faltantes reportados y su estado." },
  orders: { select: "week_start, created_at", columnas: ["week_start", "created_at"], descripcion: "Pedidos semanales a proveedores." },
  order_items: { select: "qty, unit, status, from_week, updated_at, products(name), orders(week_start)", columnas: ["qty", "unit", "status", "from_week", "updated_at"], descripcion: "Renglones de cada pedido semanal con su estado." },
  products: { select: "name, area, section, unit, purchase_unit, units_per_purchase, min_qty, max_qty, active, suppliers(name)", columnas: ["name", "area", "section", "unit", "purchase_unit", "units_per_purchase", "min_qty", "max_qty", "active"], descripcion: "Catálogo de productos con mínimos, máximos y proveedor." },
  inventory_counts: { select: "counted_on, bottles, points, products(name)", columnas: ["counted_on", "bottles", "points"], descripcion: "Conteos de inventario por producto y fecha." },
  wines: { select: "name, winery, grape, color, vintage, denomination, abv, cost, glass_price, bottle_price_override, stock, on_list, is_new, suppliers(name)", columnas: ["name", "winery", "grape", "color", "vintage", "denomination", "abv", "cost", "glass_price", "bottle_price_override", "stock", "on_list", "is_new"], descripcion: "Carta de vinos con costo, precios y existencias." },
  wine_orders: { select: "ordered_on, suppliers(name)", columnas: ["ordered_on"], descripcion: "Pedidos de vino a proveedores." },
  wine_order_lines: { select: "qty, unit_cost, received_at, wines(name), wine_orders(ordered_on)", columnas: ["qty", "unit_cost", "received_at"], descripcion: "Renglones de pedidos de vino y si ya llegaron." },
  suppliers: { select: "name, phone, email, notes", columnas: ["name", "phone", "email", "notes"], descripcion: "Proveedores y sus datos de contacto." },
  cortes: { select: "day, cash, cash_tips, credit, debit, credit_tips, debit_tips, terminal_total, estado, motivo, nota, subido_at, revisado_at", columnas: ["day", "cash", "cash_tips", "credit", "debit", "credit_tips", "debit_tips", "terminal_total", "estado", "motivo", "nota", "subido_at", "revisado_at"], descripcion: "Cortes de caja por día y su estado de revisión. terminal_total = total del ticket de la terminal; debe ser igual a debit + credit + credit_tips + debit_tips, y si no, el corte no cuadra con la terminal." },
  gastos: { select: "day, categoria, concepto, monto, origen", columnas: ["day", "categoria", "concepto", "monto", "origen"], descripcion: "Gastos de caja por día, categoría y origen (dueno = lo anotó el dueño; tarjeta = vale de tarjeta que subió sala, sin categoría; factura = factura de licor subida desde Barra)." },
  week_payments: { select: "week, dias, puntos, puntos_total, bolsa, propina, nomina, pago_fijo, sueldo_semanal, paid_at, propina_paid_at, signed_at, propina_signed_at, staff(name)", columnas: ["week", "dias", "puntos", "puntos_total", "bolsa", "propina", "nomina", "pago_fijo", "sueldo_semanal", "paid_at", "propina_paid_at", "signed_at", "propina_signed_at"], descripcion: "Pago semanal por persona: nómina, propina y la firma de cada recibo (signed_at = nómina, propina_signed_at = propina)." },
  firma_revisiones: { select: "tipo, resultado, nota, revisado_at, staff(name), week_payments(week)", columnas: ["tipo", "resultado", "nota", "revisado_at"], descripcion: "Revisión con IA de la firma dibujada de cada recibo (una por tipo de recibo: tipo = nomina o propina) contra la firma de su INE (week_payments.week = semana del recibo): se_parece; no_se_parece (Andrés debe revisarla); no_se_ve (no se pudo revisar: falta la INE, foto mala o falló la IA). Es una guía, no un peritaje, y no bloquea la firma." },
  tip_deductions: { select: "week, amount, note", columnas: ["week", "amount", "note"], descripcion: "Descuentos de la bolsa de propinas por semana." },
  // `actor` llega como id: el código lo cambia por el nombre, y el filtro por nombre lo cambia por ids.
  actividad: { select: "at, area, tipo, objeto, detalle, actor", columnas: ["at", "area", "tipo", "objeto", "detalle", "actor"], descripcion: "Lo que hizo cada persona en la plataforma (pantalla de Actividad); `actor` es el nombre de quien lo hizo (Sistema si fue automático) y se filtra por nombre." },
} as const satisfies Record<string, Def>;

export type TablaId = keyof typeof TABLAS;
const IDS = Object.keys(TABLAS) as TablaId[];

export type Filtro = { columna: string; op: "eq" | "gte" | "lte" | "ilike" | "in"; valor: string | number | boolean | (string | number)[] };

const TOPE = 50;
const OPS: unknown[] = ["eq", "gte", "lte", "ilike", "in"];

// at, created_at, paid_at…: fecha con hora. (starts_at/ends_at de shifts son hora sola; un día ahí no sirve de todos modos.)
const CON_HORA = /(^|_)at$/;

// El modelo suele mandar sus propios comodines ("%Edras%"): se quitan de las orillas antes de buscar.
const sinComodines = (v: unknown) => String(v).replace(/^%+|%+$/g, "");

/** "-06:00": desfase de la zona en ese día. */
function desfase(dia: string, tz: string): string {
  const z = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(new Date(`${dia}T12:00:00Z`)).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  return z === "GMT" ? "+00:00" : z.slice(3);
}

/** Una fecha sola en una columna con hora = el día laboral completo (6:00 a 6:00) en la hora del restaurante; sin esto la base la toma en UTC. */
function enDiaLaboral(f: Filtro, tz: string): Filtro[] {
  if (!CON_HORA.test(f.columna) || !esDia(f.valor) || !["eq", "gte", "lte"].includes(f.op)) return [f];
  const sig = sumaDias(f.valor, 1);
  const desde: Filtro = { ...f, op: "gte", valor: `${f.valor}T06:00:00${desfase(f.valor, tz)}` };
  const hasta: Filtro = { ...f, op: "lte", valor: `${sig}T05:59:59.999${desfase(sig, tz)}` };
  return f.op === "gte" ? [desde] : f.op === "lte" ? [hasta] : [desde, hasta];
}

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
  // `persona` = nombre del empleado; solo para filtrar las tablas que traen staff(name).
  const conPersona = def.select.includes("staff(name)");
  for (const c of filtros.map((f) => f.columna)) if (!def.columnas.includes(c) && !(c === "persona" && conPersona)) return { error: `Columna no permitida: ${c}.` };
  if (input.orden && !def.columnas.includes(input.orden.columna)) return { error: `Columna no permitida: ${input.orden.columna}.` };

  const tz = ctx.tenant.restaurant.settings.timezone;
  let nombres = new Map<string, string>();
  if (input.tabla === "actividad") {
    // Mismo camino que la pantalla de Actividad; sin nombres no se inventan.
    const { data: miembros, error: e } = await ctx.db.rpc("nombres_equipo", { rid: ctx.tenant.restaurant.id });
    if (e) return { error: "No se pudo consultar." };
    nombres = new Map((miembros ?? []).map((m) => [m.user_id, m.nombre]));
  }
  let personas = new Map<string, string>();
  if (filtros.some((f) => f.columna === "persona")) {
    const { data: st, error: e } = await ctx.db.from("staff").select("id, name").eq("restaurant_id", ctx.tenant.restaurant.id);
    if (e) return { error: "No se pudo consultar." };
    personas = new Map((st ?? []).map((s) => [s.id, s.name]));
  }

  let data: unknown, error: unknown, count: number | null | undefined;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- la tabla se elige en tiempo de ejecución
    let q: any = ctx.db.from(input.tabla as never).select(def.select, { count: "exact" }).eq("restaurant_id", ctx.tenant.restaurant.id);
    for (const f of filtros.flatMap((x) => enDiaLaboral(x, tz))) {
      if (f.columna === "actor" || f.columna === "persona") {
        // Nombre → ids: `actor` son cuentas (actividad); `persona` son empleados (staff_id).
        const buscados = (Array.isArray(f.valor) ? f.valor : [f.valor]).map((v) => normalizar(sinComodines(v)));
        const ids = [...(f.columna === "actor" ? nombres : personas)].filter(([, n]) => buscados.some((b) => normalizar(n ?? "").includes(b))).map(([id]) => id);
        if (!ids.length) return { error: "No hay nadie del equipo con ese nombre." };
        q = q.in(f.columna === "actor" ? "actor" : "staff_id", ids);
      } else if (f.op === "ilike") q = q.ilike(f.columna, `%${sinComodines(f.valor).replace(/[\\%_]/g, "\\$&")}%`);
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
  if (input.tabla === "actividad") filas = (filas as { actor: string | null }[]).map((f) => ({ ...f, actor: (f.actor && nombres.get(f.actor)) || "Sistema" }));
  return { filas: aLocal(filas, tz) as unknown[], total: count ?? filas.length };
}

export const SCHEMA_CONSULTAR = {
  type: "object",
  properties: {
    tabla: { type: "string", enum: IDS, description: IDS.map((t) => `${t}: ${TABLAS[t].descripcion} Columnas: ${TABLAS[t].columnas.join(", ")}.`).join(" | ") },
    filtros: {
      type: "array",
      description: "Condiciones; el restaurante ya se filtra solo. Una fecha sola (YYYY-MM-DD) en una columna con hora (at, created_at…) cuenta todo ese día. Para una persona: columna `persona` con su nombre en las tablas con staff(name), o `actor` en actividad.",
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
