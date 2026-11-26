import { expect, test } from "vitest";
import { ago, boardView, isStale } from "../board";
import type { Area, Shortage, Status } from "../types";

const NOW = Date.parse("2026-11-15T12:00:00Z");
const h = (n: number) => new Date(NOW - n * 3600e3).toISOString();
const s = (id: string, area: Area, status: Status, created: string, updated = created): Shortage => ({
  id, area, status, product_id: null, description: id, qty: null, created_by: null,
  approved_by: null, approved_at: null, created_at: created, updated_at: updated,
});
const WEEK_AGO = NOW - 7 * 864e5;

test("boardView: agrupa por estado, ordena del mas nuevo al mas viejo y deja fuera resueltos de hace mas de 7 dias", () => {
  const rows = [
    s("a", "cocina", "capturado", h(3)),
    s("b", "barra", "capturado", h(1)),
    s("c", "cocina", "aprobado", h(5)),
    s("p", "barra", "pedido", h(8)),
    s("d", "limpieza", "resuelto", h(30)),
    s("e", "cocina", "resuelto", h(200), h(190)),
  ];
  const v = boardView(rows, "todas", WEEK_AGO);
  expect(v.lists.capturado.map((x) => x.id)).toEqual(["b", "a"]);
  expect(v.lists.aprobado.map((x) => x.id)).toEqual(["c"]);
  expect(v.lists.pedido.map((x) => x.id)).toEqual(["p"]);
  expect(v.lists.resuelto.map((x) => x.id)).toEqual(["d"]);
  expect(v.areaCounts).toEqual({ todas: 5, cocina: 2, limpieza: 1, barra: 2 });
  const b = boardView(rows, "barra", WEEK_AGO);
  expect(b.lists.capturado.map((x) => x.id)).toEqual(["b"]);
  expect(b.lists.aprobado).toEqual([]);
  expect(b.areaCounts).toEqual(v.areaCounts);
});

test("isStale: solo por aprobar y con mas de 2 horas", () => {
  expect(isStale(s("a", "cocina", "capturado", h(3)), NOW)).toBe(true);
  expect(isStale(s("b", "cocina", "capturado", h(1)), NOW)).toBe(false);
  expect(isStale(s("c", "cocina", "aprobado", h(3)), NOW)).toBe(false);
});

test("ago: futuro es \"justo ahora\" y las horas no se redondean hacia arriba", () => {
  expect(ago(new Date(NOW + 45_000).toISOString(), NOW)).toBe("justo ahora");
  expect(ago(h(119 / 60), NOW)).toBe("hace 1 hora");
  expect(ago(h(121 / 60), NOW)).toBe("hace 2 horas");
  expect(ago(h(0.5), NOW)).toBe("hace 30 minutos");
});
