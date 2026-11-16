"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CopyPlus, Eraser, FileText } from "lucide-react";
import { toast } from "sonner";
import { WeekPicker } from "@/components/finanzas/week-picker";
import { isoWeekday } from "@/components/finanzas/types";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { longDateEs } from "@/components/vinos/order-doc";
import { PdfReady } from "@/components/vinos/pdf-ready";
import { weekDays } from "@/lib/reglas/semana";
import { createClient } from "@/lib/supabase/client";
import type { Brand } from "@/lib/tenant";
import { SugerirDialog } from "./sugerir-dialog";
import { CIERRE, TIMES, areaGroups, copyFromPrevious, daySummary, defaultEnd, endOptions, weekWhen, weekdayEs, type Person, type Shift } from "./horario";

const REST = "Descansa";
// Dia sin ningun turno: todavia no hay horario, no es que todos descansen.
const NONE = "/";
const OK_TEXT = "text-[color-mix(in_oklab,var(--ok)_65%,black)]";
const items = (list: string[]) => list.map((t) => ({ value: t, label: t }));
const entryItems = (rest: string) => [{ value: REST, label: rest }, ...items(TIMES)];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const key = (id: string, day: string) => `${id}|${day}`;
const dayNum = (iso: string) => Number(iso.slice(8));
const short = (iso: string) => cap(weekdayEs(iso).slice(0, 3));

type Props = {
  restaurantId: string;
  restaurantName: string;
  brand: Brand;
  slug: string;
  week: string;
  timezone: string;
  initialDay: string;
  closedWeekdays: number[];
  people: Person[];
  shifts: Shift[];
  prevShifts: Shift[];
  isOwner: boolean;
};

export function HorarioBoard({ restaurantId, restaurantName, brand, slug, week, timezone, initialDay, closedWeekdays, people, shifts: initial, prevShifts, isOwner }: Props) {
  const router = useRouter();
  const days = useMemo(() => weekDays(week), [week]);
  const isClosed = (d: string) => closedWeekdays.includes(isoWeekday(d));
  const [day, setDay] = useState(initialDay);
  const [shifts, setShifts] = useState(initial);
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) { // datos nuevos del servidor (router.refresh)
    setSeen(initial);
    setShifts(initial);
  }
  const [busy, setBusy] = useState<Set<string>>(new Set()); // celdas con escritura en vuelo
  const [working, setWorking] = useState(false);
  const [pdfBusy, setPdfBusy] = useState<"dia" | "semana" | null>(null);
  const [ready, setReady] = useState<{ file: File; text: string } | null>(null);

  const at = useMemo(() => new Map(shifts.map((s) => [key(s.staff_id, s.day), s])), [shifts]);
  const sum = daySummary(people, shifts, day);
  const restLabel = sum.on ? REST : NONE;
  const entry = entryItems(restLabel);
  const planned = new Set(shifts.map((s) => s.day));
  const groups = areaGroups(people);
  const closed = isClosed(day);

  function selectDay(d: string) {
    setDay(d);
    window.history.replaceState(null, "", `/${slug}/horarios?semana=${week}&dia=${d}`);
  }

  /** Guarda una celda: optimista, con la fila bloqueada mientras escribe; si falla vuelve a lo anterior. */
  async function save(p: Person, next: { starts_at: string; ends_at: string | null } | null) {
    const k = key(p.id, day);
    const d = day;
    const before = at.get(k);
    const put = (row: Shift | undefined) => (all: Shift[]) => {
      const rest = all.filter((s) => !(s.staff_id === p.id && s.day === d));
      return row ? [...rest, row] : rest;
    };
    setBusy((b) => new Set(b).add(k));
    setShifts(put(next ? { staff_id: p.id, day: d, ...next } : undefined));
    const q = createClient().from("shifts");
    const { error } = next
      ? await q.upsert({ restaurant_id: restaurantId, staff_id: p.id, day: d, ...next }, { onConflict: "restaurant_id,staff_id,day" })
      : await q.delete().eq("restaurant_id", restaurantId).eq("staff_id", p.id).eq("day", d);
    setBusy((b) => {
      const n = new Set(b);
      n.delete(k);
      return n;
    });
    if (error) {
      setShifts(put(before));
      toast.error("No se pudo guardar. Intenta de nuevo.");
      return;
    }
    router.refresh();
  }

  function setEntry(p: Person, v: string) {
    if (v === REST) return save(p, null);
    const cur = at.get(key(p.id, day));
    // Conserva la salida si sigue siendo posterior a la nueva entrada; Cierre (null) siempre lo es.
    const keep = cur && (cur.ends_at === null || cur.ends_at > v);
    return save(p, { starts_at: v, ends_at: keep ? cur.ends_at : defaultEnd(v) });
  }

  async function copyLast() {
    const rows = copyFromPrevious(people, prevShifts, shifts, days, isClosed);
    if (!rows.length) return toast("No había huecos que llenar");
    setWorking(true);
    const { error } = await createClient().from("shifts").insert(rows.map((r) => ({ restaurant_id: restaurantId, ...r })));
    setWorking(false);
    if (error) return toast.error("No se pudo guardar. Intenta de nuevo.");
    setShifts((all) => [...all, ...rows]);
    toast(`Se copiaron ${rows.length} turnos`);
    router.refresh();
  }

  async function clearDay() {
    // Solo el personal del roster: los turnos de personal inactivo no se ven ni se pueden deshacer.
    const ids = people.map((p) => p.id);
    const removed = shifts.filter((s) => s.day === day && ids.includes(s.staff_id));
    setWorking(true);
    const { error } = await createClient().from("shifts").delete().eq("restaurant_id", restaurantId).eq("day", day).in("staff_id", ids);
    setWorking(false);
    if (error) return toast.error("No se pudo guardar. Intenta de nuevo.");
    setShifts((all) => all.filter((s) => s.day !== day || !ids.includes(s.staff_id)));
    router.refresh();
    toast("Se limpió el día", {
      duration: 10_000,
      action: {
        label: "Deshacer",
        onClick: async () => {
          const { error: e } = await createClient().from("shifts").upsert(removed.map((r) => ({ restaurant_id: restaurantId, ...r })), { onConflict: "restaurant_id,staff_id,day", ignoreDuplicates: true });
          if (e) return toast.error("No se pudo deshacer.");
          setShifts((all) => [...all, ...removed]);
          router.refresh();
        },
      },
    });
  }

  // react-pdf se carga solo aqui para no entrar al bundle inicial.
  async function pdf(kind: "dia" | "semana") {
    setPdfBusy(kind);
    try {
      const { horarioPdfFile } = await import("./horario-pdf");
      const d = kind === "dia" ? [day] : days;
      const file = await horarioPdfFile({ restaurant: restaurantName, brand, kind, days: d, closed: d.map(isClosed), people, shifts });
      const when = kind === "dia" ? `${weekdayEs(d[0])} ${longDateEs(d[0])}` : weekWhen(d);
      setReady({ file, text: `Horario de ${restaurantName} – ${when}` });
    } catch {
      toast.error("No se pudo crear el PDF. Intenta de nuevo.");
    }
    setPdfBusy(null);
  }

  const tiles = [
    { label: "En turno", n: sum.on, dot: "bg-foreground/30", text: "" },
    { label: "Al cierre", n: sum.closing, dot: "bg-ok", text: OK_TEXT },
    { label: "Descansan", n: sum.resting, dot: "bg-foreground/15", text: "" },
  ];
  const trigger = "bg-white text-base data-[size=default]:h-11 px-2";

  return (
    <div className="grid min-w-0 gap-5">
      <WeekPicker slug={slug} week={week} path="horarios" />
      <div className="grid min-w-0 gap-5">
        <section className="grid min-w-0 content-start gap-4">
          {/* Barra de dias en vidrio, fija al bajar como la cabecera de Pedido; el dia elegido va en olivo */}
          <ToggleGroup value={[day]} onValueChange={(v) => v[0] && selectDay(v[0])} aria-label="Día" spacing={1} className="glass sticky top-2 z-20 w-full p-1.5">
            {days.map((d) => (
              <ToggleGroupItem key={d} value={d} disabled={isClosed(d)} className="h-auto min-h-14 min-w-0 flex-1 flex-col gap-0 rounded-xl px-0 py-1.5 hover:bg-white/80 aria-pressed:bg-primary aria-pressed:text-primary-foreground data-[pressed]:bg-primary data-[pressed]:text-primary-foreground">
                <span className="text-xs">{short(d)}</span>
                <span className="text-base tabular-nums">{dayNum(d)}</span>
                {isClosed(d) && <span className="text-[9px] leading-tight">Cerrado</span>}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>

          {people.length === 0 ? (
            <p className="surface p-6 text-center text-sm text-muted-foreground">
              Todavía no hay personal.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2">
                {tiles.map((t) => (
                  <div key={t.label} className="surface p-3">
                    <p className={`font-display text-2xl tabular-nums ${t.text}`}>{closed ? "–" : t.n}</p>
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className={`size-2 shrink-0 rounded-full ${t.dot}`} aria-hidden />
                      {t.label}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                {isOwner && (
                  <>
                    <Button variant="outline" className="h-auto min-h-11 whitespace-normal" disabled={working} onClick={copyLast}>
                      <CopyPlus strokeWidth={1.75} aria-hidden />
                      Copiar semana pasada
                    </Button>
                    <SugerirDialog restaurantId={restaurantId} restaurantName={restaurantName} brand={brand} slug={slug} timezone={timezone} closedWeekdays={closedWeekdays} people={people} />
                    <Button variant="outline" className="h-auto min-h-11 whitespace-normal" disabled={working || closed || sum.on === 0} onClick={clearDay}>
                      <Eraser strokeWidth={1.75} aria-hidden />
                      Limpiar día
                    </Button>
                  </>
                )}
                <Button variant="outline" className="h-auto min-h-11 whitespace-normal" disabled={pdfBusy !== null} onClick={() => pdf("dia")}>
                  <FileText strokeWidth={1.75} aria-hidden />
                  PDF del día
                </Button>
                <Button variant="outline" className="h-auto min-h-11 whitespace-normal" disabled={pdfBusy !== null} onClick={() => pdf("semana")}>
                  <FileText strokeWidth={1.75} aria-hidden />
                  PDF de la semana
                </Button>
              </div>

              {closed ? (
                <p className="surface p-6 text-center text-sm text-muted-foreground">Cerrado este día. No hay turnos.</p>
              ) : (
                <div className="grid min-w-0 gap-4 lg:grid-cols-2 lg:items-start">
                {groups.map((g) => (
                  <section key={g.area} className="surface min-w-0">
                    <h2 className="border-b border-border px-4 py-3 text-xs font-medium tracking-wider text-muted-foreground uppercase">{g.label}</h2>
                    <ul>
                      {g.people.map((p) => {
                        const s = at.get(key(p.id, day));
                        const lock = busy.has(key(p.id, day));
                        return (
                          <li key={p.id} className="flex min-h-[52px] items-center gap-2 border-b border-border px-4 py-1 last:border-b-0">
                            <span className="min-w-0 flex-1 truncate text-[15px]">{p.name}</span>
                            {isOwner ? (
                              <>
                                <Select items={entry} value={s ? s.starts_at : REST} disabled={lock} onValueChange={(v) => setEntry(p, String(v))}>
                                  <SelectTrigger aria-label={`Entrada de ${p.name}`} className={`${trigger} ${s ? "w-22" : "w-48 text-muted-foreground"}`}>
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {entry.map((o) => <SelectItem key={o.value} value={o.value} className="min-h-11 text-base">{o.label}</SelectItem>)}
                                  </SelectContent>
                                </Select>
                                {s && (
                                  <Select
                                    items={items(endOptions(s.starts_at))}
                                    value={s.ends_at ?? CIERRE}
                                    disabled={lock}
                                    onValueChange={(v) => save(p, { starts_at: s.starts_at, ends_at: v === CIERRE ? null : String(v) })}
                                  >
                                    <SelectTrigger aria-label={`Salida de ${p.name}`} className={`${trigger} w-22 ${s.ends_at === null ? OK_TEXT : ""}`}>
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {endOptions(s.starts_at).map((t) => <SelectItem key={t} value={t} className="min-h-11 text-base">{t}</SelectItem>)}
                                    </SelectContent>
                                  </Select>
                                )}
                              </>
                            ) : s ? (
                              <span className="text-[15px] tabular-nums">
                                {s.starts_at} → <span className={s.ends_at === null ? OK_TEXT : ""}>{s.ends_at ?? CIERRE}</span>
                              </span>
                            ) : (
                              <span className="text-[15px] text-muted-foreground">{restLabel}</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
                </div>
              )}
            </>
          )}
        </section>

        {people.length > 0 && (
          <div className="surface hidden min-w-0 overflow-x-auto lg:block">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="px-4 py-2 text-left font-medium tracking-wider uppercase">Nombre</th>
                  {days.map((d) => (
                    <th key={d} className="p-0 font-medium">
                      <button
                        type="button"
                        disabled={isClosed(d)}
                        onClick={() => selectDay(d)}
                        aria-pressed={d === day}
                        className={`min-h-11 w-full px-1.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${d === day ? "bg-primary text-primary-foreground" : isClosed(d) ? "" : "hover:bg-muted"} ${isClosed(d) ? "cursor-default" : ""}`}
                      >
                        {short(d)} {dayNum(d)}
                      </button>
                    </th>
                  ))}
                  <th className="px-3 py-2 text-right font-medium tracking-wider uppercase">Días</th>
                </tr>
              </thead>
              {groups.map((g) => (
                <tbody key={g.area}>
                  <tr>
                    <th colSpan={9} className="bg-muted/50 px-4 py-2 text-left text-xs font-medium tracking-wider text-muted-foreground uppercase">{g.label}</th>
                  </tr>
                  {g.people.map((p) => (
                    <tr key={p.id} className="border-b border-border last:border-b-0">
                      <td className="max-w-40 truncate px-4 py-2">{p.name}</td>
                      {days.map((d) => {
                        const s = at.get(key(p.id, d));
                        return (
                          <td key={d} className={`px-1.5 py-2 text-center whitespace-nowrap tabular-nums ${d === day ? "bg-primary/8" : ""}`}>
                            {isClosed(d) ? "—" : s ? (
                              <>
                                {s.starts_at} / <span className={s.ends_at === null ? OK_TEXT : ""}>{s.ends_at ?? CIERRE}</span>
                              </>
                            ) : (
                              <span className="text-muted-foreground">{planned.has(d) ? "·" : NONE}</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2 text-right tabular-nums">{days.filter((d) => !isClosed(d) && at.has(key(p.id, d))).length}</td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        )}
      </div>
      {ready && <PdfReady file={ready.file} whatsapp={ready.text} title="Horario listo" onClose={() => setReady(null)} />}
    </div>
  );
}
