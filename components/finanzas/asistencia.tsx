"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { CalendarCheck, Minus, Plus, QrCode, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { areaGroups } from "@/components/horarios/horario";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { num } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { avisosDelDia, avisoTexto, type AsistenciaCfg, type Marca } from "@/lib/reglas/asistencia";
import { countableDays, detalleCelda, fillFromShifts, scheduleDiffs, type Shift } from "./cierre";
import { isoWeekday, pointKey, type Person, type Points } from "./types";

type Row = { staff_id: string; day: string; points: number };

const NEXT: Record<number, number> = { 0: 0.5, 0.5: 1, 1: 0 };
const SHOW: Record<number, string> = { 0: "—", 0.5: "½", 1: "1" };
const LABEL: Record<number, string> = { 0: "sin asistencia", 0.5: "medio punto", 1: "un punto" };
const dayLetter = new Intl.DateTimeFormat("es-MX", { weekday: "short", timeZone: "UTC" });
const short = (d: string) => {
  const s = dayLetter.format(new Date(`${d}T00:00:00Z`)).replace(".", "");
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const dayNum = (d: string) => Number(d.slice(8));

export function Asistencia({ slug, restaurantId, people, days, today, closedWeekdays, points, sources, marcas, cfg, tz, shifts, week, asistencias, ajuste, onAjuste, onSaved }: {
  slug: string;
  restaurantId: string;
  people: Person[];
  days: string[];
  today: string;
  closedWeekdays: number[];
  points: Points;
  /** "marcas" si la fila la escribio la base desde las marcas del equipo; "manual" si Andres la toco. */
  sources: Record<string, string>;
  marcas: (Marca & { staff_id: string })[];
  cfg: AsistenciaCfg;
  tz: string;
  shifts: Shift[];
  week: string;
  /** Asistencias de la semana por persona (base 7, ya con el ajuste). */
  asistencias: Record<string, number>;
  /** El ± del dueño por persona: altas y bajas a media semana. */
  ajuste: Record<string, number>;
  onAjuste: (staffId: string, delta: number) => void;
  onSaved: (rows: Row[]) => void;
}) {
  const isClosed = (d: string) => closedWeekdays.includes(isoWeekday(d));
  const open = days.filter((d) => !isClosed(d));
  const [day, setDay] = useState(() => (open.includes(today) ? today : open[0] ?? days[0]));
  const countable = countableDays(days, isClosed, today);
  const diffs = scheduleDiffs(points, shifts, people.map((p) => p.id), countable);
  const groups = areaGroups(people);

  // Cada celda guarda sola: muestra el valor nuevo al instante y, si se toca otra vez mientras guarda,
  // se encola solo el ultimo valor. "Llenar" y las celdas nunca corren a la vez (los refs bloquean en el mismo render).
  const [shown, setShown] = useState<Record<string, number>>({});
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [filling, setFilling] = useState(false);
  const inflight = useRef(new Set<string>());
  const queued = useRef(new Map<string, number>());
  const fillLock = useRef(false);
  const saving = pending.size > 0;
  const mark = () => setPending(new Set(inflight.current));
  const FAIL = "No se pudo guardar la asistencia. Intenta de nuevo.";

  async function save(staffId: string, d: string, next: number): Promise<boolean> {
    const { data, error } = await createClient()
      .from("attendance")
      .upsert({ restaurant_id: restaurantId, staff_id: staffId, day: d, points: next, source: "manual" }, { onConflict: "staff_id,day" })
      .select("staff_id, day, points")
      .single();
    if (error || !data) return false;
    onSaved([{ staff_id: data.staff_id, day: data.day, points: Number(data.points) }]);
    return true;
  }

  // Celdas que Andres ya toco: dejan de mostrar avisos de marcas al instante (si falla el guardado, vuelven).
  const [edited, setEdited] = useState<Set<string>>(new Set());
  const [review, setReview] = useState<{ p: Person; d: string } | null>(null);

  const cycle = (staffId: string, d: string) => setValue(staffId, d, NEXT[shown[pointKey(staffId, d)] ?? points[pointKey(staffId, d)] ?? 0] ?? 0);

  async function setValue(staffId: string, d: string, next: number) {
    const key = pointKey(staffId, d);
    if (fillLock.current) return;
    setEdited((e) => new Set(e).add(key));
    setShown((s) => ({ ...s, [key]: next }));
    if (inflight.current.has(key)) return void queued.current.set(key, next);
    inflight.current.add(key);
    mark();
    let value = next;
    try {
      for (;;) {
        if (!(await save(staffId, d, value))) throw new Error("save");
        const more = queued.current.get(key);
        if (more === undefined) break;
        queued.current.delete(key);
        value = more;
      }
    } catch {
      queued.current.delete(key);
      setEdited((e) => new Set([...e].filter((k) => k !== key)));
      toast.error(FAIL);
    } finally {
      inflight.current.delete(key);
      mark();
      setShown((s) => Object.fromEntries(Object.entries(s).filter(([k]) => k !== key))); // vuelve a lo guardado (o ya coincide con ello)
    }
  }

  // ± de 0.5 en 0.5, como el contador de Olaf Herramientas. Un toque a la vez por persona.
  const ajLock = useRef(new Set<string>());
  const [ajBusy, setAjBusy] = useState<Set<string>>(new Set());
  async function ajustar(p: Person, step: number) {
    if (ajLock.current.has(p.id)) return;
    ajLock.current.add(p.id);
    setAjBusy(new Set(ajLock.current));
    const delta = (ajuste[p.id] ?? 0) + step;
    const { error } = await createClient()
      .from("attendance_adjust")
      .upsert({ restaurant_id: restaurantId, week, staff_id: p.id, delta, updated_at: new Date().toISOString() }, { onConflict: "restaurant_id,week,staff_id" });
    ajLock.current.delete(p.id);
    setAjBusy(new Set(ajLock.current));
    if (error) return void toast.error("No se pudo guardar el ajuste. Intenta de nuevo.");
    onAjuste(p.id, delta);
  }

  async function fill() {
    if (fillLock.current || inflight.current.size > 0) return;
    fillLock.current = true;
    setFilling(true);
    try {
      // Las filas de marcas no cuentan como capturadas y no se tocan (ignoreDuplicates).
      const attendance = Object.keys(points).map((k) => {
        const [staff_id, d] = k.split("|");
        return { staff_id, day: d, source: sources[k] ?? "manual" };
      });
      const captured = new Set(attendance.filter((a) => a.source === "manual").map((a) => a.day));
      if (countable.every((d) => captured.has(d))) return void toast("No hay días sin asistencia hasta hoy");
      const rows = fillFromShifts({ activeIds: people.filter((p) => p.active).map((p) => p.id), shifts, attendance, countable });
      if (rows.length === 0) return void toast("El horario no tiene turnos para esos días");
      const { data, error } = await createClient()
        .from("attendance")
        .upsert(rows.map((r) => ({ ...r, restaurant_id: restaurantId, source: "manual" })), { onConflict: "staff_id,day", ignoreDuplicates: true })
        .select("staff_id, day, points");
      if (error || !data) {
        toast.error(FAIL);
        return;
      }
      onSaved(data.map((r) => ({ staff_id: r.staff_id, day: r.day, points: Number(r.points) })));
      toast(data.length === 1 ? "Se llenó 1 asistencia desde el horario" : `Se llenaron ${data.length} asistencias desde el horario`);
    } catch {
      toast.error(FAIL);
    } finally {
      fillLock.current = false;
      setFilling(false);
    }
  }

  function marcasDe(staffId: string, d: string) {
    const dia = marcas.filter((m) => m.staff_id === staffId && m.day === d);
    const turno = shifts.find((t) => t.staff_id === staffId && t.day === d) ?? null;
    return { dia, avisos: avisosDelDia(dia, turno, cfg, tz, today) };
  }
  const textoAviso = (a: Parameters<typeof avisoTexto>[0], dia: Marca[]) => avisoTexto(a, dia.find((m) => m.result === "lejos")?.distance_m);

  function cell(p: Person, d: string) {
    const key = pointKey(p.id, d);
    const v = shown[key] ?? points[key] ?? 0;
    const wait = pending.has(key);
    const closed = isClosed(d);
    // Una marca en día cerrado se paga: se ve y se puede cambiar.
    const hasRow = key in points;
    const diff = diffs.has(key);
    const { dia, avisos } = marcasDe(p.id, d);
    const conMarcas = sources[key] === "marcas" && !edited.has(key) && dia.length > 0;
    const warn = conMarcas ? avisos : [];
    const gold = diff || warn.length > 0 || (closed && hasRow && v > 0 && sources[key] === "marcas" && !edited.has(key));
    return (
      <button
        type="button"
        disabled={closed && !hasRow}
        onClick={() => (conMarcas ? setReview({ p, d }) : cycle(p.id, d))}
        aria-busy={wait}
        aria-label={`${p.name}, ${short(d).toLowerCase()} ${dayNum(d)}: ${LABEL[v] ?? "un punto"}${warn.map((a) => `, ${textoAviso(a, dia).toLowerCase()}`).join("")}${diff ? ", distinto al horario" : ""}`}
        className="relative inline-flex size-11 items-center justify-center rounded-xl border border-border bg-white text-[15px] font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-busy:opacity-60 disabled:bg-muted disabled:opacity-40 data-[on=true]:border-transparent data-[on=true]:bg-[var(--brand)] data-[on=true]:text-white"
        data-on={v > 0}
      >
        {closed && !hasRow ? "" : SHOW[v] ?? v}
        {gold && <span className="absolute top-1 right-1 size-2 rounded-full bg-ref" aria-hidden />}
      </button>
    );
  }

  const name = (p: Person) => (
    <>
      {p.name}
      {!p.active && <span className="ml-2 text-xs font-normal text-muted-foreground">De baja</span>}
    </>
  );

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="min-h-11" disabled={saving || filling} onClick={fill}>
          <CalendarCheck strokeWidth={1.75} aria-hidden />
          Llenar con el horario
        </Button>
        <Link href={`/pantalla-qr/${slug}`} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
          <QrCode strokeWidth={1.75} aria-hidden />
          Mostrar QR de asistencia
        </Link>
      </div>

      {/* Desde md: persona x dia */}
      <div aria-busy={filling} className="surface hidden overflow-x-auto md:block">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="sticky left-0 z-10 min-w-40 border-b border-border bg-card px-3 py-2 text-left font-medium">Persona</th>
              {days.map((d) => (
                <th key={d} className="border-b border-border px-1 py-2 text-center font-medium">
                  <span className="block">{short(d)}</span>
                  <span className="block tabular-nums">{dayNum(d)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <GroupRows key={g.area} label={g.label} cols={days.length + 1}>
                {g.people.map((p) => (
                  <tr key={p.id}>
                    <td className="sticky left-0 z-10 border-b border-border bg-card px-3 py-1.5 font-medium whitespace-nowrap">{name(p)}</td>
                    {days.map((d) => (
                      <td key={d} className="border-b border-border px-1 py-1.5 text-center">{cell(p, d)}</td>
                    ))}
                  </tr>
                ))}
              </GroupRows>
            ))}
            {people.length === 0 && (
              <tr><td colSpan={days.length + 1} className="px-4 py-6 text-center text-muted-foreground">Todavía no hay personal.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Debajo de md: chips de dia y lista por area */}
      <div aria-busy={filling} className="grid gap-3 md:hidden">
        <ToggleGroup value={[day]} onValueChange={(v) => v[0] && setDay(v[0])} aria-label="Día" spacing={1} className="glass sticky top-2 z-20 w-full p-1.5">
          {days.map((d) => (
            <ToggleGroupItem key={d} value={d} disabled={isClosed(d) && !people.some((p) => pointKey(p.id, d) in points)} className="h-auto min-h-14 min-w-0 flex-1 flex-col gap-0 rounded-xl px-0 py-1.5 hover:bg-white/80 aria-pressed:bg-primary aria-pressed:text-primary-foreground data-[pressed]:bg-primary data-[pressed]:text-primary-foreground">
              <span className="text-xs">{short(d)}</span>
              <span className="text-base tabular-nums">{dayNum(d)}</span>
              {isClosed(d) && <span className="text-[9px] leading-tight">Cerrado</span>}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {groups.map((g) => (
          <div key={g.area} className="surface">
            <p className="border-b border-border px-3 py-2 text-xs font-medium text-muted-foreground">{g.label}</p>
            <ul>
              {g.people.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 border-b border-border px-3 py-1.5 last:border-b-0">
                  <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{name(p)}</span>
                  {cell(p, day)}
                </li>
              ))}
            </ul>
          </div>
        ))}
        {people.length === 0 && <p className="surface p-6 text-center text-sm text-muted-foreground">Todavía no hay personal.</p>}
      </div>

      {review && (() => {
        const { p, d } = review;
        const key = pointKey(p.id, d);
        const { dia, avisos } = marcasDe(p.id, d);
        const v = shown[key] ?? points[key] ?? 0;
        const pick = (value: number) => {
          setReview(null);
          void setValue(p.id, d, value);
        };
        return (
          <Dialog open onOpenChange={(o) => !o && setReview(null)}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{p.name}, {short(d).toLowerCase()} {dayNum(d)}</DialogTitle>
                <DialogDescription>{detalleCelda(dia, tz)}</DialogDescription>
              </DialogHeader>
              {avisos.length > 0 && (
                <ul className="grid gap-1.5">
                  {avisos.map((a) => (
                    <li key={a} className="flex items-center gap-2 rounded-xl bg-ref/15 px-3 py-2 text-sm">
                      <TriangleAlert className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                      {textoAviso(a, dia)}
                    </li>
                  ))}
                </ul>
              )}
              <div className="grid gap-2">
                <Button className="min-h-11" onClick={() => pick(v)}>Está bien</Button>
                <div className="grid grid-cols-3 gap-2">
                  {([["1", 1], ["½", 0.5], ["0", 0]] as const).map(([label, value]) => (
                    <Button key={label} variant="outline" className="min-h-11" aria-label={`Guardar ${LABEL[value]}`} onClick={() => pick(value)}>{label}</Button>
                  ))}
                </div>
              </div>
            </DialogContent>
          </Dialog>
        );
      })()}

      {/* Pago fijo no usa asistencias: no sale aqui. */}
      {people.some((p) => p.fixed_weekly === null) && (
        <section className="surface" aria-labelledby="asis-semana">
          <div className="border-b border-border px-3 py-2">
            <h3 id="asis-semana" className="text-sm font-medium">Asistencias de la semana</h3>
            <p className="text-xs text-muted-foreground">Salen solas: 7 menos faltas. Usa − y + solo si alguien entró o se fue a media semana.</p>
          </div>
          <ul>
            {people.filter((p) => p.fixed_weekly === null).map((p) => {
              const aj = ajuste[p.id] ?? 0;
              const total = asistencias[p.id] ?? 0;
              const busy = ajBusy.has(p.id);
              return (
                <li key={p.id} className="flex items-center justify-between gap-3 border-b border-border px-3 py-1.5 last:border-b-0">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <span className="font-medium">{name(p)}</span>
                    {aj !== 0 && <span className="ml-2 text-xs text-muted-foreground">{`ajuste ${aj > 0 ? "+" : "−"}${num(Math.abs(aj))}`}</span>}
                  </span>
                  <span className="flex shrink-0 items-center gap-1" aria-busy={busy}>
                    <Button variant="outline" size="icon" className="size-11" aria-label={`Quitar media asistencia a ${p.name}`} disabled={busy || aj <= -7 || total <= 0} onClick={() => ajustar(p, -0.5)}>
                      <Minus strokeWidth={1.75} aria-hidden />
                    </Button>
                    <span className="w-10 text-center font-semibold tabular-nums" aria-live="polite">{num(total)}</span>
                    <Button variant="outline" size="icon" className="size-11" aria-label={`Sumar media asistencia a ${p.name}`} disabled={busy || aj >= 7} onClick={() => ajustar(p, 0.5)}>
                      <Plus strokeWidth={1.75} aria-hidden />
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function GroupRows({ label, cols, children }: { label: string; cols: number; children: React.ReactNode }) {
  return (
    <>
      <tr>
        <th colSpan={cols} scope="colgroup" className="border-b border-border bg-muted px-3 py-1.5 text-left text-xs font-medium text-muted-foreground">{label}</th>
      </tr>
      {children}
    </>
  );
}
