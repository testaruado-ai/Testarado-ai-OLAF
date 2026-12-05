import { describe, expect, it } from "vitest";
import {
  CATEGORIAS_OMISION,
  descuadre,
  descuadreTexto,
  propinaDoble,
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

// Cortes reales de Olaf (fotos del 27 nov al 1 dic): el TOTAL del ticket de Mercado Pago es ventas + propinas con tarjeta.
describe("descuadre: el corte contra el ticket de la terminal", () => {
  it("1 dic: cuadra al centavo", () =>
    expect(descuadre({ debit: 3950, credit: 6190, debit_tips: 395, credit_tips: 700.55, terminal_total: 11235.55 })).toBe(0));
  it("28 nov: la terminal trae $75.75 de más (propina que no está en Wansoft)", () => {
    const d = descuadre({ debit: 12886.6, credit: 25815.56, debit_tips: 1654.95, credit_tips: 3092.09, terminal_total: 43524.95 });
    expect(d).toBe(75.75);
    expect(descuadreTexto(d!)).toBe("No cuadra con la terminal: trae $75.75 de más");
  });
  it("27 nov: trae de menos", () => {
    const d = descuadre({ debit: 11741, credit: 21531, debit_tips: 1645.68, credit_tips: 3306.9, terminal_total: 38043.98 });
    expect(d).toBe(-180.6);
    expect(descuadreTexto(d!)).toBe("No cuadra con la terminal: trae $180.60 de menos");
  });
  it("sin total de terminal no se compara", () =>
    expect(descuadre({ debit: 100, credit: 100, debit_tips: 0, credit_tips: 0, terminal_total: null })).toBeNull());
  it("solo efectivo: terminal en 0 cuadra", () =>
    expect(descuadre({ debit: 0, credit: 0, debit_tips: 0, credit_tips: 0, terminal_total: 0 })).toBe(0));
});

// Corte real del vie 4 dic 2026: se capturó el "Total tarjeta" (venta + propina) en Débito y Crédito, y la propina otra vez.
describe("propinaDoble: Débito y Crédito capturados con la propina incluida", () => {
  const real = { debit: 2281.25, credit: 5961.5, debit_tips: 281.25, credit_tips: 571.5, terminal_total: 8242.75 };
  it("lo reconoce: la terminal da justo Débito + Crédito y hay propina", () => {
    expect(propinaDoble(real)).toBe(true);
    expect(descuadre(real)).toBe(-852.75); // justo la propina con tarjeta, contada dos veces
  });
  it("bien capturado (sin propina en las tarjetas) cuadra y no avisa", () => {
    const bien = { ...real, debit: 2000, credit: 5390 };
    expect(descuadre(bien)).toBe(0);
    expect(propinaDoble(bien)).toBe(false);
  });
  it("un descuadre cualquiera no es este caso", () =>
    expect(propinaDoble({ debit: 12886.6, credit: 25815.56, debit_tips: 1654.95, credit_tips: 3092.09, terminal_total: 43524.95 })).toBe(false));
  it("sin propina con tarjeta o sin total de terminal, tampoco", () => {
    expect(propinaDoble({ debit: 100, credit: 100, debit_tips: 0, credit_tips: 0, terminal_total: 200 })).toBe(false);
    expect(propinaDoble({ ...real, terminal_total: null })).toBe(false);
  });
});

describe("descuadre: cuando cuadra da 0, nunca -0", () => {
  it("0.3 contra 0.1 + 0.2 (el flotante da −5.5e-17)", () => {
    expect(descuadre({ debit: 0.1, credit: 0.2, debit_tips: 0, credit_tips: 0, terminal_total: 0.3 })).toBe(0);
  });
});
