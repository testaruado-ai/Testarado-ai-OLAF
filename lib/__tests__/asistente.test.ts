import { describe, expect, it } from "vitest";
import { lineasCaja, lineasEquipo, lineasTareas, lineasTurnos, lineasVenta } from "../asistente-reglas";

const ll = (nombre: string, o: object = {}) => ({ nombre, entrada: "08:00", sinEntrada: false, tarde: false, salida: null, ...o });

describe("lineasVenta", () => {
  it("hoy y semana contra lo pasado", () =>
    expect(lineasVenta({ total: 12000, pasada: 10000 }, { venta: 50000, ventaPrev: 55000 })).toEqual([
      "Hoy: $12,000, 20% arriba del mismo día de la semana pasada.",
      "Semana: $50,000, 9% abajo de la pasada.",
    ]));
  it("sin venta de hoy", () =>
    expect(lineasVenta(null, { venta: 50000, ventaPrev: null })[0]).toBe("Hoy todavía no hay venta capturada."));
  it("día cerrado: Hoy está cerrado y la semana sigue", () =>
    expect(lineasVenta({ total: 1, pasada: null }, { venta: 50000, ventaPrev: null }, false)[0]).toBe("Hoy está cerrado."));
  it("semana en $0 (recién empieza) dice que no hay venta", () => expect(lineasVenta(null, { venta: 0, ventaPrev: 1000 })[1]).toBe("Semana: todavía sin venta capturada."));
  it("centavos se conservan", () => expect(lineasVenta({ total: 48300.5, pasada: null }, { venta: null, ventaPrev: null })[0]).toBe("Hoy: $48,300.50."));
});

describe("lineasEquipo", () => {
  it("tarde y sin entrada", () =>
    expect(lineasEquipo([ll("Ana"), ll("Erick", { entrada: "08:20", tarde: true }), ll("Jenny", { entrada: null, sinEntrada: true })])).toEqual([
      "Llegaron 2 de 3.", "Erick llegó tarde (08:20).", "Jenny no ha marcado entrada.",
    ]));
  it("todos bien", () => expect(lineasEquipo([ll("A"), ll("B"), ll("C")])).toEqual(["Llegaron todos a tiempo (3)."]));
  it("una persona a tiempo", () => expect(lineasEquipo([ll("A")])).toEqual(["Llegó a tiempo (1)."]));
  it("llegó 1 de 3", () =>
    expect(lineasEquipo([ll("A"), ll("B", { entrada: null, sinEntrada: true }), ll("C", { entrada: null })])[0]).toBe("Llegó 1 de 3."));
  it("nadie", () => expect(lineasEquipo([])).toEqual([]));
});

describe("lineasTurnos", () => {
  it("vacío", () => expect(lineasTurnos([])).toEqual([]));
  it("a cierre y con salida", () =>
    expect(lineasTurnos([{ nombre: "Alma", entra: "08:00", sale: null }, { nombre: "Luis", entra: "09:00", sale: "17:00" }])).toEqual(["Alma: 08:00 a cierre.", "Luis: 09:00 a 17:00."]));
});

describe("lineasCaja", () => {
  it("sin corte", () => expect(lineasCaja(null, { n: 0, total: 0 })).toEqual(["Todavía no suben el corte."]));
  it("corte y gastos", () =>
    expect(lineasCaja({ estado: "aprobado", por: "María", hora: "23:00", total: 3300 }, { n: 2, total: 450 })).toEqual(["Corte aprobado: $3,300 (subió María).", "2 gastos por $450."]));
  it("un gasto", () => expect(lineasCaja(null, { n: 1, total: 80 })[1]).toBe("1 gasto por $80."));
});

describe("lineasTareas", () => {
  it("faltan y todas hechas", () =>
    expect(lineasTareas([{ area: "cocina", hechas: 4, total: 5, faltan: ["Limpiar campana"] }, { area: "sala", hechas: 16, total: 16, faltan: [] }])).toEqual([
      "Cocina: 4 de 5 hechas. Falta: Limpiar campana.", "Sala: todas hechas (16).",
    ]));
  it("una sola tarea", () =>
    expect(lineasTareas([{ area: "sala", hechas: 1, total: 1, faltan: [] }, { area: "barra", hechas: 0, total: 1, faltan: ["A"] }])).toEqual(["Sala: su tarea está hecha.", "Barra: 0 de 1 hecha. Falta: A."]));
  it("varias faltan", () =>
    expect(lineasTareas([{ area: "barra", hechas: 0, total: 2, faltan: ["A", "B"] }])).toEqual(["Barra: 0 de 2 hechas. Faltan: A, B."]));
});
