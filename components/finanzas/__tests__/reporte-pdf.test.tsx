// @vitest-environment node
import path from "node:path";
import { describe, expect, it } from "vitest";
import { registerPdfFonts } from "@/lib/pdf-fonts";
import type { Gasto } from "@/lib/caja";
import { diaCorto } from "@/components/caja/foto-caja";
import { ReportePdf, reportePdfFile } from "../reporte-pdf";
import { reporteSemana } from "../reporte";

registerPdfFonts(path.resolve(process.cwd(), "public/fonts"));

const brand = { primary: "#504A2C", cream: "#E5E1D8", logo_url: null as string | null };
const gasto: Gasto = { id: "1", day: "2026-11-17", monto: 500, concepto: "Verduras", categoria: "Proveedores de cocina", origen: "dueno", foto: null, creado_por: null, created_at: "2026-11-17T12:00:00Z" };
const reporte = reporteSemana({ porDia: [{ day: "2026-11-16", total: 10000 }], previa: 8000, faltan: 2, gastos: [gasto], sueldos: 2000, propinas: 300 });
// 116,000 con IVA, 34,800 de bebidas; cocina 21,700 → alimentos 31 % (se pasa del 30 %).
const pasado = reporteSemana({ porDia: [{ day: "2026-11-16", total: 116000, bebidas: 34800 }], previa: 0, faltan: 0, gastos: [{ ...gasto, monto: 21700 }], sueldos: 0, propinas: 0 });

/** Labels de Fila (sus props, sin renderizar) y textos sueltos del árbol. */
function textos(tree: unknown) {
  const labels: string[] = [];
  const sueltos: string[] = [];
  const walk = (n: unknown) => {
    if (typeof n === "string") return void sueltos.push(n);
    if (Array.isArray(n)) return n.forEach(walk);
    if (n && typeof n === "object" && "props" in n) {
      const p = (n as { props: { label?: string; children?: unknown } }).props;
      if (p.label) labels.push(p.label);
      walk(p.children);
    }
  };
  walk(tree);
  return { labels, sueltos };
}

describe("reportePdfFile", () => {
  it("genera un File PDF con el titulo", async () => {
    const f = await reportePdfFile({ restaurant: "Olaf Osteria", brand, rango: "16 al 22 de noviembre de 2026", reporte });
    expect(f.type).toBe("application/pdf");
    const buf = Buffer.from(await f.arrayBuffer());
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
    const titulo = "Reporte de la semana del 16 al 22 de noviembre de 2026";
    expect(buf.toString("latin1").includes(titulo) || buf.toString("utf16le").includes(titulo) || buf.includes(Buffer.from(titulo, "utf16le")) || buf.includes(Buffer.from(titulo))).toBe(true);
  });
});

describe("ReportePdf", () => {
  it("etiqueta la venta por dia con el dia corto", () => {
    const { labels } = textos(ReportePdf({ restaurant: "Olaf Osteria", brand, rango: "16 al 22 de noviembre de 2026", reporte }));
    expect(labels).toContain(diaCorto("2026-11-16"));
    expect(diaCorto("2026-11-16")).toMatch(/^lun 16 /);
  });

  it("costos con meta, aviso de que se pasa y aviso de bebidas sin separar", () => {
    const sin = textos(ReportePdf({ restaurant: "Olaf Osteria", brand, rango: "16 al 22 de noviembre de 2026", reporte }));
    expect(sin.labels).toEqual(expect.arrayContaining(["Costo de alimentos", "Costo de bebidas", "Costo global"]));
    expect(sin.sueltos).toContain("Falta separar la venta de bebidas en 1 día");
    expect(sin.sueltos).not.toContain("Te estás pasando del 30%");
    const con = textos(ReportePdf({ restaurant: "Olaf Osteria", brand, rango: "16 al 22 de noviembre de 2026", reporte: pasado }));
    expect(con.sueltos).toEqual(expect.arrayContaining(["Meta: menos de 30%", "Meta: menos de 25%", "Te estás pasando del 30%"]));
    expect(con.sueltos).not.toContain("Falta separar la venta de bebidas en 1 día");
  });
});
