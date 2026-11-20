// @vitest-environment node
import path from "node:path";
import { describe, expect, it } from "vitest";
import { registerPdfFonts } from "@/lib/pdf-fonts";
import { dateEs } from "@/lib/format";
import { resumen } from "../reservas";
import { reservasPdfDatos, reservasPdfFile } from "../reservas-pdf";

registerPdfFonts(path.resolve(process.cwd(), "public/fonts"));

const brand = { primary: "#504A2C", cream: "#E5E1D8", logo_url: null as string | null };
const r = resumen([
  { hora: "13:00", nombre: "Ana", personas: 2 },
  { hora: "20:00", nombre: "Luis", personas: 4 },
  { hora: "21:00", nombre: "Eva", personas: 3 },
]);

describe("reservasPdfDatos", () => {
  it("arma titulo, totales y pie con la hora local", () => {
    const d = reservasPdfDatos("2026-11-19", r, new Date("2026-11-19T20:05:00Z"), "America/Mexico_City");
    expect(d.titulo).toBe(`Reservaciones del ${dateEs("2026-11-19")}`);
    expect(d.reservaciones).toBe(3);
    expect(d.personas).toBe(9);
    expect(d.pie).toBe("Actualizado: 14:05");
  });
});

describe("reservasPdfFile", () => {
  it("genera un File PDF", async () => {
    const f = await reservasPdfFile({ restaurant: "Olaf Osteria", brand, dia: "2026-11-19", resumen: r });
    expect(f.type).toBe("application/pdf");
    expect(Buffer.from(await f.arrayBuffer()).subarray(0, 4).toString()).toBe("%PDF");
  });
});
