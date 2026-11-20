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
    const tree = ReportePdf({ restaurant: "Olaf Osteria", brand, rango: "16 al 22 de noviembre de 2026", reporte });
    // Fila es un componente: sus props llevan el label sin renderizar.
    const labels: string[] = [];
    const walk = (n: unknown) => {
      if (Array.isArray(n)) return n.forEach(walk);
      if (n && typeof n === "object" && "props" in n) {
        const p = (n as { props: { label?: string; children?: unknown } }).props;
        if (p.label) labels.push(p.label);
        walk(p.children);
      }
    };
    walk(tree);
    expect(labels).toContain(diaCorto("2026-11-16"));
    expect(diaCorto("2026-11-16")).toMatch(/^lun 16 /);
  });
});
