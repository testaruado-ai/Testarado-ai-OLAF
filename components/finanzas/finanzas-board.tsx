"use client";

import { useEffect, useEffectEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banknote, ChevronDown, HandCoins, TriangleAlert, Users } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { KpiCard } from "@/components/inicio/kpi-card";
import { MiniBars } from "@/components/inicio/mini-bars";
import { Ring } from "@/components/inicio/ring";
import type { Gasto } from "@/lib/caja";
import { money } from "@/lib/format";
import { ACTUALIZA, useRealtime } from "@/lib/realtime";
import { expectedDays } from "@/lib/reglas/nomina";
import { pctChange, shiftWeek, weekDays } from "@/lib/reglas/semana";
import { dayIncome, dayTone, daySale, saleAverage, weekTotals, type SaleDay } from "@/lib/reglas/ventas";
import type { AsistenciaCfg, Marca } from "@/lib/reglas/asistencia";
import { netPool, tipPool } from "@/lib/reglas/propinas";
import type { Brand } from "@/lib/tenant";
import {
  countableDays, firmadasTexto, pagoSemana, payRows, prevElapsed, payTotals, saleAlertText, saleAlerts, scheduleDiffs, sectionToOpen, stepTone, weekPeople,
  type Mark, type Paid, type Section, type Shift, type Tone,
} from "./cierre";
import { afectaFinanzas, alLlegar } from "./en-vivo";
import { cerrada, reporteSemana } from "./reporte";
import { ReporteVista } from "./reporte-vista";
import { weekWhen } from "../horarios/horario";
import { EquipoDialog } from "./equipo-dialog";
import { FirmasIne } from "./firmas-ine";
import { Pagar } from "./pagar";
import type { Deduction } from "./pagar";
import type { Fiscal } from "./recibo";
import { Asistencia } from "./asistencia";
import { isoWeekday, pointKey, type Person, type Points } from "./types";
import { VentasTab } from "./ventas-tab";
import { WeekPicker } from "./week-picker";

const DOT: Record<Tone, string> = { down: "bg-down", ref: "bg-ref", ok: "bg-ok", none: "bg-muted-foreground/40" };
const GOLD = "bg-ref/15 text-[color-mix(in_oklab,var(--ref)_60%,black)]";
const empty = (day: string): SaleDay => ({ day, cash: 0, cash_tips: 0, debit: 0, credit: 0 });
const dias = (n: number, m: number) => `${n} de ${m} ${m === 1 ? "día" : "días"}`;

/** Estado de la semana: semaforo, tarjetas y secciones se recalculan de aqui al instante, sin recargar. */
/** Pone o quita (null) el número fijo de una persona. */
const conFijo = (x: Record<string, number>, id: string, v: number | null): Record<string, number> =>
  Object.fromEntries([...Object.entries(x).filter(([k]) => k !== id), ...(v === null ? [] : [[id, v] as [string, number]])]);

export function FinanzasBoard({ slug, restaurantId, restaurantName, brand, fiscal, week, fallo, today, initialSection, staff, sales: initialSales, prevSales, points: initialPoints, sources: initialSources, marcas, asistenciaCfg, timezone, prevPoints, shifts, prevShifts, paid: initialPaid, prevPaid, ajuste: initialAjuste, prevAjuste, closedWeekdays, tipPct, fee, rest, tipAjuste: initialTipAjuste, prevTipAjuste, fijo: initialFijo, prevFijo, tipFijo: initialTipFijo, prevTipFijo, deductions: initialDeductions, prevDeductions, gastos }: {
  slug: string;
  restaurantId: string;
  restaurantName: string;
  brand: Brand;
  fiscal?: Fiscal; // razón social y RFC de Ajustes, para los recibos
  week: string;
  /** Alguna consulta de la página no cargó: no se aplica nada a medias y Pagar no deja marcar. */
  fallo: boolean;
  today: string;
  initialSection: Section | null;
  staff: Person[];
  sales: SaleDay[];
  prevSales: SaleDay[];
  points: Points;
  /** Quien escribio cada asistencia: "marcas" (la base, desde las marcas del equipo) o "manual". */
  sources: Record<string, string>;
  marcas: (Marca & { staff_id: string })[];
  asistenciaCfg: AsistenciaCfg;
  timezone: string;
  prevPoints: Points;
  shifts: Shift[];
  prevShifts: Mark[];
  paid: Paid[];
  prevPaid: Paid[];
  ajuste: Record<string, number>;
  prevAjuste: Record<string, number>;
  closedWeekdays: number[];
  tipPct: number;
  /** Comisión de la terminal, en fracción: se quita del ingreso antes de sacar la bolsa. */
  fee: number;
  rest: number; // fraccion extra por falta (0 = regla apagada)
  tipAjuste: Record<string, number>;
  prevTipAjuste: Record<string, number>;
  /** Asistencias y puntos de propina que el dueño dejó fijos (mandan sobre el cálculo). */
  fijo: Record<string, number>;
  prevFijo: Record<string, number>;
  tipFijo: Record<string, number>;
  prevTipFijo: Record<string, number>;
  deductions: Deduction[];
  prevDeductions: Deduction[];
  gastos: Gasto[];
}) {
  const [sales, setSales] = useState(() => Object.fromEntries(initialSales.map((s) => [s.day, s])));
  const [points, setPoints] = useState(initialPoints);
  const [sources, setSources] = useState(initialSources);
  const [paid, setPaid] = useState(initialPaid);
  const [ajuste, setAjuste] = useState(initialAjuste);
  const [tipAjuste, setTipAjuste] = useState(initialTipAjuste);
  const [fijo, setFijo] = useState(initialFijo);
  const [tipFijo, setTipFijo] = useState(initialTipFijo);
  const [deductions, setDeductions] = useState(initialDeductions);

  // En vivo. Cuando el equipo cambia algo (queda en Actividad: marcas del QR, cortes, pagos, descuentos), al volver a la
  // pestaña o cuando el asistente hace algo, se pide la pantalla otra vez y se toman los datos del servidor.
  // `pedido`: null = nada pendiente; 0 = programado; mayor que 0 = la hora en que se pidió. Mientras no es null, Pagar espera.
  const router = useRouter();
  const [visto, setVisto] = useState(initialPaid);
  const [pedido, setPedido] = useState<number | null>(null);
  const [escrito, setEscrito] = useState(0); // último guardado hecho desde esta pantalla
  const tocar = () => setEscrito(Date.now());
  if (visto !== initialPaid) {
    setVisto(initialPaid); // llegaron datos del servidor
    const que = alLlegar(pedido, escrito, fallo);
    if (que === "aplicar") {
      setSales(Object.fromEntries(initialSales.map((s) => [s.day, s])));
      setPoints(initialPoints);
      setSources(initialSources);
      setPaid(initialPaid);
      setAjuste(initialAjuste);
      setTipAjuste(initialTipAjuste);
      setFijo(initialFijo);
      setTipFijo(initialTipFijo);
      setDeductions(initialDeductions);
      setPedido(null);
    } else if (que === "repetir") setPedido(0);
    else if (que === "soltar") setPedido(null);
  }
  const refrescar = () => {
    if (document.visibilityState === "visible") setPedido(0);
  };
  const lanzar = useEffectEvent(() => {
    // Sin red, router.refresh() termina recargando la página entera (y se pierde lo que se esté tecleando): mejor no pedir.
    if (!navigator.onLine) return void setPedido(null);
    setPedido(Date.now());
    router.refresh();
  });
  const alAviso = useEffectEvent(refrescar);
  useEffect(() => {
    if (pedido === null) return;
    // Programado: junta los cambios de 600 ms. Pedido: si no llega respuesta (sin señal), a los 10 s deja de esperar.
    const t = pedido === 0 ? setTimeout(lanzar, 600) : setTimeout(() => setPedido(null), 10_000);
    return () => clearTimeout(t);
  }, [pedido]);
  useEffect(() => {
    const aviso = () => alAviso();
    window.addEventListener(ACTUALIZA, aviso);
    return () => window.removeEventListener(ACTUALIZA, aviso);
  }, []);
  useRealtime("actividad", restaurantId, (p) => afectaFinanzas((p.new as { tipo?: unknown } | null)?.tipo) && refrescar(), refrescar);
  // La señal de 0056: venta, asistencia, ajustes, descuentos y pagos hechos desde otro aparato (Actividad no los anota).
  // Un guardado hecho aquí deja su propia señal: en los 2.5 s siguientes no se atiende, para no pausar Pagar tras cada casilla.
  useRealtime("pulsos", restaurantId, (p) => (p.new as { tema?: string } | null)?.tema === "finanzas" && Date.now() - escrito > 2500 && refrescar());
  const reduce = useReducedMotion();
  const days = weekDays(week);
  const prevDays = weekDays(shiftWeek(week, -1));
  const closed = (d: string) => closedWeekdays.includes(isoWeekday(d));
  const countable = countableDays(days, closed, today);
  const isOpen = (d: string) => !closed(d);
  const current = days.includes(today);

  const saleRows = days.map((d) => sales[d] ?? empty(d));
  const weekSale = weekTotals(saleRows).total;
  const weekIncome = weekTotals(saleRows).ingreso; // venta y propinas: la base de la bolsa
  const attended = new Set(Object.keys(points).map((k) => k.split("|")[1]));
  const people = weekPeople(staff, points, days, paid.map((p) => p.staff_id));
  const expected = expectedDays(shifts, isOpen, today);
  const grossPool = tipPool(weekIncome, tipPct, fee);
  // El mismo cálculo que usa el asistente para pagar (cierre.ts): pantalla y asistente nunca dan montos distintos.
  const pay = pagoSemana({ staff, sales: saleRows, points, shifts, paid, ajuste, tipAjuste, fijo, tipFijo, deductions: deductions.map((d) => d.amount), days, today, closed, tipPct, rest, fee });
  const { pool } = pay; // bolsa neta: la que se reparte
  const totals = payTotals(pay.rows);

  // Semana pasada: misma regla (lo pagado tal cual, lo demas con los sueldos de hoy).
  // En la semana en curso, venta y propinas se comparan solo con los mismos dias transcurridos.
  const sameDays = prevElapsed(days, prevDays, today);
  const prevSale = weekTotals(prevSales).total;
  const prevSaleSame = weekTotals(prevSales.filter((s) => sameDays.includes(s.day))).total;
  const prevDeduct = prevDeductions.map((d) => d.amount);
  const prevPool = netPool(tipPool(weekTotals(prevSales).ingreso, tipPct, fee), prevDeduct);
  const prevPoolSame = netPool(tipPool(weekTotals(prevSales.filter((s) => sameDays.includes(s.day))).ingreso, tipPct, fee), prevDeduct);
  const prevPay = payRows({
    people: weekPeople(staff, prevPoints, prevDays, prevPaid.map((p) => p.staff_id)),
    points: prevPoints,
    days: prevDays,
    pool: prevPool,
    paid: prevPaid,
    expected: expectedDays(prevShifts, isOpen, today),
    ajuste: prevAjuste,
    rest,
    tipAjuste: prevTipAjuste,
    fijo: prevFijo,
    tipFijo: prevTipFijo,
  });
  const prevTotals = payTotals(prevPay.rows);

  const ventaDays = countable.filter((d) => daySale(sales[d] ?? empty(d)) > 0).length;
  const asistDays = countable.filter((d) => attended.has(d)).length;
  const tones = { venta: stepTone(ventaDays, countable.length), asistencia: stepTone(asistDays, countable.length), pagado: stepTone(totals.paid + totals.propinaPaid, totals.payable + totals.propinaPayable) };
  const diffs = scheduleDiffs(points, shifts, people.map((p) => p.id), countable).size;

  const [open, setOpen] = useState<Section | null>(() => initialSection ?? sectionToOpen(tones));

  function choose(s: Section | null, scroll = false) {
    setOpen(s);
    const url = new URL(window.location.href);
    url.searchParams.delete("tab");
    if (s) url.searchParams.set("seccion", s);
    else url.searchParams.delete("seccion");
    window.history.replaceState(null, "", url);
    if (scroll && s) setTimeout(() => document.getElementById(`s-${s}`)?.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" }), 50);
  }

  const light: { key: Exclude<Section, "reporte">; title: string; tone: Tone; text: string }[] = [
    { key: "venta", title: "Venta", tone: tones.venta, text: dias(ventaDays, countable.length) },
    { key: "asistencia", title: "Asistencia", tone: tones.asistencia, text: dias(asistDays, countable.length) },
    { key: "pagar", title: "Pagado", tone: tones.pagado, text: `Nómina ${totals.paid}/${totals.payable} · Propina ${totals.propinaPaid}/${totals.propinaPayable}` },
  ];

  // Tarjetas iguales a las de Inicio: barras por dia (azul fuerte / rojo flojo contra el promedio) y anillo de nomina sobre venta.
  const daily = days.map((d) => daySale(sales[d] ?? empty(d)));
  const avg = saleAverage(daily);
  const reporte = reporteSemana({
    porDia: days.map((day, n) => ({ day, total: daily[n], cerrado: closed(day), bebidas: sales[day]?.bebidas })),
    previa: current ? prevSaleSame : prevSale,
    faltan: countable.length - ventaDays,
    gastos,
    sueldos: totals.nomina,
    propinas: totals.propina,
  });
  const enCurso = current && !cerrada(week, new Date(), timezone);

  const icon = { strokeWidth: 1.75, "aria-hidden": true } as const;

  const headers: Record<Section, string> = {
    venta: `Venta · ${money(weekSale)} · ${dias(ventaDays, countable.length)}`,
    asistencia: `Asistencia · ${dias(asistDays, countable.length)}${diffs > 0 ? ` · ${diffs} ${diffs === 1 ? "distinto" : "distintos"} al horario` : ""}`,
    reporte: `Reporte · Utilidad estimada ${money(reporte.indicadores.utilidad)}`,
    pagar: `Pagar · Nómina ${totals.paid} de ${totals.payable} · Propina ${totals.propinaPaid} de ${totals.propinaPayable}${totals.signed + totals.propinaSigned > 0 ? ` · ${firmadasTexto(totals.signed, totals.propinaSigned)}` : ""}`,
  };
  // Propina de la semana pasada sin pagar: solo se avisa viendo la semana en curso.
  const prevTipsDue = current ? prevPaid.filter((p) => p.propina > 0 && !p.propina_paid_at).length : 0;
  const alerts = saleAlerts(saleRows, countable);

  const body: Record<Section, React.ReactNode> = {
    venta: (
      <div className="grid gap-3 p-3">
        {alerts.length > 0 && (
          <ul className="grid gap-2">
            {alerts.map((a) => (
              <li key={`${a.day}${a.kind}`} className={`flex items-start gap-2 rounded-xl px-3 py-2 text-sm ${GOLD}`}>
                <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                {saleAlertText(a)}
              </li>
            ))}
          </ul>
        )}
        <VentasTab
          restaurantId={restaurantId}
          days={days}
          sales={sales}
          closedWeekdays={closedWeekdays}
          onSaved={(day, field, v) => {
            tocar();
            setSales((s) => ({ ...s, [day]: { ...(s[day] ?? empty(day)), [field]: v } }));
          }}
        />
      </div>
    ),
    asistencia: (
      <div className="p-3">
        <Asistencia
          restaurantId={restaurantId}
          people={people}
          days={days}
          today={today}
          closedWeekdays={closedWeekdays}
          points={points}
          sources={sources}
          marcas={marcas}
          cfg={asistenciaCfg}
          tz={timezone}
          shifts={shifts}
          week={week}
          asistencias={pay.asistencias}
          ajuste={ajuste}
          puntos={pay.puntos}
          tipAjuste={tipAjuste}
          fijo={fijo}
          tipFijo={tipFijo}
          onAjuste={(id, a) => {
            tocar();
            setAjuste((x) => ({ ...x, [id]: a.delta }));
            setTipAjuste((x) => ({ ...x, [id]: a.tipDelta }));
            setFijo((x) => conFijo(x, id, a.total));
            setTipFijo((x) => conFijo(x, id, a.tipTotal));
          }}
          onSaved={(rows) => {
            tocar();
            setSources((s) => ({ ...s, ...Object.fromEntries(rows.map((r) => [pointKey(r.staff_id, r.day), "manual"])) }));
            setPoints((p) => ({ ...p, ...Object.fromEntries(rows.map((r) => [pointKey(r.staff_id, r.day), r.points])) }));
          }}
        />
      </div>
    ),
    pagar: (
      <Pagar
        rest={rest}
        restaurantId={restaurantId}
        restaurantName={restaurantName}
        brand={brand}
        fiscal={fiscal}
        week={week}
        days={days}
        rows={pay.rows}
        points={points}
        expected={expected}
        ajuste={ajuste}
        fijo={fijo}
        pointValue={pay.pointValue}
        totalPoints={pay.totalPoints}
        pool={pool}
        grossPool={grossPool}
        deductions={deductions}
        onDeductionAdded={(d) => {
          tocar();
          setDeductions((a) => [...a.filter((x) => x.id !== d.id), d]); // sin repetir si un refresco ya lo trajo
        }}
        onDeductionRemoved={(id) => {
          tocar();
          setDeductions((a) => a.filter((d) => d.id !== id));
        }}
        ingreso={weekIncome}
        fee={fee}
        tipPct={tipPct}
        salesComplete={countable.length === ventaDays}
        missingSaleDays={countable.length - ventaDays}
        enCurso={enCurso}
        reciboEnCurso={today < days[days.length - 1]}
        espera={fallo ? "No se pudieron leer todos los datos. Recarga la página antes de pagar." : pedido !== null ? "Actualizando los datos…" : ""}
        onPaid={(p, id) => {
          tocar();
          setPaid((a) => [...a.filter((x) => x.staff_id !== id), ...(p ? [p] : [])]);
        }}
        equipo={<EquipoDialog restaurantId={restaurantId} staff={staff} />}
      />
    ),
    reporte: <ReporteVista reporte={reporte} enCurso={enCurso} rango={weekWhen(days).replace(/^semana del /, "")} restaurantName={restaurantName} brand={brand} />,
  };

  return (
    <div className="grid gap-4">
      <WeekPicker slug={slug} week={week} />

      {prevTipsDue > 0 && (
        <Link href={`/${slug}/finanzas?semana=${shiftWeek(week, -1)}&seccion=pagar`} className={`flex min-h-11 items-start gap-2 rounded-xl px-3 py-2 text-sm ${GOLD}`}>
          <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          {`Falta pagar la propina de la semana pasada: ${prevTipsDue} ${prevTipsDue === 1 ? "persona" : "personas"}`}
        </Link>
      )}

      <div className="glass grid grid-cols-3 gap-2 p-2">
        {light.map(({ key, title, tone, text }) => (
          <button
            key={key}
            type="button"
            onClick={() => choose(key, true)}
            className="tocable min-h-11 rounded-xl px-2 py-2 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="flex items-center gap-1.5 text-sm font-medium">
              <span className={`size-2.5 shrink-0 rounded-full ${DOT[tone]}`} aria-hidden />
              {title}
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">{tone === "none" ? "—" : text}</span>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <KpiCard
          label="Venta"
          value={weekSale}
          format="money"
          deltaPct={pctChange(weekSale, current ? prevSaleSame : prevSale)}
          spark={<MiniBars values={daily} tones={daily.map((v) => dayTone(v, avg))} />}
          icon={<Banknote {...icon} />}
        />
        <KpiCard
          label="Propinas"
          value={pool}
          format="money"
          deltaPct={pctChange(pool, current ? prevPoolSame : prevPool)}
          spark={<MiniBars values={saleRows.map((r) => tipPool(dayIncome(r), tipPct, fee))} />}
          hint={`Punto ${money(pay.pointValue)}`}
          icon={<HandCoins {...icon} />}
        />
        <div className="col-span-2 lg:col-span-1 [&>*]:h-full">
          <KpiCard
            label="Nómina"
            value={totals.nomina}
            format="money"
            deltaPct={current ? undefined : pctChange(totals.nomina, prevTotals.nomina)}
            invert
            hint={current ? "Semana en curso" : undefined}
            ring={weekSale > 0 ? <Ring pct={(totals.nomina / weekSale) * 100} tone="ref" caption="de la venta" /> : undefined}
            icon={<Users {...icon} />}
          />
        </div>
      </div>

      {(["venta", "asistencia", "pagar", "reporte"] as const).map((s) => {
        const isOpen = open === s;
        return (
          <section key={s} id={`s-${s}`} className="surface scroll-mt-2">
            <h2>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`sec-${s}`}
                onClick={() => choose(isOpen ? null : s, !isOpen)}
                className={`tocable flex min-h-[60px] w-full items-center gap-3 bg-card px-4 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${isOpen ? "rounded-t-2xl border-b border-border" : "rounded-2xl"}`}
              >
                <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{headers[s]}</span>
                <ChevronDown strokeWidth={1.75} className={`size-5 shrink-0 text-brand transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden />
              </button>
            </h2>
            {isOpen && <div id={`sec-${s}`}>{body[s]}</div>}
          </section>
        );
      })}

      <FirmasIne slug={slug} week={week} nominas={paid.filter((p) => p.signed_firma).length} propinas={paid.filter((p) => p.propina_signed_firma).length} />
    </div>
  );
}
