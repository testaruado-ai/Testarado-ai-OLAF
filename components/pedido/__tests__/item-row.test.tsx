// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ItemRow } from "../item-row";
import type { Item } from "../types";

const item: Item = { id: "i1", product_id: "p1", qty: 2, unit: "kg", status: "pendiente", updated_at: "2026-12-05T00:00:00Z", name: "Mantequilla", area: "cocina", section: "Lácteos", sort: 1, supplier_id: null, from_week: null };
const fila = (p: Partial<Parameters<typeof ItemRow>[0]>) => renderToStaticMarkup(<ul><ItemRow item={item} flash={false} {...p} /></ul>);

// 5 dic 2026: un renglón ya guardado no se podía corregir ni quitar.
it("quien puede editar ve el lápiz, aparte del toque que cambia el estado", () => {
  const html = fila({ onToggle: () => {}, onEdit: () => {} });
  expect(html).toContain('aria-label="Corregir o quitar Mantequilla"');
  expect(html).toContain("Toca para cambiar el estado");
  // Dos botones hermanos, no uno dentro de otro.
  expect(html.match(/<button/g)).toHaveLength(2);
  expect(html).not.toMatch(/<button[^>]*>(?:(?!<\/button>)[^])*<button/);
});

it("quien solo ve el pedido no tiene lápiz ni botón", () => {
  const html = fila({});
  expect(html).not.toContain("Corregir o quitar");
  expect(html).not.toContain("<button");
  expect(html).toContain("Mantequilla");
});
