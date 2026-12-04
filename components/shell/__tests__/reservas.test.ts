import { describe, expect, it } from "vitest";
import { juntarReservas, listaDe, normalizarHora, resumen, servicioDeHora } from "../reservas";

describe("normalizarHora", () => {
  it.each([
    ["7:30 pm", "19:30"],
    ["19.30", "19:30"],
    ["7 PM", "19:00"],
    ["08:05", "08:05"],
    ["12 am", "00:00"],
    ["12:15 pm", "12:15"],
    ["7:30 p. m.", "19:30"],
    ["7:30 p.m.", "19:30"],
    ["7:30pm", "19:30"],
    ["19:30 hrs", "19:30"],
    ["19:30 h", "19:30"],
    ["19:30:00", "19:30"],
    ["mañana", null],
    ["25:00", null],
    ["19:75", null],
    [null, null],
  ])("%s -> %s", (entrada, salida) => expect(normalizarHora(entrada)).toBe(salida));
});

describe("servicioDeHora", () => {
  it.each([
    ["12:59", "desayuno"],
    ["13:00", "comida"],
    ["17:59", "comida"],
    ["18:00", "cena"],
  ])("%s -> %s", (h, s) => expect(servicioDeHora(h)).toBe(s));
});

describe("resumen", () => {
  it("suma por servicio y deja fuera lo incompleto", () => {
    const r = resumen([
      { hora: "09:00", nombre: "A", personas: 2 },
      { hora: "7:30 pm", nombre: "B", personas: 4 },
      { hora: "20:00", nombre: "C", personas: 3 },
      { hora: null, nombre: "D", personas: 5 },
      { hora: "14:00", nombre: "E", personas: null },
      { hora: "14:00", nombre: "F", personas: 0 },
    ]);
    expect(r.desayuno).toMatchObject({ personas: 2, reservaciones: 1 });
    expect(r.comida).toMatchObject({ personas: 0, reservaciones: 0, lista: [] });
    expect(r.cena).toMatchObject({ personas: 7, reservaciones: 2 });
    expect(r.cena.lista.map((x) => x.hora)).toEqual(["19:30", "20:00"]);
  });
});

// Capturas reales de OpenTable del 20 nov: un día ocupó 3 pantallas que se enciman.
describe("juntarReservas", () => {
  it("una reservación que sale en dos capturas cuenta una vez", () => {
    const a = [{ hora: "17:06", nombre: "Alvin Chin", personas: 2 }, { hora: "19:43", nombre: "Fernanda Sanchez", personas: 2 }];
    const b = [{ hora: null, nombre: "Alvin Chin", personas: 2 }, { hora: "19:43", nombre: "Fernanda  Sanchez ", personas: 2 }, { hora: "20:01", nombre: "Miguel Zamora", personas: 7 }];
    expect(juntarReservas([a, b])).toEqual([
      { hora: "17:06", nombre: "Alvin Chin", personas: 2 },
      { hora: "19:43", nombre: "Fernanda Sanchez", personas: 2 },
      { hora: "20:01", nombre: "Miguel Zamora", personas: 7 },
    ]);
  });
  it("mismo nombre a otra hora son dos reservaciones", () => {
    expect(juntarReservas([[{ hora: "14:00", nombre: "Luis", personas: 2 }], [{ hora: "8:00 pm", nombre: "Luis", personas: 4 }]])).toHaveLength(2);
  });
});

// La lista guardada con el pack (0059) es JSON de la base: lo que no tenga forma de reservación no se enseña.
describe("listaDe", () => {
  it("ordena por hora y deja fuera lo que no es una reservación", () => {
    expect(listaDe([
      { hora: "20:00", nombre: "C", personas: 3 },
      { hora: "7:30 pm", nombre: "B", personas: 4 },
      { hora: "mañana", nombre: "X", personas: 2 },
      { hora: "14:00", nombre: "Y", personas: 0 },
      { hora: "14:00", personas: 2 },
      null,
      "texto",
    ])).toEqual([{ hora: "19:30", nombre: "B", personas: 4 }, { hora: "20:00", nombre: "C", personas: 3 }]);
  });
  it.each([null, undefined, "[]", { hora: "20:00" }, 5])("%j no es una lista", (x) => expect(listaDe(x)).toEqual([]));
});
