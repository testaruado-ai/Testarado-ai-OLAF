// @vitest-environment node
import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it, vi } from "vitest";
import { registerPdfFonts } from "@/lib/pdf-fonts";
import { weekDays } from "@/lib/reglas/semana";
import { payRows } from "../cierre";
import { fromPayRow } from "../recibo";
import { RecibosPdf } from "../recibos-pdf";
import type { Person } from "../types";

registerPdfFonts(path.resolve(process.cwd(), "public/fonts"));

const brand = { primary: "#504A2C", cream: "#E5E1D8", logo_url: null as string | null, address: "Liverpool 92, Ciudad de México", phone: "56 1307 5124", email: "contacto@olaf.mx" };
const areas = ["cocina", "sala", "barra", "loza"];
const people: Person[] = Array.from({ length: 12 }, (_, i) => ({
  id: `p${i}`, name: `Persona Con Nombre Largo ${i + 1}`, area: areas[i % 4], monthly_salary: 9000, fixed_weekly: i === 11 ? 1500 : null, gets_tips: i % 4 !== 3, active: true, user_id: null,
}));
const days = weekDays("2026-11-09");
// Lunes cerrado; el domingo medio punto para ver el "½".
const points = Object.fromEntries(people.flatMap((p) => days.slice(1).map((d, k) => [`${p.id}|${d}`, k === 5 ? 0.5 : 1])));

async function render(n: number, signed = false) {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { rows, totalPoints } = payRows({ expected: () => true, people: people.slice(0, n), points, days, pool: 13929.6, paid: [] });
  const recibos = rows.map((r, i) => ({ ...fromPayRow(r, { week: "2026-11-09", days, points, pool: 13929.6, totalPoints, expected: () => true }), firma: signed && i === 1 ? { nombre: "Persona Con Nombre Largo 2", fecha: "2026-11-16T16:42:00Z" } : null }));
  const buf = await renderToBuffer(<RecibosPdf restaurant="Olaf Osteria" brand={brand} recibos={recibos} />);
  const bad = warn.mock.calls.filter((c) => String(c[0]).includes("can't wrap"));
  warn.mockRestore();
  return { txt: buf.toString("latin1"), head: buf.subarray(0, 4).toString(), bad };
}

describe("RecibosPdf", () => {
  it("dos recibos por hoja carta vertical: 12 personas dan 6 hojas, sin cortar recibos", async () => {
    const { txt, head, bad } = await render(12);
    expect(head).toBe("%PDF");
    expect(txt).toMatch(/\/Count 6\b/);
    expect(txt).toMatch(/\/MediaBox \[ ?0 0 612 792 ?\]/);
    expect(bad).toEqual([]);
  }, 30000);

  it("3 personas dan 2 hojas", async () => {
    const { txt } = await render(3);
    expect(txt).toMatch(/\/Count 2\b/);
  });
});
