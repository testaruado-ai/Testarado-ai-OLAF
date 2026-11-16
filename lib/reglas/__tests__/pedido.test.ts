import { describe, expect, test } from "vitest";
import { nextStatus, pendingBySupplier, progress } from "../pedido";

describe("pedido", () => {
  test("nextStatus cicla", () => {
    expect(nextStatus("pendiente")).toBe("pedido");
    expect(nextStatus("pedido")).toBe("recibido");
    expect(nextStatus("recibido")).toBe("pendiente");
  });
  test("progress", () => {
    const items = [
      { status: "recibido" as const },
      { status: "pedido" as const },
      { status: "pendiente" as const },
      { status: "pendiente" as const },
    ];
    expect(progress(items)).toEqual({ total: 4, pedido: 1, recibido: 1, pct: 25 });
    expect(progress([])).toEqual({ total: 0, pedido: 0, recibido: 0, pct: 0 });
  });
  test("pendingBySupplier", () => {
    const r = pendingBySupplier("Pedido Restaurante Demo – Cocina", [
      { name: "Sal", qty: "1", unit: "", section: "Secos", supplier: null },
      { name: "Jitomate", qty: "3", unit: "kg", section: "Verduras", supplier: "Verdulería" },
    ]);
    expect(r).toHaveLength(2);
    expect(r[0].supplier).toBe("Verdulería");
    expect(r[0].text).toBe("Pedido Restaurante Demo – Cocina\nProveedor: Verdulería\n\nVERDURAS\n• Jitomate — 3 kg");
    expect(r[1].supplier).toBe("Sin proveedor");
    expect(r[1].text).toContain("• Sal — 1");
    expect(r[1].text.endsWith("1")).toBe(true);
  });
  test("pendingBySupplier agrupa secciones en orden de aparicion", () => {
    const r = pendingBySupplier("T", [
      { name: "a", qty: "1", unit: "u", section: "S2", supplier: "Zeta" },
      { name: "b", qty: "2", unit: "u", section: "S1", supplier: "Zeta" },
      { name: "c", qty: "3", unit: "u", section: "S2", supplier: "Zeta" },
    ]);
    expect(r[0].text).toBe("T\nProveedor: Zeta\n\nS2\n• a — 1 u\n• c — 3 u\n\nS1\n• b — 2 u");
  });
});
