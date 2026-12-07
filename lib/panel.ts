import { AREAS } from "@/components/pedido/types";
import { isoWeekday, pointKey, type Points } from "@/components/finanzas/types";
import { isLow, stock, suggestedOrder } from "@/lib/reglas/barra";
import { round2 } from "@/lib/reglas/dinero";
import { expectedDays, restFraction, weekAttendanceExact, weeklyPay, type Expected } from "@/lib/reglas/nomina";
import { progress, type OrderStatus } from "@/lib/reglas/pedido";
import { cardFee, netPool, tipPool } from "@/lib/reglas/propinas";
import { shiftWeek, todayIso, weekDays, weekStart } from "@/lib/reglas/semana";
import { daySale, weekTotals, type SaleDay } from "@/lib/reglas/ventas";
import { createClient } from "@/lib/supabase/server";
import type { Tenant } from "@/lib/tenant";

export type BarAlert = { id: string; name: string; stock: number; min: number; sugerido: number; unit: string };
export type Panel = {
  semana: string;
  venta: number | null;
  ventaPrev: number | null;
  propinas: number | null;
  propinasPrev: number | null;
  nomina: number | null;
  nominaPrev: number | null;
  nominaPctVenta: number | null;
  pedido: ReturnType<typeof progress> | null;
  pedidoSemana: string | null;
  pedidoPorArea: { area: string; total: number; recibido: number; pct: number }[];
  faltantesPorAprobar: number;
  alertasBarra: BarAlert[];
  alertasTotal: number;
  /** Productos de barra con conteo y minimo: la base del anillo de alertas. */
  alertasContados: number;
  ventaDiaria: { day: string; label: string; actual: number; anterior: number | null }[] | null;
  /** Desglose A10 de lunes a domingo (dias sin captura en 0). */
  ventaSemana: SaleDay[] | null;
};

type BarProduct = {
  id: string;
  name: string;
  unit: string;
  purchase_unit: string | null;
  units_per_purchase: number;
  min_qty: number | null;
  max_qty: number | null;
};

/** Productos bajo minimo con su ultimo conteo, del mas urgente (existencia/minimo menor) al menos. */
export function barAlerts(products: BarProduct[], latest: Map<string, { bottles: number; points: number }>): BarAlert[] {
  const ratio = (a: BarAlert) => (a.min > 0 ? a.stock / a.min : 0);
  return products
    .flatMap((p) => {
      const c = latest.get(p.id);
      if (!c || p.min_qty === null) return [];
      const s = stock(c.bottles, c.points);
      if (!isLow(s, p.min_qty, p.max_qty)) return [];
      return [{ id: p.id, name: p.name, stock: s, min: p.min_qty, sugerido: suggestedOrder(s, p.min_qty, p.max_qty, p.units_per_purchase), unit: p.purchase_unit ?? p.unit }];
    })
    .sort((a, b) => ratio(a) - ratio(b));
}

type Payee = { id: string; weekly_salary: number; fixed_weekly: number | null };

/** Nomina hasta hoy: pago de cada persona activa con las asistencias que lleva (como Finanzas). `semana`: todos los dias de esa semana, para contar sus turnos aunque `days` venga recortado. */
export const payroll = (staff: Payee[], days: string[], points: Points, expected: Expected, ajuste: Record<string, number> = {}, rest = 0, semana: string[] = days, fijo: Record<string, number> = {}): number =>
  round2(
    staff.reduce(
      (a, p) => a + weeklyPay(p, (p.fixed_weekly === null ? fijo[p.id] : undefined) ?? weekAttendanceExact(days.map((d) => ({ points: points[pointKey(p.id, d)] ?? 0, expected: expected(p.id, d) })), p.fixed_weekly !== null, ajuste[p.id] ?? 0, rest, expected.turnos?.(p.id, semana))),
      0,
    ),
  );

/** Venta, propinas y nomina de la semana contra los mismos dias de la anterior (lunes a hoy contra lunes a ese dia). */
export function weekMoney({ days, prevDays, today, sale, people, points, shifts, isOpen, ajuste = {}, prevAjuste = {}, fijo = {}, prevFijo = {}, tipPct, fee = 0, rest = 0, descuentos = 0, descuentosPrev = 0 }: {
  days: string[];
  prevDays: string[];
  today: string;
  sale: Map<string, SaleDay>;
  people: Payee[];
  points: Points;
  shifts: { staff_id: string; day: string }[];
  isOpen: (day: string) => boolean;
  ajuste?: Record<string, number>;
  prevAjuste?: Record<string, number>;
  /** Asistencias que el dueño dejó fijas por persona: mandan sobre el cálculo. */
  fijo?: Record<string, number>;
  prevFijo?: Record<string, number>;
  tipPct: number;
  /** Comisión de la terminal, en fracción. */
  fee?: number;
  rest?: number;
  descuentos?: number; // suma de descuentos a la bolsa de la semana actual
  descuentosPrev?: number; // lo mismo de la semana pasada: se compara bolsa neta contra bolsa neta
}) {
  const hasta = days.filter((d) => d <= today).length;
  const prev = prevDays.slice(0, hasta);
  const totales = (ds: string[]) => weekTotals(ds.flatMap((d) => sale.get(d) ?? []));
  const total = (ds: string[]) => totales(ds).total;
  const venta = total(days);
  // Hoy sin venta capturada (servicio en curso) no cuenta: si no, la semana sale "abajo" contra el día completo de la pasada.
  const prevDias = hasta && !total([days[hasta - 1]]) ? prev.slice(0, -1) : prev;
  const ventaPrev = total(prevDias);
  return {
    venta,
    ventaPrev,
    // La bolsa sale del ingreso (venta y propinas) menos la comisión, no de la venta sola.
    propinas: netPool(tipPool(totales(days).ingreso, tipPct, fee), [descuentos]),
    propinasPrev: netPool(tipPool(totales(prevDias).ingreso, tipPct, fee), [descuentosPrev]),
    nomina: payroll(people, days, points, expectedDays(shifts.filter((s) => days.includes(s.day)), isOpen, today), ajuste, rest, days, fijo),
    nominaPrev: payroll(people, prev, points, expectedDays(shifts.filter((s) => prevDays.includes(s.day)), isOpen, prev[prev.length - 1] ?? ""), prevAjuste, rest, prevDays, Object.fromEntries(Object.entries(prevFijo).map(([id, v]) => [id, (v * prev.length) / prevDays.length]))),
  };
}

const dayLabel = new Intl.DateTimeFormat("es-MX", { weekday: "short", timeZone: "UTC" });

/** Todo el panel de Inicio, calculado en el servidor. Dinero solo para el dueño (y RLS lo bloquea para los demas). */
export async function getPanel({ restaurant, membership, userId }: Tenant): Promise<Panel> {
  const rid = restaurant.id;
  const { role, areas } = membership;
  const owner = role === "dueno";
  const mine = (area: string) => owner || areas.includes(area);
  const now = new Date();
  const semana = weekStart(now, restaurant.settings.timezone);
  const days = weekDays(semana);
  const prevDays = weekDays(shiftWeek(semana, -1));
  const supabase = await createClient();

  let shortages = supabase.from("shortages").select("id", { count: "exact", head: true }).eq("restaurant_id", rid).eq("status", "capturado");
  if (role === "jefe") shortages = shortages.in("area", areas);
  if (role === "personal") shortages = shortages.eq("created_by", userId);

  const [{ data: order }, { count: faltantes }, barra, money] = await Promise.all([
    supabase
      .from("orders")
      .select("week_start, order_items(status, products(area))")
      .eq("restaurant_id", rid)
      .order("week_start", { ascending: false })
      .limit(1)
      .maybeSingle(),
    shortages,
    mine("barra")
      ? Promise.all([
          supabase
            .from("products")
            .select("id, name, unit, purchase_unit, units_per_purchase, min_qty, max_qty")
            .eq("restaurant_id", rid)
            .eq("area", "barra")
            .eq("active", true)
            .order("sort"),
          supabase
            .from("inventory_counts")
            .select("product_id, bottles, points, products!inner(area)")
            .eq("restaurant_id", rid)
            .eq("products.area", "barra")
            .order("counted_on", { ascending: false })
            .order("created_at", { ascending: false })
            .limit(1000),
        ])
      : null,
    owner
      ? Promise.all([
          supabase.from("sales_days").select("day, cash, cash_tips, debit, credit, credit_tips, debit_tips").eq("restaurant_id", rid).in("day", [...prevDays, ...days]),
          supabase.from("staff").select("id, weekly_salary, fixed_weekly").eq("restaurant_id", rid).eq("active", true),
          supabase.from("attendance").select("staff_id, day, points").eq("restaurant_id", rid).in("day", [...prevDays, ...days]),
          supabase.from("shifts").select("staff_id, day").eq("restaurant_id", rid).in("day", [...prevDays, ...days]),
          supabase.from("attendance_adjust").select("staff_id, week, delta, total").eq("restaurant_id", rid).in("week", [days[0], prevDays[0]]),
          supabase.from("tip_deductions").select("week, amount").eq("restaurant_id", rid).in("week", [days[0], prevDays[0]]),
        ])
      : null,
  ]);

  const items = (order?.order_items ?? [])
    .map((i) => ({ status: i.status as OrderStatus, area: i.products?.area ?? "" }))
    .filter((i) => mine(i.area));
  const pedidoPorArea = AREAS.map(({ key }) => {
    const { total, recibido, pct } = progress(items.filter((i) => i.area === key));
    return { area: key, total, recibido, pct };
  }).filter((a) => a.total > 0);

  let alertas: BarAlert[] = [];
  let alertasContados = 0;
  if (barra) {
    const [{ data: products }, { data: counts }] = barra;
    // Ordenado de mas nuevo a mas viejo: el primero de cada producto es la existencia actual.
    const latest = new Map<string, { bottles: number; points: number }>();
    for (const c of counts ?? []) if (!latest.has(c.product_id)) latest.set(c.product_id, { bottles: Number(c.bottles), points: Number(c.points) });
    const barProducts = (products ?? []).map((p) => ({
        ...p,
      units_per_purchase: Number(p.units_per_purchase),
      min_qty: p.min_qty === null ? null : Number(p.min_qty),
      max_qty: p.max_qty === null ? null : Number(p.max_qty),
    }));
    alertas = barAlerts(barProducts, latest);
    alertasContados = barProducts.filter((p) => p.min_qty !== null && latest.has(p.id)).length;
  }

  const panel: Panel = {
    semana,
    venta: null,
    ventaPrev: null,
    propinas: null,
    propinasPrev: null,
    nomina: null,
    nominaPrev: null,
    nominaPctVenta: null,
    pedido: order ? progress(items) : null,
    pedidoSemana: order?.week_start ?? null,
    pedidoPorArea,
    faltantesPorAprobar: faltantes ?? 0,
    alertasBarra: alertas.slice(0, 8),
    alertasTotal: alertas.length,
    alertasContados,
    ventaDiaria: null,
    ventaSemana: null,
  };
  if (!money) return panel;

  const [{ data: sales }, { data: staff }, { data: att }, { data: shifts }, { data: adj }, { data: ded }] = money;
  const ajustes = (w: string) => Object.fromEntries((adj ?? []).filter((a) => a.week === w).map((a) => [a.staff_id, Number(a.delta)]));
  const fijos = (w: string) => Object.fromEntries((adj ?? []).filter((a) => a.week === w && a.total != null).map((a) => [a.staff_id, Number(a.total)]));
  const sale = new Map<string, SaleDay>(
    (sales ?? []).map((s) => [s.day, { day: s.day, cash: Number(s.cash), cash_tips: Number(s.cash_tips), debit: Number(s.debit), credit: Number(s.credit), credit_tips: Number(s.credit_tips ?? 0), debit_tips: Number(s.debit_tips ?? 0) }]),
  );
  const points: Points = {};
  for (const a of att ?? []) points[pointKey(a.staff_id, a.day)] = Number(a.points);
  const people = (staff ?? []).map((p) => ({ id: p.id, weekly_salary: Number(p.weekly_salary), fixed_weekly: p.fixed_weekly === null ? null : Number(p.fixed_weekly) }));
  const daily = (d: string) => {
    const s = sale.get(d);
    return s ? daySale(s) : 0;
  };

  const sumaSemana = (w: string) => (ded ?? []).filter((d) => d.week === w).reduce((a, d) => a + Number(d.amount), 0);
  const isOpen = (d: string) => !restaurant.settings.closed_weekdays.includes(isoWeekday(d));
  const m = weekMoney({ days, prevDays, today: todayIso(now, restaurant.settings.timezone), sale, people, points, shifts: shifts ?? [], isOpen, ajuste: ajustes(days[0]), prevAjuste: ajustes(prevDays[0]), fijo: fijos(days[0]), prevFijo: fijos(prevDays[0]), tipPct: restaurant.settings.tip_pct, fee: cardFee(restaurant.settings), rest: restFraction(restaurant.settings), descuentos: sumaSemana(days[0]), descuentosPrev: sumaSemana(prevDays[0]) });
  return {
    ...panel,
    ...m,
    nominaPctVenta: m.venta === 0 ? null : (m.nomina / m.venta) * 100,
    ventaDiaria: days.map((d, i) => ({
      day: d,
      label: dayLabel.format(new Date(`${d}T00:00:00Z`)).replace(".", ""),
      actual: daily(d),
      anterior: daily(prevDays[i]) || null,
    })),
    ventaSemana: days.map((d) => sale.get(d) ?? { day: d, cash: 0, cash_tips: 0, debit: 0, credit: 0 }),
  };
}
