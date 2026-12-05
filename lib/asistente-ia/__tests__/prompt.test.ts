import { describe, expect, it } from "vitest";
import { armarMensajes, sistema } from "../prompt";
import { MANUAL } from "../manual";
import type { Fila } from "../historial";

const fila = (i: number, de: Fila["de"] = i % 2 ? "asistente" : "andres"): Fila =>
  ({ id: String(i), restaurant_id: "r", user_id: "u", at: "2026-11-26T20:00:00Z", de, texto: `m${i}`, accion: null, estado: null, tokens_in: null, tokens_out: null, tokens_cache: null });
const base = { notas: [], texto: "nuevo", ahora: new Date("2026-11-27T05:30:00Z"), timezone: "America/Mexico_City", diaLaboral: "2026-11-26" };

describe("sistema", () => {
  it("no cambia entre llamadas ni lleva fecha", () => {
    expect(sistema("Olaf")).toBe(sistema("Olaf"));
    // Los ejemplos de cómo escribir horas ("7:30 de la mañana") son fijos; lo que no puede ir es la hora de ahora.
    expect(sistema("Olaf").replace(/"\d{1,2}:\d{2} (de la|del) [a-zíñ]+"/g, "")).not.toMatch(/2026|\d{1,2}:\d{2}/);
  });
  it("se llama Taru", () => expect(sistema("Olaf")).toMatch(/^Eres Taru, el asistente de Olaf /));
  it("prohíbe saludar", () => expect(sistema("Olaf")).toContain("Nunca saludes"));
  // El globo fijo pregunta "¿Cómo estás?": si Andrés lo contesta, Taru tiene que saber de qué le hablan.
  it("sabe que el chat ya saludó y contesta la plática en una línea", () => {
    expect(sistema("Olaf")).toContain("El chat ya saludó a Andrés por ti");
    expect(sistema("Olaf")).toContain("responde en una línea, amable y sin llamar herramientas");
  });
  it("pide emojis, el que venga al caso y máximo uno por punto", () => {
    expect(sistema("Olaf")).toContain("Pon un emoji al inicio de cada punto, el que venga al caso");
    expect(sistema("Olaf")).toContain("Máximo uno por punto");
  });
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
  // Andrés pidió que nunca invente números: todo sale de una herramienta en la misma respuesta.
  it("no inventa: dato de esta respuesta, sin estimar, y dice cuál falta", () => {
    const s = sistema("Olaf");
    expect(s).toContain("sale de una herramienta que llamaste en esta misma respuesta");
    expect(s).toContain('di "No tengo ese dato" y cuál falta');
    expect(s).toContain("Nunca estimes, redondees a ojo ni completes con promedios");
    expect(s).toContain("primero tráelos todos");
    // El manual y las cuentas con datos de esta respuesta (los costos con la fórmula) no son inventar.
    expect(s).toContain("del manual de abajo o de una cuenta que haces tú con datos que trajiste en esta misma respuesta");
  });
  it("hoy es el día de trabajo (fijo, sin fecha)", () =>
    expect(sistema("Olaf")).toContain('"Hoy", para tareas, gastos, asistencia y cortes, es el día de trabajo: cambia a las 6 de la mañana'));
  it("propone guardar como nota lo que Andrés le enseña", () => {
    expect(sistema("Olaf")).toContain('"de ahora en adelante…"');
    expect(sistema("Olaf")).toContain("propón guardarlo con proponer_nota");
  });
  it("dice lo que no puede: fotos, precios, platillos, insumos de cocina", () => {
    const s = sistema("Olaf");
    expect(s).toContain("No puedes subir ni ver fotos, cambiar precios");
    expect(s).toContain("borrar algo que no sea vino, proveedor, turno o nota");
    expect(s).toContain("promociones por platillo");
    expect(s).toContain("no hay inventario de cocina ni recetas");
  });
  it("lleva el manual de pantallas y la regla de usar solo el manual", () => {
    const s = sistema("Olaf");
    expect(s).toContain(MANUAL);
    expect(s).toContain("usa solo el manual de abajo");
    for (const x of ['"Pide foto"', '"Sugerir pedido"', '"Sugerir 4 semanas"', '"Mostrar QR de asistencia"', '"Subir factura"', "venta de bebidas (opcional)", "meta menos de 25 %", "firma dibujada con el dedo", '"Agregar a inicio"'])
      expect(MANUAL).toContain(x);
  });
});

describe("MANUAL", () => {
  // Subió de 2,800 a 3,000 el 4 dic 2026: la fórmula de propina y el corte contra la terminal no cabían. Sigue siendo un tope.
  it("compacto: máximo ~3,000 palabras", () => expect(MANUAL.split(/\s+/).length).toBeLessThanOrEqual(3000));
  it("sin palabras técnicas que el prompt prohíbe", () => {
    for (const w of ["tabla", "columna", "filtro", "búsqueda", "consulta", "bitácora", "actor", "herramienta", "base de datos", "id", "UTC", "zona horaria"])
      expect(MANUAL).not.toMatch(new RegExp(`(^|[^a-záéíóúñ])${w}([^a-záéíóúñ]|$)`, "i"));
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
  it("de 0:00 a 6:00 dice también el día de trabajo", () => {
    // Martes 1 dic, 3:15 de la madrugada en CDMX: el día de trabajo sigue siendo el lunes 30.
    const m = armarMensajes({ ...base, hoy: [], ahora: new Date("2026-12-01T09:15:00Z"), diaLaboral: "2026-11-30" });
    expect(m.at(-1)!.content).toBe("[Hoy: martes 1 dic 2026, 3:15 de la madrugada · día de trabajo: lunes 30 nov] nuevo");
  });
  it("una respuesta guardada vacía no se manda", () => {
    const m = armarMensajes({ ...base, hoy: [fila(0, "andres"), { ...fila(1, "asistente"), texto: "" }, fila(2, "andres")] });
    expect(m.map((x) => x.role)).toEqual(["user"]);
  });
  it("notas al inicio", () => {
    const m = armarMensajes({ ...base, notas: ["El limón es de Lupita"], hoy: [fila(0, "andres")] });
    expect(m[0].content.startsWith("Notas de Andrés:\n- El limón es de Lupita")).toBe(true);
  });
});
