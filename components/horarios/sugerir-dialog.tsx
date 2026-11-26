"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarRange, FileText, LoaderCircle, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { isoWeekday } from "@/components/finanzas/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { longDateEs } from "@/components/vinos/order-doc";
import { plural } from "@/components/shell/reservas";
import { PdfReady } from "@/components/vinos/pdf-ready";
import { shiftWeek, weekDays, weekStart } from "@/lib/reglas/semana";
import { createClient } from "@/lib/supabase/client";
import type { Brand } from "@/lib/tenant";
import { CIERRE, areaGroups, fmtTime, weekWhen, weekdayEs, type Person, type Shift } from "./horario";
import { avisoText, suggestWeeks, type Aviso } from "./sugerir";

const OK_TEXT = "text-[color-mix(in_oklab,var(--ok)_65%,black)]";
const MAX_AVISOS = 6;
const key = (id: string, day: string) => `${id}|${day}`;
const short = (iso: string) => weekdayEs(iso).slice(0, 3).replace(/^./, (c) => c.toUpperCase());

type Plan = { start: string; weeks: number; days: string[]; rows: Shift[]; avisos: Aviso[]; saved: Shift[] };

/** Botones + vista previa de 1 o 4 semanas sugeridas desde el historial. Solo dueño; solo llena huecos. */
export function SugerirDialog({ restaurantId, restaurantName, brand, slug, timezone, closedWeekdays, people }: {
  restaurantId: string;
  restaurantName: string;
  brand: Brand;
  slug: string;
  timezone: string;
  closedWeekdays: number[];
  people: Person[];
}) {
  const router = useRouter();
  const [loading, setLoading] = useState<number | null>(null); // semanas que se están calculando
  const [plan, setPlan] = useState<Plan | null>(null);
  const [tab, setTab] = useState("0");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<{ rows: Shift[]; onlyFirst: boolean } | null>(null); // filas realmente guardadas
  const [pdfBusy, setPdfBusy] = useState(false);
  const [ready, setReady] = useState<{ file: File; text: string } | null>(null);
  const isClosed = (d: string) => closedWeekdays.includes(isoWeekday(d));

  async function open(weeks: number) {
    setLoading(weeks);
    try {
      const start = shiftWeek(weekStart(new Date(), timezone), 1);
      const { data, error } = await createClient()
        .from("shifts")
        .select("staff_id, day, starts_at, ends_at")
        .eq("restaurant_id", restaurantId)
        .order("day")
        .gte("day", shiftWeek(start, -8))
        .lt("day", shiftWeek(start, weeks));
      if (error) throw error;
      // shortcut: sin paginar; si un negocio llega a 1000 turnos en 12 semanas, paginar.
      if (data.length >= 1000) return void toast.error("Hay demasiados turnos para calcular la sugerencia. Avísanos para ajustarlo.");
      const saved: Shift[] = (data ?? []).map((s) => ({ ...s, starts_at: fmtTime(s.starts_at), ends_at: s.ends_at && fmtTime(s.ends_at) }));
      const res = suggestWeeks({ people, saved, start, weeks, closed: isClosed });
      if (!res.rows.length) return void toast("No hay nada que sugerir: esas semanas ya están llenas o falta historial.");
      setPlan({ start, weeks, days: res.days, rows: res.rows, avisos: res.avisos, saved });
      setTab("0");
      setDone(null);
    } catch {
      toast.error("No se pudo cargar el historial. Intenta de nuevo.");
    } finally {
      setLoading(null);
    }
  }

  async function save(onlyFirst: boolean) {
    if (!plan || saving) return;
    const first = new Set(plan.days.slice(0, 7));
    const chosen = onlyFirst ? plan.rows.filter((r) => first.has(r.day)) : plan.rows;
    setSaving(true);
    try {
      const { data, error } = await createClient()
        .from("shifts")
        .upsert(chosen.map((r) => ({ restaurant_id: restaurantId, ...r })), { onConflict: "restaurant_id,staff_id,day", ignoreDuplicates: true })
        .select("staff_id, day, starts_at, ends_at");
      if (error) return void toast.error("No se pudo guardar. Intenta de nuevo.");
      // ignoreDuplicates solo devuelve lo insertado: lo que alguien guardo mientras tanto no cuenta.
      const rows: Shift[] = data.map((s) => ({ ...s, starts_at: fmtTime(s.starts_at), ends_at: s.ends_at && fmtTime(s.ends_at) }));
      if (!rows.length) return void toast("No se guardó nada: esos días ya estaban llenos.");
      toast(`Se guardaron ${plural(rows.length, "turno", "turnos")}`);
      router.refresh();
      setDone({ rows, onlyFirst });
    } catch {
      toast.error("No se pudo guardar. Intenta de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  // react-pdf se carga solo aqui para no entrar al bundle inicial.
  async function pdf() {
    if (!plan || !done) return;
    setPdfBusy(true);
    try {
      const { horarioPdfFile } = await import("./horario-pdf");
      const one = done.onlyFirst;
      const d = one ? plan.days.slice(0, 7) : plan.days;
      const file = await horarioPdfFile({ restaurant: restaurantName, brand, kind: one ? "semana" : "mes", days: d, closed: d.map(isClosed), people, shifts: [...plan.saved, ...done.rows] });
      setReady({ file, text: `Horario de ${restaurantName} – ${one ? weekWhen(d) : `${plan.weeks} semanas desde el ${longDateEs(plan.start)}`}` });
    } catch {
      toast.error("No se pudo crear el PDF. Intenta de nuevo.");
    }
    setPdfBusy(false);
  }

  const week = plan ? weekDays(shiftWeek(plan.start, Number(tab))) : [];
  const at = new Map((plan?.saved ?? []).map((s) => [key(s.staff_id, s.day), s]));
  const sug = new Map((plan?.rows ?? []).map((s) => [key(s.staff_id, s.day), s]));
  const firstCount = plan ? plan.rows.filter((r) => plan.days.slice(0, 7).includes(r.day)).length : 0;

  return (
    <>
      {/* 1 semana: con alta rotación, quien está esta semana puede no estar la que sigue. */}
      {[1, 4].map((n) => (
        <Button key={n} variant="outline" className="h-auto min-h-11 whitespace-normal" disabled={loading !== null} onClick={() => open(n)}>
          {loading === n ? <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden /> : <CalendarRange strokeWidth={1.75} aria-hidden />}
          {n === 1 ? "Sugerir 1 semana" : "Sugerir 4 semanas"}
        </Button>
      ))}
      <Dialog open={!!plan} onOpenChange={(o) => !o && !saving && setPlan(null)}>
        <DialogContent className="glass max-h-[90dvh] overflow-y-auto sm:max-w-4xl">
          {plan && (done ? (
            <>
              <DialogHeader>
                <DialogTitle>Listo</DialogTitle>
                <DialogDescription>Se guardaron {plural(done.rows.length, "turno", "turnos")}.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-2 sm:grid-cols-2">
                <Button variant="outline" className="h-auto min-h-11 whitespace-normal" disabled={pdfBusy} onClick={pdf}>
                  {pdfBusy ? <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden /> : <FileText strokeWidth={1.75} aria-hidden />}
                  {done.onlyFirst ? "PDF de la semana" : `PDF de las ${plan.weeks} semanas`}
                </Button>
                <Button className="h-auto min-h-11 whitespace-normal" onClick={() => {
                  setPlan(null);
                  router.push(`/${slug}/horarios?semana=${plan.start}`);
                }}>
                  Ir a la semana del {longDateEs(plan.start)}
                </Button>
              </div>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>¿Guardar el horario sugerido?</DialogTitle>
                <DialogDescription>
                  {longDateEs(plan.start)} – {longDateEs(plan.days[plan.days.length - 1])} · {plural(plan.rows.length, "turno sugerido", "turnos sugeridos")}
                </DialogDescription>
              </DialogHeader>

              {plan.avisos.length > 0 && (
                <ul className="surface grid gap-1 p-3 text-sm">
                  {plan.avisos.slice(0, MAX_AVISOS).map((a, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-down" strokeWidth={1.75} aria-hidden />
                      {avisoText(a)}
                    </li>
                  ))}
                  {plan.avisos.length > MAX_AVISOS && <li className="text-muted-foreground">y {plan.avisos.length - MAX_AVISOS} más</li>}
                </ul>
              )}

              {plan.weeks > 1 && <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
                <TabsList className="h-auto w-full">
                  {Array.from({ length: plan.weeks }, (_, w) => (
                    <TabsTrigger key={w} value={String(w)} className="min-h-11 flex-col gap-0 px-2 text-sm">
                      <span>Sem {w + 1}</span>
                      <span className="text-xs text-muted-foreground">{longDateEs(shiftWeek(plan.start, w)).replace(/ de \d{4}$/, "")}</span>
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>}

              <div className="surface min-w-0 overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground">
                      <th className="px-3 py-2 text-left font-medium tracking-wider uppercase">Nombre</th>
                      {week.map((d) => (
                        <th key={d} className="px-1.5 py-2 font-medium whitespace-nowrap">{short(d)} {Number(d.slice(8))}</th>
                      ))}
                    </tr>
                  </thead>
                  {areaGroups(people).map((g) => (
                    <tbody key={g.area}>
                      <tr>
                        <th colSpan={8} className="bg-muted/50 px-3 py-2 text-left text-xs font-medium tracking-wider text-muted-foreground uppercase">{g.label}</th>
                      </tr>
                      {g.people.map((p) => (
                        <tr key={p.id} className="border-b border-border last:border-b-0">
                          <td className="max-w-36 truncate px-3 py-2">{p.name}</td>
                          {week.map((d) => {
                            const s = at.get(key(p.id, d)) ?? sug.get(key(p.id, d));
                            const isNew = !at.has(key(p.id, d)) && !!s;
                            return (
                              <td key={d} className="px-1 py-1.5 text-center whitespace-nowrap tabular-nums">
                                {isClosed(d) ? "—" : s ? (
                                  <span className={`rounded-md px-1.5 py-0.5 ${isNew ? "bg-primary/8 text-foreground" : ""}`}>
                                    {s.starts_at} / <span className={s.ends_at === null ? OK_TEXT : ""}>{s.ends_at ?? CIERRE}</span>
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground">·</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  ))}
                </table>
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button variant="ghost" className="min-h-11" disabled={saving} onClick={() => setPlan(null)}>Descartar</Button>
                {plan.weeks > 1 && <Button variant="outline" className="min-h-11" disabled={saving || firstCount === 0} onClick={() => save(true)}>Solo la primera</Button>}
                {/* Una sola semana se guarda como "solo la primera": su PDF sale de la semana. */}
                <Button className="min-h-11" disabled={saving} onClick={() => save(plan.weeks === 1)}>
                  {saving && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
                  {plan.weeks === 1 ? "Guardar la semana" : `Guardar las ${plan.weeks} semanas`}
                </Button>
              </div>
            </>
          ))}
        </DialogContent>
      </Dialog>
      {ready && <PdfReady file={ready.file} whatsapp={ready.text} title="Horario listo" onClose={() => setReady(null)} />}
    </>
  );
}
