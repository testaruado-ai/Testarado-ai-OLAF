import { describe, expect, it } from "vitest";
import { mergeItem } from "../merge";

const local = { id: "1", status: "pedido", updated_at: "2026-11-15T10:00:05.000Z" };

describe("mergeItem", () => {
  it("ignora un incoming mas viejo", () => {
    const old = { ...local, status: "pendiente", updated_at: "2026-11-15T10:00:01.000Z" };
    expect(mergeItem(local, old)).toBe(local);
  });
  it("aplica un incoming mas nuevo", () => {
    const next = { ...local, status: "recibido", updated_at: "2026-11-15T10:00:09.000Z" };
    expect(mergeItem(local, next)).toBe(next);
  });
  it("aplica un incoming con la misma marca de tiempo", () => {
    const same = { ...local, status: "recibido" };
    expect(mergeItem(local, same)).toBe(same);
  });
});
