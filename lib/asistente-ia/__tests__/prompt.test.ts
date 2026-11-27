import { describe, expect, it } from "vitest";
import { armarMensajes, sistema } from "../prompt";
import type { Fila } from "../historial";

const fila = (i: number, de: Fila["de"] = i % 2 ? "asistente" : "andres"): Fila =>
  ({ id: String(i), restaurant_id: "r", user_id: "u", at: "2026-11-26T20:00:00Z", de, texto: `m${i}`, accion: null, estado: null, tokens_in: null, tokens_out: null, tokens_cache: null });
const base = { notas: [], texto: "nuevo", ahora: new Date("2026-11-27T05:30:00Z"), timezone: "America/Mexico_City" };

describe("sistema", () => {
  it("no cambia entre llamadas ni lleva fecha", () => {
    expect(sistema("Olaf")).toBe(sistema("Olaf"));
    expect(sistema("Olaf")).not.toMatch(/2026|\d{1,2}:\d{2}/);
  });
  it("prohíbe saludar", () => expect(sistema("Olaf")).toContain("Nunca saludes"));
  it("explica los avisos del sistema", () => expect(sistema("Olaf")).toContain('empiezan con "Aviso del sistema"'));
  // Sin esta regla, Haiku a veces contestaba "Consulto el informe…" sin llamar herramientas e inventaba un link.
  it("obliga a consultar antes de contestar y prohíbe direcciones web", () => {
    expect(sistema("Olaf")).toContain("Nunca contestes que vas a consultar algo: llama tus herramientas primero");
    expect(sistema("Olaf")).toContain("No escribas direcciones web");
  });
  it("avisa que las horas de la base vienen en UTC", () =>
    expect(sistema("Olaf")).toContain("Las horas que vienen de la base están en UTC; conviértelas a la hora del encabezado antes de contestar o de filtrar por día."));
});

describe("armarMensajes", () => {
  it("solo los últimos 10 mas la nueva", () => {
    const hoy = Array.from({ length: 14 }, (_, i) => fila(i + 1, i % 2 ? "asistente" : "andres"));
    const m = armarMensajes({ ...base, hoy });
    expect(m.length).toBe(11);
    expect(m[0].content).toContain("m5");
    expect(m[0].content).not.toContain("m4");
    expect(m.at(-1)!.content).toContain("nuevo");
  });
  it("resultado de tarjeta (accion sin datos) va como user con aviso y los turnos seguidos se juntan", () => {
    const m = armarMensajes({ ...base, hoy: [fila(0, "andres"), fila(1, "accion"), fila(2, "asistente")] });
    expect(m.map((x) => x.role)).toEqual(["user", "assistant", "user"]);
    expect(m[0].content).toContain("m0\n\n(Aviso del sistema: m1)");
  });
  it("propuesta (accion con datos) va como assistant con su prefijo", () => {
    const p = { ...fila(1, "accion"), accion: { texto: "x" } } as unknown as Fila;
    const m = armarMensajes({ ...base, hoy: [fila(0, "andres"), p] });
    expect(m.map((x) => x.role)).toEqual(["user", "assistant", "user"]);
    expect(m[1].content).toBe("(Propuesta para confirmar: m1)");
  });
  it("fecha en el mensaje nuevo, zona del restaurante con su desfase", () => {
    const m = armarMensajes({ ...base, hoy: [] });
    expect(m.at(-1)!.content.startsWith("[Hoy: jueves 26 nov 2026, 23:30 (GMT-6)]")).toBe(true);
  });
  it("quita el saludo de las respuestas antes de mandarlas", () => {
    const m = armarMensajes({ ...base, hoy: [fila(0, "andres"), { ...fila(1, "asistente"), texto: "Hola, Andrés.\nHoy…" }] });
    expect(m[1].content).toBe("Hoy…");
  });
  it("una respuesta que solo era el saludo no se manda", () => {
    const m = armarMensajes({ ...base, hoy: [fila(0, "andres"), { ...fila(1, "asistente"), texto: "Hola." }, fila(2, "andres")] });
    expect(m.map((x) => x.role)).toEqual(["user"]);
    expect(m[0].content).not.toContain("Hola");
  });
  it("notas al inicio", () => {
    const m = armarMensajes({ ...base, notas: ["El limón es de Lupita"], hoy: [fila(0, "andres")] });
    expect(m[0].content.startsWith("Notas de Andrés:\n- El limón es de Lupita")).toBe(true);
  });
});
