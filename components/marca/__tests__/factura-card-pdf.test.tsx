// @vitest-environment node
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { renderToBuffer } from "@react-pdf/renderer";
import { toDataURL } from "qrcode";
import { describe, expect, it } from "vitest";
import { registerPdfFonts } from "@/lib/pdf-fonts";
import { FacturaCardPdf } from "../factura-card-pdf";
import { facturaMailto } from "../factura-card";

registerPdfFonts(path.resolve(process.cwd(), "public/fonts"));

// data URI: una ruta C:\... de Windows react-pdf la toma como URL y no la carga.
const png = (f: string) => `data:image/png;base64,${readFileSync(path.resolve(process.cwd(), "public/brand/olaf", f)).toString("base64")}`;
const brand = { primary: "#504A2C", cream: "#E5E1D8", logo_url: png("logotipo.png"), isotype_url: png("isotipo.png"), billing_email: "facturas@olaf.mx" };
const render = async (b: Record<string, unknown>) => {
  const qr = await toDataURL(facturaMailto("facturas@olaf.mx", "Olaf Osteria"), { errorCorrectionLevel: "M", margin: 2, width: 600, color: { dark: brand.primary, light: brand.cream } });
  return renderToBuffer(<FacturaCardPdf restaurant="Olaf Osteria" brand={b as typeof brand} qr={qr} />);
};

const pages = (b: Buffer) => b.toString("latin1").match(/\/Count (\d+)/)?.[1];

describe("FacturaCardPdf", () => {
  it("renderiza una sola hoja con imagenes", async () => {
    const buf = await render(brand);
    const txt = buf.toString("latin1");
    expect(txt.slice(0, 4)).toBe("%PDF");
    expect(txt).toMatch(/\/Subtype \/Image/);
    expect(pages(buf)).toBe("1");
    if (process.env.PDF_OUT) writeFileSync(process.env.PDF_OUT, buf);
  });
  it("sin logo ni isotipo usa el nombre en texto y sigue en una hoja", async () => {
    const buf = await render({ ...brand, logo_url: undefined, isotype_url: undefined });
    expect(pages(buf)).toBe("1");
  });
});
