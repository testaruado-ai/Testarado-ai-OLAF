import Anthropic from "@anthropic-ai/sdk";
import { betaJSONSchemaOutputFormat, betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import type { BetaRunnableTool } from "@anthropic-ai/sdk/lib/tools/BetaRunnableTool";
import { responder } from "@/lib/asistente";
import { PREGUNTAS, TEMAS } from "@/lib/asistente-temas";
import { MODULES } from "@/lib/modulos";
import { ACCIONES } from "./acciones";
import { dueno, schema } from "./ayudas";
import { consultar, SCHEMA_CONSULTAR } from "./consultar";
import { cargarHoy, cargarNotas, conSaludo, guardar } from "./historial";
import { armarMensajes, sistema } from "./prompt";
import { leerTareas, SCHEMA_TAREAS } from "./tareas";
import type { Ctx } from "./tipos";

export type Correr = (params: {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  tools: unknown[];
  /** ms antes de cortar; por omisión LIMITE. */
  limite?: number;
}) => Promise<{ texto: string; usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens: number } }>;

/** Falla del modelo; `message` es un tipo fijo, lo único que se registra. */
export class FallaChat extends Error {}

// Antes del maxDuration de 60 s de la ruta, contando el reintento.
const LIMITE = 50_000;

// Solo pantallas que el dueño puede abrir: el link no puede llevarlo a una que no ve.
const DEL_DUENO = MODULES.filter((m) => m.roles.includes("dueno"));

const FORMATO = {
  type: "object",
  properties: {
    lineas: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 6, description: "Un punto corto por línea." },
    modulo: { anyOf: [{ type: "string", enum: DEL_DUENO.map((m) => m.key) }, { type: "null" }], description: "Pantalla que corresponde, o null." },
  },
  required: ["lineas", "modulo"],
  additionalProperties: false,
} as const;

type Rapida = Parameters<typeof responder>[1];
const RAPIDAS = PREGUNTAS.filter((id) => !id.startsWith("resumen_")) as Rapida[];
const ETIQUETAS: Record<string, string> = {
  revisar: "¿Qué reviso hoy?",
  ...Object.fromEntries(TEMAS.flatMap((t) => t.preguntas).map((p) => [p.id, p.label])),
};

/** La real: Claude Haiku con el tool runner del SDK (lee ANTHROPIC_API_KEY). */
export function correrConClaude(): Correr {
  const client = new Anthropic();
  return async ({ system, messages, tools, limite = LIMITE }) => {
    const runner = client.beta.messages.toolRunner(
      {
        model: "claude-haiku-5-5",
        max_tokens: 2000,
        output_config: { effort: "low", format: betaJSONSchemaOutputFormat(FORMATO) },
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        tools: tools as BetaRunnableTool[],
        messages,
        max_iterations: 6,
      },
      // Al vencer, el SDK lanza APIUserAbortError.
      { signal: AbortSignal.timeout(limite) },
    );
    // Cada vuelta del runner es una petición: se suman todas.
    const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0 };
    let final: Anthropic.Beta.BetaMessage | undefined;
    for await (const m of runner) {
      final = m;
      usage.input_tokens += m.usage.input_tokens;
      usage.output_tokens += m.usage.output_tokens;
      usage.cache_read_input_tokens += m.usage.cache_read_input_tokens ?? 0;
    }
    // Puede empezar con bloques de thinking: se lee solo el texto.
    const texto = (final?.content ?? []).flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    // Con max_tokens el JSON queda cortado: no sirve aunque traiga texto.
    if (!final || !texto || final.stop_reason === "refusal" || final.stop_reason === "max_tokens") throw new FallaChat(final?.stop_reason ?? "sin respuesta");
    return { texto, usage };
  };
}

function leerSalida(texto: string): { puntos: string[]; modulo: unknown } {
  let s: { lineas?: unknown; modulo?: unknown } | null = null;
  try {
    s = JSON.parse(texto);
  } catch {}
  if (!Array.isArray(s?.lineas)) throw new FallaChat("formato");
  // maxItems no lo hace cumplir la API (el SDK lo pasa a la descripción): se corta aquí.
  return { puntos: s.lineas.map((l) => String(l).trim()).filter(Boolean).slice(0, 6), modulo: s.modulo };
}

export async function responderChat(
  ctx: Ctx,
  texto: string,
  correr: Correr,
): Promise<{ lineas: string[]; link: { href: string; label: string } | null; propuestas: { id: string; texto: string; detalle?: string[] }[] }> {
  const inicio = Date.now();
  // Antes de guardar la fila nueva, para no mandarla dos veces al modelo.
  const [hoy, notas] = await Promise.all([cargarHoy(ctx), cargarNotas(ctx)]);
  const messages = armarMensajes({ hoy, notas, texto, ahora: new Date(), timezone: ctx.tenant.restaurant.settings.timezone, diaLaboral: ctx.hoy });
  await guardar(ctx, { de: "andres", texto });

  const propuestas: { id: string; texto: string; detalle?: string[] }[] = [];
  let falla: string | null = null; // lo que contestó la última propuesta que no se pudo armar
  const tools = [
    betaTool({
      name: "pregunta_rapida",
      description: `Respuesta ya hecha con reglas, lo más barato. Ids: ${RAPIDAS.map((id) => `${id} (${ETIQUETAS[id]})`).join(", ")}.`,
      inputSchema: schema({ id: { type: "string", enum: RAPIDAS } }) as { type: "object" },
      strict: true,
      run: async (i) => JSON.stringify(await responder(ctx.tenant, i.id as Rapida)),
    }),
    // Sin strict: su schema no es estricto; consultar valida la forma por su cuenta.
    betaTool({
      name: "consultar",
      description: "Lee una tabla del restaurante (solo lectura, máximo 50 filas).",
      inputSchema: SCHEMA_CONSULTAR,
      run: async (i) => JSON.stringify(await consultar(ctx, i as Parameters<typeof consultar>[1])),
    }),
    betaTool({
      name: "tareas",
      description: "Tareas de un día por área: globales hechas (con quién y hora) y pendientes, y tareas extra con a quién se dieron, si vio el aviso y si la hizo. Úsala para saber qué hizo o le falta a cada empleado.",
      inputSchema: SCHEMA_TAREAS as { type: "object" },
      // Sin strict: la API acepta máximo 16 parámetros con unión entre los schemas estrictos; leerTareas valida por su cuenta.
      run: async (i) => JSON.stringify(await leerTareas(ctx, i as { dia: unknown; area: unknown })),
    }),
    ...Object.values(ACCIONES).map((a) =>
      betaTool({
        name: `proponer_${a.tipo}`,
        description: a.descripcion,
        inputSchema: a.schema as { type: "object" },
        strict: true,
        // Solo guarda la propuesta; se ejecuta en /api/asistente/confirmar con el Sí.
        run: async (i) => {
          const r = await a.proponer(ctx, i);
          if (!r.ok) {
            falla = r.mensaje ?? null;
            return JSON.stringify({ mensaje: r.mensaje, opciones: r.opciones });
          }
          const { texto, detalle } = r.propuesta;
          const id = await guardar(ctx, { de: "accion", texto, accion: r.propuesta, estado: "pendiente" });
          propuestas.push({ id, texto, ...(detalle && { detalle }) });
          return `Propuesta lista; falta que ${dueno(ctx) ?? "el dueño"} confirme.`;
        },
      }),
    ),
  ];

  const params = { system: sistema(ctx.tenant.restaurant.name), messages, tools };
  let r = await correr(params);
  let salida = leerSalida(r.texto);
  const dijoPropuesta = () => salida.puntos.some((l) => /propuesta/i.test(l));
  // Haiku a veces dice que dejó la propuesta sin llamar la herramienta (visto con "Paga la nómina"): se le pide una vez más, si queda tiempo.
  const quedan = LIMITE - (Date.now() - inicio);
  if (!propuestas.length && falla === null && dijoPropuesta() && quedan > 10_000) {
    const otra = await correr({
      ...params,
      messages: [...messages, { role: "assistant", content: r.texto }, { role: "user", content: "(No quedó ninguna tarjeta: llama ahora la herramienta proponer_* que corresponde o di qué falta.)" }],
      limite: quedan,
    });
    salida = leerSalida(otra.texto);
    const u = r.usage;
    r = { ...otra, usage: { input_tokens: u.input_tokens + otra.usage.input_tokens, output_tokens: u.output_tokens + otra.usage.output_tokens, cache_read_input_tokens: u.cache_read_input_tokens + otra.usage.cache_read_input_tokens } };
  }
  let puntos = salida.puntos;
  // Sin tarjeta no hay propuesta: si el modelo dice que dejó una, se cambia por lo que de verdad pasó.
  if (!propuestas.length && dijoPropuesta()) puntos = [falla ?? "No pude dejar la propuesta. Dímelo de otra forma, por favor."];
  // Una fila vacía iría como mensaje assistant vacío y la API rechazaría el resto del día.
  if (!puntos.length) throw new FallaChat("vacio");
  const lineas = conSaludo(puntos, dueno(ctx), hoy);
  const { input_tokens, output_tokens, cache_read_input_tokens } = r.usage;
  await guardar(ctx, { de: "asistente", texto: lineas.join("\n"), tokens: { in: input_tokens, out: output_tokens, cache: cache_read_input_tokens } });
  const m = DEL_DUENO.find((x) => x.key === salida.modulo);
  return { lineas, link: m ? { href: `/${ctx.tenant.restaurant.slug}/${m.key}`, label: m.label } : null, propuestas };
}
