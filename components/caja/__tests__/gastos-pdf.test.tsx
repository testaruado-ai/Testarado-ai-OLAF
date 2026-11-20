// @vitest-environment node
import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import { registerPdfFonts } from "@/lib/pdf-fonts";
import type { Gasto } from "@/lib/caja";
import { GastosPdf, gastosPdfDatos } from "../gastos-pdf";

registerPdfFonts(path.resolve(process.cwd(), "public/fonts"));

const brand = { primary: "#504A2C", cream: "#E5E1D8", logo_url: null as string | null };
const restaurant = { name: "Olaf Osteria", brand };
const g = (id: string, day: string, monto: number, concepto: string, categoria: string | null): Gasto => ({
  id, day, monto, concepto, categoria, origen: categoria ? "dueno" : "tarjeta", foto: null, creado_por: null, created_at: "2026-11-10T12:00:00Z",
});
const gastos = [
  g("1", "2026-11-09", 1200.5, "Verduras", "Proveedores de cocina"),
  g("2", "2026-11-10", 800, "Hielo", "Proveedores de barra"),
  g("3", "2026-11-11", 350, "Vale Visa", null),
];

// react-pdf guarda el texto en glifos hexadecimales; se prueba por tamano y validez en vez de texto plano.
const dump = async (gs: Gasto[]) => (await renderToBuffer(<GastosPdf restaurant={restaurant} semana="2026-11-09" gastos={gs} />)).toString("latin1");

describe("GastosPdf", () => {
  it("genera un PDF con gastos", async () => {
    const buf = await renderToBuffer(<GastosPdf restaurant={restaurant} semana="2026-11-09" gastos={gastos} />);
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
    expect(buf.length).toBeGreaterThan((await renderToBuffer(<GastosPdf restaurant={restaurant} semana="2026-11-09" gastos={[]} />)).length);
  });

  it("semana vacia sigue siendo un PDF valido", async () => {
    expect((await dump([])).startsWith("%PDF")).toBe(true);
  });

  it("arma titulo, categorias con subtotal, vales y total", () => {
    const d = gastosPdfDatos("2026-11-09", gastos);
    expect(d.titulo).toBe("Gastos de la semana del 9 al 15 de noviembre de 2026");
    expect(d.secciones.map((x) => [x.nombre, x.total])).toEqual([["Proveedores de cocina", 1200.5], ["Proveedores de barra", 800], ["Vales de tarjeta", 350]]);
    expect(d.total).toBe(2350.5);
    expect(gastosPdfDatos("2026-11-09", []).secciones).toEqual([]);
  });
});
