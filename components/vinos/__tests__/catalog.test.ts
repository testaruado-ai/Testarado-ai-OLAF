import { expect, test } from "vitest";
import { money } from "@/lib/format";
import type { Wine } from "../types";
import { fold, menuText, mergeServer, summarizeWines, wineTone } from "../catalog";

const W = (over: Partial<Wine>): Wine => ({
  id: "x", name: "Vino", denomination: null, abv: null, vintage: null, winery: "Bodega", color: "tinto",
  supplier_id: null, cost: null, bottle_price_override: null, glass_price: null, grape: null, on_list: true, is_new: false, stock: 1, ...over,
});

test("wineTone: fuera de carta null; sin botellas antes que precio; precio distinto dorado; si no verde", () => {
  expect(wineTone(W({ on_list: false, stock: 0 }), 5)).toBeNull();
  expect(wineTone(W({ stock: 0, cost: 670, bottle_price_override: 2330 }), 5)).toBe("down");
  expect(wineTone(W({ cost: 670, bottle_price_override: 2330 }), 5)).toBe("ref");
  expect(wineTone(W({ cost: 670, bottle_price_override: null }), 5)).toBe("ok");
  expect(wineTone(W({ cost: null, bottle_price_override: 2175 }), 5)).toBe("ok");
  expect(summarizeWines([W({ stock: 0 }), W({ cost: 670, bottle_price_override: 2330 }), W({}), W({ on_list: false })], 5))
    .toEqual({ down: 1, ref: 1, ok: 1 });
});

test("menuText: solo en carta, por color en el orden de COLORS, con copa", () => {
  const t = menuText([
    W({ name: "Haurio Chianti", winery: "Mormoraia", color: "tinto", cost: 475, bottle_price_override: 1650, glass_price: 240 }),
    W({ name: "Olli", winery: null, color: "blanco", bottle_price_override: 980 }),
    W({ name: "Fuera", color: "tinto", on_list: false, bottle_price_override: 999 }),
  ], 5);
  expect(t).toBe(`BLANCOS\nOlli — — — ${money(980)}\n\nTINTOS\nHaurio Chianti — Mormoraia — ${money(1650)} · copa ${money(240)}`);
});

test("fold: sin acentos ni mayusculas", () => {
  expect(fold("Rose di Nerè").includes(fold("NERE"))).toBe(true);
});

test("mergeServer toma el servidor salvo el stock de los pendientes", () => {
  const srv = [{ id: "a", stock: 2 }, { id: "b", stock: 5 }];
  const loc = [{ id: "a", stock: 0 }, { id: "b", stock: 9 }];
  expect(mergeServer(srv, loc, new Set(["b"]))).toEqual([{ id: "a", stock: 2 }, { id: "b", stock: 9 }]);
});
