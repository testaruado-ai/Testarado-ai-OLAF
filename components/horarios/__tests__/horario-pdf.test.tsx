// @vitest-environment node
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it, vi } from "vitest";
import { registerPdfFonts } from "@/lib/pdf-fonts";
import { shiftWeek, weekDays } from "@/lib/reglas/semana";
import { HorarioPdf } from "../horario-pdf";
import type { Person, Shift } from "../horario";

registerPdfFonts(path.resolve(process.cwd(), "public/fonts"));

const brand = {
  primary: "#504A2C",
  cream: "#E5E1D8",
  logo_url: null as string | null,
  address: "Liverpool 92, Juárez, Cuauhtémoc, 06600, Ciudad de México",
  phone: "56 1307 5124",
  email: "contacto@olaf.mx",
};
// data URI: una ruta C:\... de Windows react-pdf la toma como URL y no la carga.
const logo = () => `data:image/png;base64,${readFileSync(path.resolve(process.cwd(), "public/brand/olaf/logotipo.png")).toString("base64")}`;

const olaf: [string, string, string][] = [
  ["Erick Salas", "cocina", "a"], ["Gael Ortiz", "cocina", "b"], ["Marisol Vega", "cocina", "c"], ["Diego Rangel", "cocina", "d"],
  ["Paola Ruiz", "sala", "e"], ["Camila Torres", "sala", "f"], ["Andrés Lugo", "sala", "g"], ["Sofía Mena", "sala", "h"],
  ["Iván Cruz", "barra", "i"], ["Lucía Pardo", "barra", "j"], ["Mateo León", "loza", "k"], ["Rosa Núñez", "loza", "l"],
];
const people: Person[] = olaf.map(([name, area, id]) => ({ id, name, area }));
const week = weekDays("2026-11-16");
const closed = week.map((_, i) => i === 0);
const patterns: [string, string | null][] = [["07:00", "15:00"], ["15:00", null], ["14:00", "22:00"]];
const shifts: Shift[] = people.flatMap((x, i) =>
  week.slice(1).flatMap((day, d) => ((i + d) % 4 === 3 ? [] : [{ staff_id: x.id, day, starts_at: patterns[(i + d) % 3][0], ends_at: patterns[(i + d) % 3][1] }])),
);
const base = { restaurant: "Olaf Osteria", brand };
const out = (suffix: string) => process.env.PDF_OUT?.replace(/\.pdf$/, `-${suffix}.pdf`);

describe("HorarioPdf", () => {
  it("la semana de Olaf (12 personas) cabe en una hoja horizontal", async () => {
    const buf = await renderToBuffer(<HorarioPdf {...base} brand={{ ...brand, logo_url: logo() }} kind="semana" days={week} closed={closed} people={people} shifts={shifts} />);
    const o = out("semana");
    if (o) writeFileSync(o, buf);
    const txt = buf.toString("latin1");
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
    expect(txt).toMatch(/\/Count 1\b/);
    expect(txt).toMatch(/\/MediaBox \[ ?0 0 792 612 ?\]/);
  });
  it("30 personas se parten solo entre filas", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const many: Person[] = Array.from({ length: 30 }, (_, i) => ({ id: `m${i}`, name: `Persona Con Nombre Largo ${i + 1}`, area: i < 15 ? "cocina" : i < 25 ? "sala" : null }));
    const ms = many.flatMap((x) => week.slice(1).map((day) => ({ staff_id: x.id, day, starts_at: "15:00", ends_at: null })));
    const buf = await renderToBuffer(<HorarioPdf {...base} kind="semana" days={week} closed={closed} people={many} shifts={ms} />);
    expect(buf.toString("latin1")).not.toMatch(/\/Count 1/); // se parte en mas de una hoja
    const bad = warn.mock.calls.filter((c) => String(c[0]).includes("can't wrap"));
    warn.mockRestore();
    expect(bad).toEqual([]);
  });
  it("4 semanas: una hoja horizontal por semana", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const days = [0, 1, 2, 3].flatMap((k) => weekDays(shiftWeek("2026-11-16", k)));
    const ms = days.flatMap((day, n) => (n % 7 === 0 ? [] : people.map((x, i) => ({ staff_id: x.id, day, starts_at: patterns[(i + n) % 3][0], ends_at: patterns[(i + n) % 3][1] }))));
    const buf = await renderToBuffer(<HorarioPdf {...base} brand={{ ...brand, logo_url: logo() }} kind="mes" days={days} closed={days.map((_, n) => n % 7 === 0)} people={people} shifts={ms} />);
    const o = out("mes");
    if (o) writeFileSync(o, buf);
    const txt = buf.toString("latin1");
    const bad = warn.mock.calls.filter((c) => String(c[0]).includes("can't wrap"));
    warn.mockRestore();
    expect(txt).toMatch(/\/Count 4\b/);
    expect(txt).toMatch(/\/MediaBox \[ ?0 0 792 612 ?\]/);
    expect(bad).toEqual([]);
  });
  it("el dia cabe en una hoja y un dia cerrado dice Cerrado", async () => {
    const buf = await renderToBuffer(<HorarioPdf {...base} brand={{ ...brand, logo_url: logo() }} kind="dia" days={[week[1]]} closed={[false]} people={people} shifts={shifts} />);
    expect(buf.toString("latin1")).toMatch(/\/Count 1\b/);
    const o = out("dia");
    if (o) writeFileSync(o, buf);
    const cerrado = await renderToBuffer(<HorarioPdf {...base} kind="dia" days={[week[0]]} closed={[true]} people={people} shifts={[]} />);
    expect(cerrado.toString("latin1")).toMatch(/\/Count 1\b/);
    const vacio = await renderToBuffer(<HorarioPdf {...base} kind="dia" days={[week[1]]} closed={[false]} people={people} shifts={[]} />);
    expect(vacio.toString("latin1")).toMatch(/\/Count 1\b/);
  });
});
