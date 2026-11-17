import { expect, test } from "vitest";
import type { OrderStatus } from "@/lib/reglas/pedido";
import { groupSections } from "../sections";
import type { Item } from "../types";

const it_ = (id: string, section: string, sort: number, status: OrderStatus): Item =>
  ({ id, product_id: id, qty: 1, unit: "pz", status, updated_at: "", name: id, area: "cocina", section, sort, supplier_id: null, from_week: null });

test("groupSections: agrupa por sección en orden de sort y cuenta estados", () => {
  const g = groupSections([
    it_("b", "Secos", 20, "pendiente"),
    it_("a", "Almacén", 10, "recibido"),
    it_("c", "Secos", 21, "pedido"),
    it_("d", "Almacén", 11, "pendiente"),
    it_("e", "Secos", 22, "recibido"),
  ]);
  expect(g.map((s) => s.section)).toEqual(["Almacén", "Secos"]);
  expect(g[1]).toMatchObject({ pendientes: 1, pedidos: 1, recibidos: 1, pct: 33 });
  expect(g[1].items.map((i) => i.id)).toEqual(["b", "c", "e"]);
  expect(groupSections([])).toEqual([]);
});
