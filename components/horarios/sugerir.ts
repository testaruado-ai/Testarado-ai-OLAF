import { shiftWeek, weekDays } from "@/lib/reglas/semana";
import { areaGroups, fmtTime, weekdayEs, type Person, type Shift } from "./horario";

export type Aviso = { day: string; area: string; kind: "turno" | "cierre"; n: number; usual: number };

const HIST = 8;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Busca hasta 12 semanas atras. Hasta 8 fechas armadas (con algun turno guardado) del mismo dia de la semana, anteriores a `day`; la mas reciente primero. */
function history(planned: Set<string>, day: string): string[] {
  const out: string[] = [];
  for (let d = shiftWeek(day, -1); out.length < HIST && d >= shiftWeek(day, -12); d = shiftWeek(d, -1)) if (planned.has(d)) out.push(d);
  return out;
}

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Sugiere `weeks` semanas desde el lunes `start` con lo guardado (solo huecos) y avisa donde queda menos de lo normal. */
export function suggestWeeks(input: { people: Person[]; saved: Shift[]; start: string; weeks: number; closed: (day: string) => boolean }): { days: string[]; rows: Shift[]; avisos: Aviso[] } {
  const { people, closed } = input;
  const saved = input.saved.map((s) => ({ ...s, starts_at: fmtTime(s.starts_at), ends_at: s.ends_at && fmtTime(s.ends_at) }));
  const days = Array.from({ length: input.weeks }, (_, w) => weekDays(shiftWeek(input.start, w))).flat();
  const planned = new Set(saved.map((s) => s.day));
  const byKey = new Map(saved.map((s) => [`${s.staff_id}|${s.day}`, s]));
  const active = new Set(people.map((x) => x.id));

  const rows: Shift[] = [];
  for (const day of days) {
    if (closed(day)) continue;
    const hist = history(planned, day);
    if (!hist.length) continue;
    for (const person of [...people].sort((a, b) => a.id.localeCompare(b.id))) {
      if (byKey.has(`${person.id}|${day}`)) continue;
      const score = new Map<string, { w: number; recent: number }>();
      hist.forEach((d, i) => {
        const s = byKey.get(`${person.id}|${d}`);
        const key = s ? `${s.starts_at}|${s.ends_at ?? ""}` : "";
        const e = score.get(key) ?? { w: 0, recent: -1 };
        score.set(key, { w: e.w + HIST - i, recent: Math.max(e.recent, HIST - i) });
      });
      const [best] = [...score.entries()].sort(([, a], [, b]) => b.w - a.w || b.recent - a.recent);
      if (!best[0]) continue;
      const [starts_at, end] = best[0].split("|");
      rows.push({ staff_id: person.id, day, starts_at, ends_at: end || null });
    }
  }

  // Cobertura: lo guardado mas lo sugerido contra la mediana de las fechas armadas.
  const mineSaved = saved.filter((s) => active.has(s.staff_id));
  const all = [...mineSaved, ...rows];
  const area = new Map(people.map((x) => [x.id, x.area ?? ""]));
  const count = (list: Shift[], day: string, a: string) => {
    const mine = list.filter((s) => s.day === day && area.get(s.staff_id) === a);
    return { turno: mine.length, cierre: mine.filter((s) => s.ends_at === null).length };
  };
  const avisos: Aviso[] = [];
  for (const day of days) {
    if (closed(day)) continue;
    const hist = history(planned, day);
    if (!hist.length) continue;
    for (const g of areaGroups(people)) {
      const now = count(all, day, g.area);
      const past = hist.map((d) => count(mineSaved, d, g.area));
      for (const kind of ["turno", "cierre"] as const) {
        const usual = Math.round(median(past.map((c) => c[kind])));
        if (usual > 0 && now[kind] < usual) avisos.push({ day, area: g.area, kind, n: now[kind], usual });
      }
    }
  }

  rows.sort((a, b) => a.day.localeCompare(b.day) || a.staff_id.localeCompare(b.staff_id));
  return { days, rows, avisos };
}

/** "Jue 19 · Cocina: 1 al cierre (normalmente 2)" */
export function avisoText(a: Aviso): string {
  const day = `${cap(weekdayEs(a.day).slice(0, 3))} ${Number(a.day.slice(8))}`;
  return `${day} · ${a.area ? cap(a.area) : "Otros"}: ${a.n} ${a.kind === "cierre" ? "al cierre" : "en turno"} (normalmente ${a.usual})`;
}
