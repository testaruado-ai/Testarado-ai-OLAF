import { describe, expect, it } from "vitest";
import { longDateEs, orderSections, orderState, pdfFileName, wineDetail, type DocLine } from "../order-doc";

const line = (color: string | null, qty: number, cost: number, name = "V"): DocLine => ({ name, winery: null, color, qty, cost, detail: null });

describe("order-doc", () => {
  it("orderSections sigue el orden de COLORS, agrega Otros y calcula subtotal", () => {
    const s = orderSections([line("tinto", 1, 100), line(null, 1, 50), line("blanco", 2, 250), line("blanco", 2, 350), line("gris", 1, 10)]);
    expect(s.map((x) => x.label)).toEqual(["Blancos", "Tintos", "Otros"]);
    expect(s[0]).toMatchObject({ subtotal: 1200, bottles: 4 });
    expect(s[2].rows).toHaveLength(2);
  });
  it("pdfFileName quita acentos y simbolos", () => {
    expect(pdfFileName("Terra & Mondo", "2026-11-15")).toBe("Pedido_Vino_TerraMondo_2026-11-15.pdf");
    expect(pdfFileName("Café Ñandú", "2026-01-02")).toBe("Pedido_Vino_CafeNandu_2026-01-02.pdf");
  });
  it("orderState", () => {
    expect(orderState([])).toBe("en_camino");
    expect(orderState([{ received_at: null }, { received_at: null }])).toBe("en_camino");
    expect(orderState([{ received_at: "x" }, { received_at: null }])).toBe("parcial");
    expect(orderState([{ received_at: "x" }, { received_at: "y" }])).toBe("recibido");
  });
  it("wineDetail", () => {
    expect(wineDetail({ denomination: "Veneto DOC", abv: 12.5, vintage: 2025 })).toBe("Veneto DOC · 12.5% · 2025");
    expect(wineDetail({ denomination: null, abv: null, vintage: null })).toBeNull();
  });
  it("longDateEs", () => {
    expect(longDateEs("2026-11-15")).toBe("15 de noviembre de 2026");
  });
});
