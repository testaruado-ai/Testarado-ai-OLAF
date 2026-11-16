import { expect, test } from "vitest";
import type { OrderStatus } from "@/lib/reglas/pedido";
import { ORDER_TEXT, summarize, tone, type BarProduct, type Count } from "../board";

const P = (id: string, min: number | null, max: number | null): BarProduct => ({
  id, section: "Gin", name: id, unit: "bt", purchase_unit: null, units_per_purchase: 1,
  min_qty: min, max_qty: max, sort: 0, count: null, counted_on: null,
});
const c = (bottles: number, points = 0): Count => ({ bottles, points });

test("tone: null sin conteo o sin minimo; down/ref segun el pedido; ok arriba del minimo", () => {
  expect(tone(P("a", 1, 3), null, false)).toBeNull();
  expect(tone(P("a", null, null), c(0), false)).toBeNull();
  expect(tone(P("a", 1, 3), c(0, 0.5), false)).toBe("down");
  expect(tone(P("a", 1, 3), c(1), true)).toBe("ref");
  expect(tone(P("a", 1, 3), c(2), false)).toBe("ok");
});

test("tone: existencia = mínimo = máximo es ok y no se puede pasar al pedido", () => {
  expect(tone(P("t", 1, 1), c(1), false)).toBe("ok");
  const s = summarize([P("t", 1, 1)], new Map([["t", c(1)]]), new Set(), new Map(), "2026-11-16");
  expect(s).toMatchObject({ down: 0, ok: 1 });
  expect(s.addable).toEqual([]);
});

test("summarize: cuenta colores, contados de la semana y lo que se puede pasar al pedido", () => {
  const ps = [P("a", 1, 3), P("b", 1, 3), P("c", 1, null), P("d", 1, 3), P("e", null, null)];
  const counts = new Map<string, Count | null>([["a", c(0)], ["b", c(1)], ["c", c(0)], ["d", c(5)], ["e", null]]);
  const s = summarize(ps, counts, new Set(["b"]), new Map([["a", "2026-11-16"], ["b", "2026-11-08"]]), "2026-11-16");
  expect(s).toMatchObject({ down: 2, ref: 1, ok: 1, counted: 1, total: 5 });
  expect(s.addable.map((x) => [x.p.id, x.qty])).toEqual([["a", 3]]);
});

test("summarize acepta el estado del pedido por producto y ORDER_TEXT usa las palabras del Pedido", () => {
  const ps = [P("a", 1, 3), P("b", 1, 3)];
  const counts = new Map<string, Count | null>([["a", c(0)], ["b", c(0)]]);
  const s = summarize(ps, counts, new Map<string, OrderStatus>([["b", "recibido"]]), new Map(), "2026-11-16");
  expect(s).toMatchObject({ down: 1, ref: 1 });
  expect(ORDER_TEXT).toEqual({ pendiente: "En el pedido, falta pedir", pedido: "En camino", recibido: "Llegó, falta contar" });
});
