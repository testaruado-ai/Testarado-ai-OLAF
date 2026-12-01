// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ReciboData } from "../recibo";
import { ReciboVista } from "../recibo-vista";

const brand = { primary: "#504A2C", cream: "#E5E1D8", logo_url: null };
const r: ReciboData = {
  id: "x", nombre: "Alma Pérez", area: "cocina", week: "2026-11-09", dias: 7, puntos: 7, nomina: 2500, propina: 0, total: 2500,
  sueldoMensual: 10000, pagoFijo: false, bolsa: 0, puntosTotal: 0, propinaPagada: true, asistencia: null, turnos: null, ajuste: 0,
  firma: { nombre: "Alma Pérez", fecha: "2026-11-16T16:42:00Z", ruta: null },
};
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

  it("con firma dibujada muestra el dibujo; sin ella, el nombre en cursiva", () => {
    const con = html({ ...r, firma: { ...r.firma!, ruta: "r/u/f.png", url: "https://x/f.png" } });
    expect(con).toContain('src="https://x/f.png"');
    expect(con).not.toContain("font-firma");
    const sin = html(r);
    expect(sin).not.toContain("<img");
    expect(sin).toContain("font-firma");
  });
});
