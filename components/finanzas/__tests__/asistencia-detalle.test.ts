import { describe, expect, test } from "vitest";
import type { Marca } from "@/lib/reglas/asistencia";
import { detalleCelda } from "../cierre";

const tz = "America/Mexico_City"; // UTC-6 en noviembre
const m = (kind: Marca["kind"], at: string): Marca => ({ day: "2026-11-11", kind, at, result: "dentro", distance_m: 5 });

describe("detalleCelda", () => {
  test("entrada y salida con horas", () => {
    expect(detalleCelda([m("entrada", "2026-11-11T20:58:00Z"), m("salida", "2026-11-12T05:10:00Z")], tz)).toBe("Entrada 14:58 · Salida 23:10 · 8.2 h");
  });
  test("solo entrada", () => {
    expect(detalleCelda([m("entrada", "2026-11-11T20:58:00Z")], tz)).toBe("Entrada 14:58");
  });
  test("sin marcas", () => {
    expect(detalleCelda([], tz)).toBe("");
  });
});
