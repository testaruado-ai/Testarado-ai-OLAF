import { describe, expect, it } from "vitest";
import {
  CATEGORIAS_OMISION,
  diaPorOmision,
  diasPermitidos,
  montoValido,
  resumenGastos,
  rutaCaja,
  sufijoEstado,
  type Corte,
  type Gasto,
} from "../caja";

describe("sufijoEstado", () => {
  const c = { day: "2026-11-19", estado: "rechazado" } as Corte;
  it("dice el estado del corte del día o nada", () => {
    expect(sufijoEstado("2026-11-19", [c])).toBe(" · rechazado");
    expect(sufijoEstado("2026-11-18", [c])).toBe("");
  });
});

const g = (monto: number, categoria: string | null, id = "x"): Gasto => ({
  id,
  day: "2026-11-19",
  monto,
  concepto: "c",
  categoria,
  origen: "dueno",
  foto: null,
  creado_por: null,
  created_at: "2026-11-19T10:00:00Z",
});

describe("montoValido", () => {
  it("acepta montos sin comas con hasta 2 decimales", () => {
    for (const t of ["1500", "12.5", "0"]) expect(montoValido(t)).toBe(true);
  });
  it("rechaza lo demás", () => {
    for (const t of ["1,500", "-3", "1.234", "", "abc"]) expect(montoValido(t)).toBe(false);
  });
});

describe("diaPorOmision", () => {
  const tz = "America/Mexico_City";
  it("antes de las 06:00 da el día anterior", () => {
    expect(diaPorOmision(Date.parse("2026-11-18T09:40:00Z"), tz)).toBe("2026-11-17");
  });
  it("a las 07:00 da el mismo día", () => {
    expect(diaPorOmision(Date.parse("2026-11-18T13:00:00Z"), tz)).toBe("2026-11-18");
  });
});

describe("diasPermitidos", () => {
  it("hoy y 7 anteriores, del más nuevo al más viejo", () => {
    const d = diasPermitidos("2026-11-19");
    expect(d).toHaveLength(8);
    expect(d[0]).toBe("2026-11-19");
    expect(d[7]).toBe("2026-11-12");
  });
});

describe("resumenGastos", () => {
  it("ordena categorías, separa vales y suma con centavos", () => {
    const r = resumenGastos([
      g(0.2, "Otros", "a"),
      g(0.1, "Otros", "b"),
      g(5, "Zzz", "c"),
      g(7, "Personal", "d"),
      { ...g(3, null, "e"), origen: "tarjeta" },
      { ...g(2, null, "f"), origen: "tarjeta" },
    ]);
    expect(r.categorias.map((c) => c.categoria)).toEqual(["Personal", "Otros", "Zzz"]);
    expect(r.categorias[1].total).toBe(0.3);
    expect(r.vales.total).toBe(5);
    expect(r.vales.gastos).toHaveLength(2);
    expect(r.total).toBe(17.3);
  });
  it("un vale con categoría cuenta en la categoría", () => {
    const r = resumenGastos([{ ...g(4, "Marketing"), origen: "tarjeta" }]);
    expect(r.categorias[0].categoria).toBe("Marketing");
    expect(r.vales.gastos).toHaveLength(0);
  });
});

it("rutaCaja y categorías", () => {
  expect(rutaCaja("r1", "cortes", "2026-11-19")).toMatch(/^r1\/cortes\/2026-11-19\/[0-9a-f-]+\.jpg$/);
  expect(CATEGORIAS_OMISION).toHaveLength(8);
});
