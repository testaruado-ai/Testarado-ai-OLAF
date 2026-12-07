// @vitest-environment node
import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it, vi } from "vitest";
import { registerPdfFonts } from "@/lib/pdf-fonts";
import { weekDays } from "@/lib/reglas/semana";
import { payRows } from "../cierre";
import { fromPayRow, type Fiscal, type TipoRecibo } from "../recibo";
import { RecibosPdf } from "../recibos-pdf";
import type { Person } from "../types";

/** El texto que se lee en el PDF (las fuentes van incrustadas, el binario no lo trae en claro). */
async function textoDe(buf: Buffer) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({ data: new Uint8Array(buf) }).promise;
  const out: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) out.push((await (await doc.getPage(n)).getTextContent()).items.map((i) => ("str" in i ? i.str : "")).join(" "));
  return out.join("").replace(/\s+/g, ""); // sin espacios: los títulos llevan interletraje y salen letra por letra
}
const sin = (t: string) => t.replace(/\s+/g, "");
const PROHIBIDAS = ["punto", "bolsa", "Cada asistencia vale", "De 7:", "Asistencias de la semana", "sueldo semanal es"];

registerPdfFonts(path.resolve(process.cwd(), "public/fonts"));

const brand = { primary: "#504A2C", cream: "#E5E1D8", logo_url: null as string | null, address: "Liverpool 92, Ciudad de México", phone: "56 1307 5124", email: "contacto@olaf.mx" };
const areas = ["cocina", "sala", "barra", "loza"];
const people: Person[] = Array.from({ length: 12 }, (_, i) => ({
  id: `p${i}`, name: `Persona Con Nombre Largo ${i + 1}`, area: areas[i % 4], weekly_salary: 2250, fixed_weekly: i === 11 ? 1500 : null, gets_tips: i % 4 !== 3, active: true, user_id: null, tip_offset: 0,
}));
const days = weekDays("2026-11-09");
// Lunes cerrado; el domingo medio punto para ver el "½".
const points = Object.fromEntries(people.flatMap((p) => days.slice(1).map((d, k) => [`${p.id}|${d}`, k === 5 ? 0.5 : 1])));
// PNG de 1x1: basta para ver que la firma dibujada entra al PDF.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mOQl5UAAACzAFUx4102AAAAAElFTkSuQmCC";

async function render(n: number, signed = false, extra: { points?: typeof points; rest?: number; tipAjuste?: Record<string, number>; url?: string; todos?: boolean; fiscal?: Fiscal; tipo?: TipoRecibo } = {}) {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const pts = extra.points ?? points;
  const { rows } = payRows({ expected: () => true, people: people.slice(0, n), points: pts, days, pool: 13929.6, paid: [], rest: extra.rest, tipAjuste: extra.tipAjuste });
  const recibos = rows.map((r, i) => ({ ...fromPayRow(r, { week: "2026-11-09", days, points: pts, expected: () => true, rest: extra.rest }, extra.tipo ?? "nomina"), firma: signed && (extra.todos || i === 1) ? { nombre: "Persona Con Nombre Largo 2", fecha: "2026-11-16T16:42:00Z", url: extra.url } : null }));
  const buf = await renderToBuffer(<RecibosPdf restaurant="Olaf Osteria" brand={brand} recibos={recibos} fiscal={extra.fiscal} />);
  const bad = warn.mock.calls.filter((c) => String(c[0]).includes("can't wrap"));
  warn.mockRestore();
  return { txt: buf.toString("latin1"), head: buf.subarray(0, 4).toString(), bad, buf };
}

describe("RecibosPdf", () => {
  it("dos recibos por hoja carta vertical: 12 personas dan 6 hojas, sin cortar recibos", async () => {
    const { txt, head, bad } = await render(12);
    expect(head).toBe("%PDF");
    expect(txt).toMatch(/\/Count 6\b/);
    expect(txt).toMatch(/\/MediaBox \[ ?0 0 612 792 ?\]/);
    expect(bad).toEqual([]);
  }, 30000);

  it("descanso 1/6 con falta y medio turno, y puntos distintos de asistencias, sin cortar líneas", async () => {
    // p0: falta el martes; p1: medio turno el martes. p1 además con −1 de ajuste de propina.
    const pts = { ...points, [`p0|${days[1]}`]: 0, [`p1|${days[1]}`]: 0.5 };
    const { txt, head, bad } = await render(3, false, { points: pts, rest: 1 / 6, tipAjuste: { p1: -1 } });
    expect(head).toBe("%PDF");
    expect(txt).toMatch(/\/Count 2\b/);
    expect(bad).toEqual([]);
  }, 30000);

  it("firma dibujada y datos fiscales: el PNG entra al PDF y siguen cabiendo dos recibos por hoja", async () => {
    expect((await render(2, true)).txt).not.toMatch(/\/Subtype \/Image/); // recibo viejo: nombre en cursiva
    const { txt, bad } = await render(12, true, { url: PNG, todos: true, fiscal: { razon_social: "Olaf Osteria Sociedad Anónima de Capital Variable", rfc: "OOS201015AB1" } });
    expect(txt).toMatch(/\/Subtype \/Image/);
    expect(txt).toMatch(/\/Count 6\b/);
    expect(bad).toEqual([]);
  }, 30000);

  it("nómina: título, concepto y siete días; propina: su título y concepto, sin días; ninguno con las palabras prohibidas", async () => {
    const nomina = await textoDe((await render(2)).buf);
    expect(nomina).toContain(sin("RECIBO DE NÓMINA"));
    expect(nomina).toContain(sin("Sueldo de la semana"));
    expect(nomina).toContain(sin("TU SEMANA"));
    expect(nomina).toContain(sin("lun 9 mar 10 mié 11 jue 12 vie 13 sáb 14 dom 15")); // los siete días
    expect(nomina).toContain(sin("por sueldo de la"));
    const propina = await textoDe((await render(2, false, { tipo: "propina" })).buf);
    expect(propina).toContain(sin("RECIBO DE PROPINA"));
    expect(propina).toContain(sin("Propina de la semana"));
    expect(propina).toContain(sin("por propinas de la"));
    expect(propina).not.toContain(sin("TU SEMANA"));
    for (const w of PROHIBIDAS) {
      expect(nomina, w).not.toContain(sin(w));
      expect(propina, w).not.toContain(sin(w));
    }
  }, 30000);

  it("3 personas dan 2 hojas", async () => {
    const { txt } = await render(3);
    expect(txt).toMatch(/\/Count 2\b/);
  });
});
