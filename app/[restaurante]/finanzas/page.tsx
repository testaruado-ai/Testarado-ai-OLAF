import type { Gasto } from "@/lib/caja";
import { FinanzasBoard } from "@/components/finanzas/finanzas-board";
import { defaultWeek, sectionFromParams, type Paid } from "@/components/finanzas/cierre";
import { isoWeekday, pointKey, type Points } from "@/components/finanzas/types";
import { PageHeader } from "@/components/shell/page-header";
import { restFraction } from "@/lib/reglas/nomina";
import { cardFee } from "@/lib/reglas/propinas";
import { asistenciaCfg, type Marca } from "@/lib/reglas/asistencia";
import { parseWeek, shiftWeek, todayIso, weekDays, weekStart } from "@/lib/reglas/semana";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

export default async function Page({ params, searchParams }: {
  params: Promise<{ restaurante: string }>;
  searchParams: Promise<{ semana?: string; seccion?: string; tab?: string }>;
}) {
  const { restaurant } = await requireModule((await params).restaurante, "finanzas"); // solo dueno: si no, 404
  const sp = await searchParams;
  const { timezone } = restaurant.settings;
  const today = todayIso(new Date(), timezone);
  const closed = (d: string) => restaurant.settings.closed_weekdays.includes(isoWeekday(d));
  // Sin ?semana=: la actual, o la anterior si aun no tiene dias contables (lunes cerrado).
  const week = parseWeek(sp.semana, defaultWeek(weekStart(new Date(), timezone), today, closed));
  const prev = shiftWeek(week, -1);
  const days = weekDays(week);
  const prevDays = weekDays(prev);
  const supabase = await createClient();
  const rid = restaurant.id;

  const respuestas = await Promise.all([
    supabase.from("sales_days").select("day, cash, cash_tips, debit, credit, credit_tips, debit_tips, bebidas").eq("restaurant_id", rid).in("day", [...prevDays, ...days]),
    // Sin filtrar por activo: quien se dio de baja pero tiene asistencia o pago esa semana sigue saliendo.
    supabase.from("staff").select("id, name, apellido_paterno, apellido_materno, area, weekly_salary, fixed_weekly, gets_tips, active, user_id, tip_offset").eq("restaurant_id", rid).order("name"),
    supabase.from("attendance").select("staff_id, day, points, source").eq("restaurant_id", rid).in("day", [...prevDays, ...days]),
    supabase.from("shifts").select("staff_id, day, starts_at").eq("restaurant_id", rid).in("day", [...prevDays, ...days]),
    supabase.from("week_payments").select("staff_id, week, dias, puntos, nomina, propina, sueldo_semanal, pago_fijo, bolsa, puntos_total, signed_at, signed_name, propina_paid_at, signed_firma, propina_signed_at, propina_signed_name, propina_signed_firma, signed_asistencia, signed_turnos, signed_ajuste").eq("restaurant_id", rid).in("week", [week, prev]),
    supabase.from("attendance_adjust").select("staff_id, week, delta, tip_delta, total, tip_total").eq("restaurant_id", rid).in("week", [week, prev]),
    // Ordenadas por hora: las reglas de avisos suponen marcas en orden.
    supabase.from("attendance_marks").select("staff_id, day, kind, at, result, distance_m").eq("restaurant_id", rid).in("day", days).order("at"),
    supabase.from("tip_deductions").select("id, week, amount, note").eq("restaurant_id", rid).in("week", [week, prev]).order("created_at"),
    supabase.from("gastos").select("id, day, monto, concepto, categoria, origen, foto, creado_por, created_at").eq("restaurant_id", rid).in("day", days).order("day").order("created_at"),
  ]);
  const [{ data: sales }, { data: staff }, { data: att }, { data: shifts }, { data: paid }, { data: adj }, { data: marks }, { data: desc }, { data: gastos }] = respuestas;
  const fallo = respuestas.some((r) => r.error);

  const toSale = (s: NonNullable<typeof sales>[number]) => ({ day: s.day, cash: Number(s.cash), cash_tips: Number(s.cash_tips), debit: Number(s.debit), credit: Number(s.credit), credit_tips: Number(s.credit_tips ?? 0), debit_tips: Number(s.debit_tips ?? 0), bebidas: s.bebidas === null ? null : Number(s.bebidas) });
  const points: Points = {};
  const prevPoints: Points = {};
  const sources: Record<string, string> = {};
  for (const a of att ?? []) {
    (prevDays.includes(a.day) ? prevPoints : points)[pointKey(a.staff_id, a.day)] = Number(a.points);
    sources[pointKey(a.staff_id, a.day)] = a.source;
  }
  const num = (x: number | string | null) => (x === null ? null : Number(x));
  const ajustes = (w: string) => Object.fromEntries((adj ?? []).filter((a) => a.week === w).map((a) => [a.staff_id, Number(a.delta)]));
  const tipAjustes = (w: string) => Object.fromEntries((adj ?? []).filter((a) => a.week === w).map((a) => [a.staff_id, Number(a.tip_delta)]));
  // El número que el dueño dejó fijo; sin fijar (null) no entra al mapa.
  const fijos = (w: string, col: "total" | "tip_total") => Object.fromEntries((adj ?? []).filter((a) => a.week === w && a[col] != null).map((a) => [a.staff_id, Number(a[col])]));
  const toPaid = (p: NonNullable<typeof paid>[number]) => ({
    staff_id: p.staff_id, dias: Number(p.dias), puntos: Number(p.puntos), nomina: Number(p.nomina), propina: Number(p.propina),
    sueldo_semanal: num(p.sueldo_semanal), pago_fijo: p.pago_fijo, bolsa: num(p.bolsa), puntos_total: num(p.puntos_total), signed_at: p.signed_at, signed_name: p.signed_name, signed_firma: p.signed_firma, propina_paid_at: p.propina_paid_at,
    propina_signed_at: p.propina_signed_at, propina_signed_name: p.propina_signed_name, propina_signed_firma: p.propina_signed_firma,
    signed_asistencia: p.signed_asistencia as Paid["signed_asistencia"], signed_turnos: p.signed_turnos as Paid["signed_turnos"], signed_ajuste: num(p.signed_ajuste),
  });

  const descuentos = (w: string) => (desc ?? []).filter((d) => d.week === w).map((d) => ({ id: d.id, amount: Number(d.amount), note: d.note }));

  return (
    <>
      <PageHeader title="Finanzas" subtitle="Cierre de la semana" />
      <FinanzasBoard
        key={week}
        fallo={fallo}
        slug={restaurant.slug}
        restaurantId={rid}
        restaurantName={restaurant.name}
        brand={restaurant.brand}
        week={week}
        today={today}
        initialSection={sectionFromParams(sp)}
        staff={(staff ?? []).map((p) => ({ ...p, weekly_salary: Number(p.weekly_salary), fixed_weekly: p.fixed_weekly === null ? null : Number(p.fixed_weekly), tip_offset: Number(p.tip_offset) }))}
        sales={(sales ?? []).filter((s) => days.includes(s.day)).map(toSale)}
        prevSales={(sales ?? []).filter((s) => prevDays.includes(s.day)).map(toSale)}
        points={points}
        sources={sources}
        marcas={(marks ?? []) as (Marca & { staff_id: string })[]}
        asistenciaCfg={asistenciaCfg(restaurant.settings)}
        timezone={timezone}
        prevPoints={prevPoints}
        shifts={(shifts ?? []).filter((s) => days.includes(s.day))}
        prevShifts={(shifts ?? []).filter((s) => prevDays.includes(s.day))}
        paid={(paid ?? []).filter((p) => p.week === week).map(toPaid)}
        prevPaid={(paid ?? []).filter((p) => p.week === prev).map(toPaid)}
        ajuste={ajustes(week)}
        prevAjuste={ajustes(prev)}
        closedWeekdays={restaurant.settings.closed_weekdays}
        fiscal={{ razon_social: restaurant.settings.razon_social, rfc: restaurant.settings.rfc }}
        tipPct={restaurant.settings.tip_pct}
        fee={cardFee(restaurant.settings)}
        rest={restFraction(restaurant.settings)}
        tipAjuste={tipAjustes(week)}
        prevTipAjuste={tipAjustes(prev)}
        fijo={fijos(week, "total")}
        prevFijo={fijos(prev, "total")}
        tipFijo={fijos(week, "tip_total")}
        prevTipFijo={fijos(prev, "tip_total")}
        deductions={descuentos(week)}
        prevDeductions={descuentos(prev)}
        gastos={(gastos ?? []).map((g) => ({ ...g, monto: Number(g.monto) })) as Gasto[]}
      />
    </>
  );
}
