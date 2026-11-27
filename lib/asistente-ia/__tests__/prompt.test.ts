import { describe, expect, it } from "vitest";
import { armarMensajes, sistema } from "../prompt";
import type { Fila } from "../historial";

const fila = (i: number, de: Fila["de"] = i % 2 ? "asistente" : "andres"): Fila =>
  ({ id: String(i), restaurant_id: "r", user_id: "u", at: "2026-11-26T20:00:00Z", de, texto: `m${i}`, accion: null, estado: null, tokens_in: null, tokens_out: null, tokens_cache: null });
const base = { notas: [], texto: "nuevo", ahora: new Date("2026-11-27T05:30:00Z"), timezone: "America/Mexico_City" };

describe("sistema", () => {
  it("no cambia entre llamadas ni lleva fecha", () => {
    expect(sistema("Olaf")).toBe(sistema("Olaf"));
    // Los ejemplos de cómo escribir horas ("7:30 de la mañana") son fijos; lo que no puede ir es la hora de ahora.
    expect(sistema("Olaf").replace(/"\d{1,2}:\d{2} (de la|del) [a-zíñ]+"/g, "")).not.toMatch(/2026|\d{1,2}:\d{2}/);
  });
  it("prohíbe saludar", () => expect(sistema("Olaf")).toContain("Nunca saludes"));
  it("explica los avisos del sistema", () => expect(sistema("Olaf")).toContain('empiezan con "Aviso del sistema"'));
  // Sin esta regla, Haiku a veces contestaba "Consulto el informe…" sin llamar herramientas e inventaba un link.
  it("obliga a consultar antes de contestar y prohíbe direcciones web", () => {
    expect(sistema("Olaf")).toContain("Nunca contestes que vas a consultar algo: llama tus herramientas primero");
    expect(sistema("Olaf")).toContain("No escribas direcciones web");
  });
  // En vivo dijo "los lunes no aparecen porque el restaurante no abre" y mandó a buscar platillos a Finanzas o Caja.
  it("no adivina por qué falta un dato ni manda a una pantalla que no lo tiene", () => {
    expect(sistema("Olaf")).toContain("sin adivinar por qué falta");
    expect(sistema("Olaf")).toContain("no guarda venta por platillo ni cuántos clientes llegan");
    expect(sistema("Olaf")).toContain("nunca mandes a una pantalla que no tiene lo que pidió");
  });
  // En vivo repetía palabra por palabra una respuesta vieja de hoy ("No encuentro a Edras") sin volver a buscar.
  it("vuelve a buscar aunque ya haya contestado algo parecido hoy", () =>
    expect(sistema("Olaf")).toContain("vuelve a llamar tus herramientas aunque ya hayas contestado algo parecido hoy"));
  // Antes decía "18:50 UTC, 12:50 en tu hora" y "la búsqueda por actor no está disponible".
  it("habla sin palabras técnicas y con horas de todos los días", () => {
    expect(sistema("Olaf")).not.toContain("UTC;");
    expect(sistema("Olaf")).toContain("nunca tabla, columna, filtro, búsqueda, consulta, bitácora, actor, herramienta, base de datos, id, UTC ni zona horaria");
    expect(sistema("Olaf")).toContain("12:50 del mediodía");
    expect(sistema("Olaf")).toContain("no cuentes dónde buscaste ni ofrezcas buscar otra vez");
  });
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
  it("fecha en el mensaje nuevo, en la hora del restaurante y sin zona", () => {
    const m = armarMensajes({ ...base, hoy: [] });
    expect(m.at(-1)!.content.startsWith("[Hoy: jueves 26 nov 2026, 11:30 de la noche]")).toBe(true);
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
