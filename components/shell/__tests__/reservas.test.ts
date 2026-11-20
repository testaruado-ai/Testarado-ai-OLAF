import { describe, expect, it } from "vitest";
import { normalizarHora, resumen, servicioDeHora } from "../reservas";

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
    ["11:59", "desayuno"],
    ["12:00", "comida"],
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
