import { APIUserAbortError } from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dbFalsa } from "./db-falsa";
import type { Fila } from "../historial";
import type { Ctx } from "../tipos";

const correrMock = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("@/lib/asistente", () => ({ responder: vi.fn() }));
vi.mock("@/lib/tenant", () => ({ requireModule: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("../chat", async (original) => ({ ...(await original<typeof import("../chat")>()), correrConClaude: () => correrMock.fn }));

import { requireModule } from "@/lib/tenant";
import { createClient } from "@/lib/supabase/server";
import { responderChat, type Correr } from "../chat";
import { GET, POST } from "@/app/api/asistente/chat/route";

const tenant = (role = "dueno") => ({
  restaurant: { id: "r1", slug: "olaf", name: "Olaf", settings: { timezone: "America/Mexico_City" } },
  membership: { display_name: "Andrés", role },
});
// Una sola respuesta por tabla: el arreglo sirve a cargarHoy y su `id` a guardar.
const mensajes = (filas: Partial<Fila>[] = []) => ({ data: Object.assign(filas, { id: "m1" }) });
const armar = (resp: Parameters<typeof dbFalsa>[0] = {}) => {
  const db = dbFalsa({ asistente_mensajes: mensajes(), ...resp });
  return { db, ctx: { tenant: tenant(), db, hoy: "2026-11-26" } as unknown as Ctx };
};
const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 3 };
type Herramienta = { name: string; run: (input: unknown) => Promise<string> };
/** Como el runner: busca cada herramienta por `name` y llama su `run`. */
const falso = (salida: { lineas: string[]; modulo: string | null }, llamar: { tool: string; input: unknown }[] = []): Correr =>
  async (params) => {
    for (const c of llamar) await (params.tools as Herramienta[]).find((t) => t.name === c.tool)!.run(c.input);
    return { texto: JSON.stringify(salida), usage };
  };
const inserts = (db: ReturnType<typeof dbFalsa>) => db.llamadas.filter((l) => l.metodo === "insert").map((l) => l.args[0] as Record<string, unknown>);
const tareaEdras = { tool: "proponer_tarea_extra", input: { persona: "Edras", dia: "2026-11-27", texto: "Limpiar cámara" } };
const staffEdras = { staff: { data: [{ id: "s1", name: "Edras" }] } };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  correrMock.fn.mockReset();
});

describe("responderChat", () => {
  it("guarda pregunta y respuesta con tokens", async () => {
    const { db, ctx } = armar();
    await responderChat(ctx, "¿Cómo va?", falso({ lineas: ["Venta $1,000"], modulo: null }));
    const [andres, asistente, ...resto] = inserts(db);
    expect(resto).toEqual([]);
    expect(andres).toMatchObject({ de: "andres", texto: "¿Cómo va?" });
    expect(asistente).toMatchObject({ de: "asistente", texto: "Venta $1,000", tokens_in: 10, tokens_out: 5, tokens_cache: 3 });
  });

  // El saludo del día lo pone el chat (saludoDeTaru): ni la primera respuesta lo lleva.
  it("la primera del día no lleva saludo", async () => {
    const { ctx } = armar();
    const r = await responderChat(ctx, "¿Cómo va?", falso({ lineas: ["Venta $1,000"], modulo: null }));
    expect(r.lineas).toEqual(["Venta $1,000"]);
  });

  it("propuesta sale en la respuesta", async () => {
    const { db, ctx } = armar(staffEdras);
    const r = await responderChat(ctx, "Dale a Edras limpiar cámara mañana", falso({ lineas: ["Te dejé la propuesta para confirmar"], modulo: null }, [tareaEdras]));
    expect(r.propuestas).toEqual([{ id: "m1", texto: "Andrés, ¿está bien? Tarea extra para Edras, vie 27 nov: Limpiar cámara" }]);
    expect(inserts(db)[1]).toMatchObject({ de: "accion", estado: "pendiente", texto: r.propuestas[0].texto });
  });

  it("sin tarjeta no dice que dejó propuesta: da el motivo real", async () => {
    // Persona que no existe: la herramienta falla, pero el modelo igual dice que la dejó.
    const { ctx } = armar({ staff: { data: [] } });
    const r = await responderChat(ctx, "Dale a Edras limpiar cámara mañana", falso({ lineas: ["Te dejé la propuesta para confirmar"], modulo: null }, [tareaEdras]));
    expect(r.propuestas).toEqual([]);
    expect(r.lineas.join(" ")).not.toMatch(/propuesta/i);
  });

  it("dice que dejó propuesta sin llamar la herramienta: reintenta una vez y sale la tarjeta", async () => {
    // Visto con "Paga la nómina de esta semana": a la primera Haiku contestó sin llamar proponer_pago.
    const { db, ctx } = armar(staffEdras);
    const correr = vi.fn<Correr>()
      .mockImplementationOnce(falso({ lineas: ["Te dejé la propuesta para confirmar"], modulo: null }))
      .mockImplementationOnce(falso({ lineas: ["Te dejé la propuesta para confirmar"], modulo: null }, [tareaEdras]));
    const r = await responderChat(ctx, "Dale a Edras limpiar cámara mañana", correr);
    expect(correr).toHaveBeenCalledTimes(2);
    expect(r.propuestas).toHaveLength(1);
    expect(r.lineas.join(" ")).toMatch(/Te dejé la propuesta/);
    expect(inserts(db).at(-1)).toMatchObject({ de: "asistente", tokens_in: 20, tokens_out: 10, tokens_cache: 6 });
  });

  it("si tampoco a la segunda, no insiste más y da el aviso", async () => {
    const { ctx } = armar(staffEdras);
    const correr = vi.fn(falso({ lineas: ["Te dejé la propuesta para confirmar"], modulo: null }));
    const r = await responderChat(ctx, "Dale a Edras limpiar cámara mañana", correr);
    expect(correr).toHaveBeenCalledTimes(2);
    expect(r.lineas.join(" ")).toMatch(/No pude dejar la propuesta/);
  });

  it("si la herramienta contestó con un motivo, no reintenta", async () => {
    const { ctx } = armar({ staff: { data: [] } });
    const correr = vi.fn(falso({ lineas: ["Te dejé la propuesta para confirmar"], modulo: null }, [tareaEdras]));
    await responderChat(ctx, "Dale a Edras limpiar cámara mañana", correr);
    expect(correr).toHaveBeenCalledTimes(1);
  });

  it("herramienta de propuesta no ejecuta", async () => {
    const { db, ctx } = armar(staffEdras);
    await responderChat(ctx, "Dale a Edras limpiar cámara mañana", falso({ lineas: ["Listo"], modulo: null }, [tareaEdras]));
    expect(db.llamadas.filter((l) => l.metodo === "rpc")).toEqual([]);
  });

  it("link del módulo", async () => {
    const { ctx } = armar();
    const r = await responderChat(ctx, "¿Quién trabaja mañana?", falso({ lineas: ["Edras 14:00"], modulo: "horarios" }));
    expect(r.link).toEqual({ href: "/olaf/horarios", label: "Horarios" });
  });

  it("sin link a un módulo que el dueño no abre", async () => {
    const { ctx } = armar();
    const r = await responderChat(ctx, "¿Quién marcó?", falso({ lineas: ["Edras 14:00"], modulo: "asistencia" }));
    expect(r.link).toBeNull();
  });
});

describe("ruta del chat", () => {
  const post = (body: unknown) => POST(new Request("http://x/api/asistente/chat", { method: "POST", body: JSON.stringify(body) }));
  const conDb = (resp: Parameters<typeof dbFalsa>[0] = {}, role = "dueno") => {
    const db = dbFalsa({ asistente_mensajes: mensajes(), ...resp });
    vi.mocked(requireModule).mockResolvedValue(tenant(role) as never);
    vi.mocked(createClient).mockResolvedValue(db as never);
    vi.stubEnv("ANTHROPIC_API_KEY", "llave-de-prueba");
    return db;
  };

  it("texto vacío o de 1001 da 400", async () => {
    conDb();
    for (const texto of ["   ", "x".repeat(1001)]) {
      const r = await post({ slug: "olaf", texto });
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: "Escribe tu pregunta (máximo 1000 letras)." });
    }
    expect(requireModule).not.toHaveBeenCalled();
    expect(correrMock.fn).not.toHaveBeenCalled();
  });

  it("jefe da 403", async () => {
    conDb({}, "jefe");
    const r = await post({ slug: "olaf", texto: "Hola" });
    expect(r.status).toBe(403);
    expect(correrMock.fn).not.toHaveBeenCalled();
  });

  it("sin key da 503", async () => {
    conDb();
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const r = await post({ slug: "olaf", texto: "Hola" });
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "El asistente no está configurado." });
  });

  it("tope 200 da 429", async () => {
    const at = new Date().toISOString();
    conDb({ asistente_mensajes: mensajes(Array.from({ length: 200 }, () => ({ de: "asistente", at, tokens_in: 1 }))) });
    const r = await post({ slug: "olaf", texto: "Hola" });
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: "Ya se usó el asistente 200 veces hoy. Sigue mañana." });
    expect(correrMock.fn).not.toHaveBeenCalled();
  });

  it("si no se puede leer el historial da 502 sin guardar ni llamar al modelo", async () => {
    const db = conDb({ asistente_mensajes: { data: null, error: { message: "x" } } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await post({ slug: "olaf", texto: "Hola" });
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: "No pude contestar. Intenta de nuevo." });
    expect(log.mock.calls).toEqual([["asistente", "error"]]);
    expect(inserts(db)).toEqual([]);
    expect(correrMock.fn).not.toHaveBeenCalled();
  });

  it("error de la API da 502", async () => {
    const db = conDb();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    correrMock.fn.mockRejectedValue(new Error("cuerpo secreto del error"));
    const r = await post({ slug: "olaf", texto: "Hola" });
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: "No pude contestar. Intenta de nuevo." });
    expect(log.mock.calls).toEqual([["asistente", "error"]]);
    expect(inserts(db).map((f) => f.de)).toEqual(["andres"]);
  });

  it("respuesta vacía da 502 y no guarda fila", async () => {
    const db = conDb();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    correrMock.fn.mockResolvedValue({ texto: JSON.stringify({ lineas: ["", "  "], modulo: null }), usage });
    const r = await post({ slug: "olaf", texto: "Hola" });
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: "No pude contestar. Intenta de nuevo." });
    expect(log.mock.calls).toEqual([["asistente", "vacio"]]);
    expect(inserts(db).map((f) => f.de)).toEqual(["andres"]);
  });

  it("se acaba el tiempo da 502", async () => {
    const db = conDb();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    correrMock.fn.mockRejectedValue(new APIUserAbortError());
    const r = await post({ slug: "olaf", texto: "Hola" });
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: "No pude contestar. Intenta de nuevo." });
    expect(log.mock.calls).toEqual([["asistente", "tiempo"]]);
    expect(inserts(db).map((f) => f.de)).toEqual(["andres"]);
  });

  it("GET da la plática de hoy", async () => {
    const at = new Date().toISOString();
    const accion = { tipo: "nota", texto: "Andrés, ¿está bien? Recordar X", datos: {}, detalle: ["X"] };
    conDb({
      asistente_mensajes: mensajes([
        { id: "a", de: "asistente", at, texto: "Hola, Andrés.\nTodo bien" },
        { id: "b", de: "accion", at, texto: accion.texto, accion, estado: "pendiente" },
      ]),
    });
    const r = await GET(new Request("http://x/api/asistente/chat?slug=olaf"));
    expect(await r.json()).toEqual({
      mensajes: [
        { id: "a", de: "asistente", lineas: ["Hola, Andrés.", "Todo bien"] },
        { id: "b", de: "accion", lineas: [accion.texto], accion: { texto: accion.texto, detalle: ["X"], estado: "pendiente" } },
      ],
    });
  });
});
