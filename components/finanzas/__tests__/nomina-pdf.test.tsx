// @vitest-environment node
import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it, vi } from "vitest";
import { registerPdfFonts } from "@/lib/pdf-fonts";
import { weekDays } from "@/lib/reglas/semana";
import { payRows, payTotals } from "../cierre";
import { NominaPdf } from "../nomina-pdf";
import type { Person } from "../types";

registerPdfFonts(path.resolve(process.cwd(), "public/fonts"));

const brand = { primary: "#504A2C", cream: "#E5E1D8", logo_url: null as string | null, address: "Liverpool 92, Ciudad de México", phone: "56 1307 5124", email: "contacto@olaf.mx" };
const areas = ["cocina", "sala", "barra", "loza"];
const people: Person[] = Array.from({ length: 12 }, (_, i) => ({
  id: `p${i}`, name: `Persona Numero ${i + 1}`, area: areas[i % 4], monthly_salary: 9000, fixed_weekly: i === 11 ? 1500 : null, gets_tips: i % 4 !== 3, active: true, user_id: null, tip_offset: 0,
}));
const days = weekDays("2026-11-09");

describe("NominaPdf", () => {
  it("12 personas caben en una hoja carta vertical sin cortar renglones", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const points = Object.fromEntries(people.flatMap((p) => days.slice(1).map((d) => [`${p.id}|${d}`, 1])));
    const { rows, pointValue, totalPoints } = payRows({ expected: () => true, people, points, days, pool: 13929.6, paid: [] });
    const buf = await renderToBuffer(
      <NominaPdf restaurant="Olaf Osteria" brand={brand} days={days} rows={rows} totals={payTotals(rows)} pool={13929.6} tipPct={0.1} pointValue={pointValue} totalPoints={totalPoints} weekSale={139296} />,
    );
    const txt = buf.toString("latin1");
    const bad = warn.mock.calls.filter((c) => String(c[0]).includes("can't wrap"));
    warn.mockRestore();
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
    expect(txt).toMatch(/\/Count 1\b/);
    expect(txt).toMatch(/\/MediaBox \[ ?0 0 612 792 ?\]/);
    expect(bad).toEqual([]);
  });

  it("con descuentos a la bolsa se arma el PDF", async () => {
    const { rows, pointValue, totalPoints } = payRows({ expected: () => true, people, points: {}, days, pool: 12429.6, paid: [] });
    const buf = await renderToBuffer(
      <NominaPdf restaurant="Olaf Osteria" brand={brand} days={days} rows={rows} totals={payTotals(rows)} pool={12429.6} grossPool={13929.6} deductions={1500} tipPct={0.1} pointValue={pointValue} totalPoints={totalPoints} weekSale={139296} />,
    );
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
  });
});
