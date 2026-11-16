import { describe, expect, it } from "vitest";
import { orderText } from "../order-text";

describe("orderText", () => {
  const lines = [
    { name: "Pinot Grigio", winery: "Norte", color: "blanco", qty: 2, cost: 250 },
    { name: "Trebbiano", winery: "Sur", color: "blanco", qty: 1, cost: 350 },
    { name: "Violante", winery: "Casa", color: "tinto", qty: 3, cost: 330 },
  ];
  const text = orderText("Proveedor Demo", "2026-11-15", lines);

  it("agrupa por color con subtotal y sin total general", () => {
    expect(text).toContain("Pedido de vinos – Proveedor Demo – domingo, 15 de noviembre de 2026");
    expect(text).toContain("• Pinot Grigio (Norte) — 2 × $250.00 = $500.00");
    expect(text).toContain("Subtotal blancos: $850.00");
    expect(text).toContain("Subtotal tintos: $990.00");
    expect(text.replace(/Subtotal/g, "")).not.toMatch(/total/i);
    expect(text).not.toContain("ROSADOS");
  });
});
