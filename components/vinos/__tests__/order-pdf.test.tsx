// @vitest-environment node
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it, vi } from "vitest";
import { wineDetail, type DocLine } from "../order-doc";
import { registerPdfFonts } from "@/lib/pdf-fonts";
import { OrderPdf } from "../order-pdf";

registerPdfFonts(path.resolve(process.cwd(), "public/fonts"));

const brand = {
  primary: "#504A2C",
  cream: "#E5E1D8",
  logo_url: null,
  address: "Liverpool 92, Juárez, Cuauhtémoc, 06600, Ciudad de México",
  phone: "56 1307 5124",
  email: "contacto@olaf.mx",
};
const supplier = { name: "Terra & Mondo", email: "yan.perez@terraemondo.com", phone: null };
const w = (name: string, winery: string, color: string | null, qty: number, cost: number, denomination: string, abv: number, vintage: number): DocLine => ({
  name, winery, color, qty, cost, detail: wineDetail({ denomination, abv, vintage }),
});
const november: DocLine[] = [
  w("Pinot Grigio", "Castello di Roncade", "blanco", 2, 250, "Veneto DOC", 12.5, 2025),
  w("Trebbiano d'Abruzzo", "Fattoria La Valentina", "blanco", 2, 350, "DOC", 12, 2023),
  w("Pungirosa", "Cantine Rivera", "rosado", 1, 340, "DOCG", 12, 2025),
  w("Montepulciano d'Abruzzo", "Fattoria La Valentina", "tinto", 4, 360, "DOC", 12, 2023),
  w("Negroamaro", "Cantine Rivera", "tinto", 3, 330, "IGT", 13.5, 2022),
  w("Haurio Chianti", "Mormoraia", "tinto", 1, 475, "DOCG", 13.5, 2022),
  w("Rosso di Montalcino", "Cantina La Serena", "tinto", 1, 625, "DOC", 14.5, 2021),
  w("Violante Puglia", "Cantine Rivera", "tinto", 3, 330, "DOC", 13, 2022),
];
const props = (lines: DocLine[]) => ({ restaurant: "Olaf Osteria", brand, supplier, iso: "2026-11-15", lines });

describe("OrderPdf", () => {
  it("renderiza el pedido de noviembre con el logo real", async () => {
    // data URI: una ruta C:\... de Windows react-pdf la toma como URL y no la carga.
    const logo = `data:image/png;base64,${readFileSync(path.resolve(process.cwd(), "public/brand/olaf/logotipo.png")).toString("base64")}`;
    const buf = await renderToBuffer(<OrderPdf {...props(november)} brand={{ ...brand, logo_url: logo }} />);
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
    expect(buf.toString("latin1")).toMatch(/\/Subtype \/Image/);
    expect(buf.toString("latin1")).toMatch(/\/Count 1\b/); // tres secciones cortas caben en una hoja
    if (process.env.PDF_OUT) writeFileSync(process.env.PDF_OUT, buf);
  });
  it("una seccion de 1 a 20 filas con nombres de dos lineas nunca desborda la hoja", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const two = "Montepulciano d'Abruzzo Riserva Colline Teramane";
    for (const n of [1, 5, 10, 11, 14, 18, 20]) {
      const rows = Array.from({ length: n }, (_, i) => w(`${two} ${i + 1}`, "Fattoria La Valentina", "tinto", 1, 300 + i, "DOC", 13, 2022));
      await renderToBuffer(<OrderPdf {...props(rows)} />);
    }
    const bad = warn.mock.calls.filter((c) => String(c[0]).includes("can't wrap"));
    warn.mockRestore();
    expect(bad).toEqual([]);
  }, 20_000); // 7 PDF seguidos: solo tarda ~3 s, pero con toda la suite en paralelo pasa de los 5 s por omisión
  it("renderiza 25 tintos, un nombre de 60 caracteres y un color desconocido", async () => {
    const long = "Nerè d'Avola Riserva Speciale Vigneti Antichi del Sud Italia";
    const rows: DocLine[] = Array.from({ length: 25 }, (_, i) => w(i === 3 ? long : `Tinto ${i + 1}`, "Cantina", "tinto", 1, 300 + i, "DOC", 13, 2022));
    rows.push({ ...rows[0], name: "Sin color", color: null });
    const buf = await renderToBuffer(<OrderPdf {...props(rows)} />);
    expect(buf.subarray(0, 4).toString()).toBe("%PDF");
    if (process.env.PDF_OUT) writeFileSync(process.env.PDF_OUT.replace(/\.pdf$/, "-25.pdf"), buf);
  });
});
