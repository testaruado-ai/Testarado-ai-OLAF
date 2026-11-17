import { describe, expect, test } from "vitest";
import {
  forgotten,
  learn,
  nextStatus,
  notArrived,
  outliers,
  pendingBySupplier,
  progress,
  suggest,
  waLink,
  type HistRow,
  type Stat,
} from "../pedido";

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
      { name: "Sal", qty: "1", unit: "", section: "Secos", supplierId: null, supplier: null },
      { name: "Jitomate", qty: "3", unit: "kg", section: "Verduras", supplierId: "v1", supplier: "Verdulería" },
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
      { name: "a", qty: "1", unit: "u", section: "S2", supplierId: "z", supplier: "Zeta" },
      { name: "b", qty: "2", unit: "u", section: "S1", supplierId: "z", supplier: "Zeta" },
      { name: "c", qty: "3", unit: "u", section: "S2", supplierId: "z", supplier: "Zeta" },
    ]);
    expect(r[0].text).toBe("T\nProveedor: Zeta\n\nS2\n• a — 1 u\n• c — 3 u\n\nS1\n• b — 2 u");
  });
  test("pendingBySupplier agrupa por id y cuenta renglones", () => {
    const r = pendingBySupplier("T", [
      { name: "a", qty: "1", unit: "u", section: "S", supplierId: "1", supplier: "Ana" },
      { name: "b", qty: "1", unit: "u", section: "S", supplierId: "2", supplier: "Ana" },
      { name: "c", qty: "1", unit: "u", section: "S", supplierId: "2", supplier: "Ana" },
      { name: "d", qty: "1", unit: "u", section: "S", supplierId: null, supplier: null },
    ]);
    expect(r).toHaveLength(3);
    expect(r.map((b) => b.count)).toEqual([1, 2, 1]);
    expect(r[2].supplier).toBe("Sin proveedor");
    expect(r[2].supplierId).toBeNull();
  });
});

describe("waLink", () => {
  test("normaliza telefono", () => {
    expect(waLink("+52 55 1234 5678", "hola")).toBe("https://wa.me/525512345678?text=hola");
    expect(waLink("55-1234-5678", "a b")).toBe("https://wa.me/525512345678?text=a%20b");
    expect(waLink("(55) 1234 5678", "x")).toContain("525512345678");
  });
  test("sin digitos es null", () => {
    expect(waLink("", "x")).toBeNull();
    expect(waLink(null, "x")).toBeNull();
  });
});

const row = (week: string, qty: number, unit = "pz", product_id = "aguacate", from_week: string | null = null): HistRow => ({
  week,
  product_id,
  area: "cocina",
  qty,
  unit,
  from_week,
});

describe("learn", () => {
  const base = [row("2026-01-05", 3), row("2026-01-12", 3), row("2026-01-19", 4), row("2026-01-26", 3)];
  test("mediana, semanas y frecuencia", () => {
    const { weeksByArea, stats } = learn(base);
    expect(weeksByArea.cocina).toBe(4);
    expect(stats.get("aguacate")).toEqual({ area: "cocina", unit: "pz", normal: 3, weeks: 4, freq: 1 });
  });
  test("una semana en otra unidad no cambia el normal", () => {
    const { stats } = learn([...base, row("2026-02-02", 2, "kg")]);
    expect(stats.get("aguacate")).toMatchObject({ unit: "pz", normal: 3, weeks: 4 });
  });
  test("renglon con from_week no cuenta", () => {
    const { weeksByArea, stats } = learn([...base, row("2026-02-02", 99, "pz", "aguacate", "2026-01-26")]);
    expect(weeksByArea.cocina).toBe(4);
    expect(stats.get("aguacate")!.weeks).toBe(4);
  });
  test("empate de unidad: gana la semana mas reciente", () => {
    const { stats } = learn([row("2026-01-05", 1, "pz"), row("2026-01-12", 2, "kg")]);
    expect(stats.get("aguacate")!.unit).toBe("kg");
  });
  test("mediana par promedia el centro", () => {
    const { stats } = learn([row("2026-01-05", 2), row("2026-01-12", 4)]);
    expect(stats.get("aguacate")!.normal).toBe(3);
  });
});

const stat = (over: Partial<Stat> = {}): Stat => ({ area: "cocina", unit: "pz", normal: 3, weeks: 4, freq: 1, ...over });

describe("outliers", () => {
  const stats = new Map([["a", stat()]]);
  const out = (qty: number, unit = "pz", s = stats) => outliers([{ product_id: "a", qty, unit }], s);
  test("fuera de rango", () => {
    expect(out(30)).toEqual([{ product_id: "a", qty: 30, normal: 3 }]);
    expect(out(1)).toHaveLength(1);
  });
  test("dentro de rango, otra unidad o pocas semanas no salen", () => {
    expect(out(4)).toHaveLength(0);
    expect(out(30, "kg")).toHaveLength(0);
    expect(out(30, "pz", new Map([["a", stat({ weeks: 2 })]]))).toHaveLength(0);
  });
});

describe("forgotten y suggest", () => {
  const stats = new Map([
    ["parmigiano", stat({ freq: 1 })],
    ["azafran", stat({ freq: 0.5, unit: "g", normal: 2 })],
  ]);
  test("menos de 4 semanas: vacio", () => {
    expect(forgotten("cocina", { cocina: 3, limpieza: 0, barra: 0 }, stats, new Set())).toEqual([]);
    expect(suggest("cocina", { cocina: 3, limpieza: 0, barra: 0 }, stats, new Set())).toEqual([]);
  });
  test("umbrales de frecuencia", () => {
    const w = { cocina: 4, limpieza: 0, barra: 0 };
    expect(forgotten("cocina", w, stats, new Set()).map((x) => x.product_id)).toEqual(["parmigiano"]);
    expect(suggest("cocina", w, stats, new Set())).toEqual([
      { product_id: "parmigiano", qty: 3, unit: "pz" },
      { product_id: "azafran", qty: 2, unit: "g" },
    ]);
  });
  test("lo presente no sale", () => {
    const w = { cocina: 4, limpieza: 0, barra: 0 };
    expect(suggest("cocina", w, stats, new Set(["parmigiano", "azafran"]))).toEqual([]);
  });
});

describe("notArrived", () => {
  test("solo pendiente o pedido del area que no estan en current", () => {
    const prev = [
      { product_id: "a", area: "cocina", status: "pendiente" as const },
      { product_id: "b", area: "cocina", status: "recibido" as const },
      { product_id: "c", area: "barra", status: "pedido" as const },
      { product_id: "d", area: "cocina", status: "pedido" as const },
      { product_id: "e", area: "cocina", status: "pendiente" as const },
    ];
    expect(notArrived(prev, [{ product_id: "e" }], "cocina").map((x) => x.product_id)).toEqual(["a", "d"]);
  });
});
