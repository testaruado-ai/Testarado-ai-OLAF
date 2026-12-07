// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ReciboData } from "../recibo";
import { ReciboVista } from "../recibo-vista";

const brand = { primary: "#504A2C", cream: "#E5E1D8", logo_url: null };
const r: ReciboData = {
  id: "x", tipo: "nomina", nombre: "Alma Pérez", area: "cocina", week: "2026-11-09", monto: 2500, pagoFijo: false, asistencia: null, turnos: null,
  firma: { nombre: "Alma Pérez", fecha: "2026-11-16T16:42:00Z", ruta: null },
};
// Nómina con los días de la semana: falta el martes y el domingo vino medio turno.
const semana = ["2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14", "2026-11-15"];
const conSemana: ReciboData = { ...r, asistencia: semana.slice(1).map((day) => ({ day, points: day === "2026-11-15" ? 0.5 : 1 })), turnos: semana };
const PROHIBIDAS = ["punto", "bolsa", "Cada asistencia vale", "De 7:", "Asistencias de la semana", "sueldo semanal es"];
const html = (x: ReciboData, fiscal?: { razon_social?: string; rfc?: string }) =>
  renderToStaticMarkup(<ReciboVista recibo={x} restaurant="Olaf Osteria" brand={brand} fiscal={fiscal} />);

describe("ReciboVista", () => {
  it("con razón social y RFC: encabezado y Recibí los usan", () => {
    const h = html(r, { razon_social: "Olaf Osteria SA de CV", rfc: "OOS201015AB1" });
    expect(h).toContain('<p class="text-xs text-muted-foreground">Olaf Osteria SA de CV</p><p class="text-xs text-muted-foreground">RFC OOS201015AB1</p>');
    expect(h).toContain("Recibí de Olaf Osteria SA de CV (RFC OOS201015AB1) la cantidad de $2,500.00");
  });

  it("sin datos fiscales queda con el nombre del restaurante", () => {
    const h = html(r);
    expect(h).toContain("Recibí de Olaf Osteria la cantidad de $2,500.00");
    expect(h).not.toContain("RFC");
  });

  it("nómina: título, concepto, monto y los siete días, sin explicación de cálculo", () => {
    const h = html(conSemana);
    expect(h).toContain("RECIBO DE NÓMINA");
    expect(h).toContain("Sueldo de la semana");
    expect(h).toContain("por sueldo de la");
    expect(h.match(/<li /g)).toHaveLength(7);
    expect(h).toContain("TU SEMANA");
    for (const w of PROHIBIDAS) expect(h, w).not.toContain(w);
  });

  it("propina: título, concepto y monto propio, sin días", () => {
    const h = html({ ...conSemana, tipo: "propina", monto: 100.5 });
    expect(h).toContain("RECIBO DE PROPINA");
    expect(h).toContain("Propina de la semana");
    expect(h).toContain("$100.50");
    expect(h).toContain("por propinas de la");
    expect(h).not.toContain("<li ");
    expect(h).not.toContain("TU SEMANA");
    for (const w of PROHIBIDAS) expect(h, w).not.toContain(w);
  });

  it("con firma dibujada muestra el dibujo; sin ella, el nombre en cursiva", () => {
    const con = html({ ...r, firma: { ...r.firma!, ruta: "r/u/f.png", url: "https://x/f.png" } });
    expect(con).toContain('src="https://x/f.png"');
    expect(con).not.toContain("font-firma");
    const sin = html(r);
    expect(sin).not.toContain("<img");
    expect(sin).toContain("font-firma");
  });
});
