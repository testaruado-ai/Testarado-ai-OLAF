import "server-only";
import { normalizarFactura, normalizarReservas } from "./normalizar";

export const GEMINI_MODEL = "gemini-3.8-flash";

export class IAError extends Error {
  constructor(
    public tipo: "sin-llave" | "fallo",
    msg?: string,
  ) {
    super(
      msg ??
        (tipo === "sin-llave"
          ? "La lectura con IA no está configurada."
          : "No se pudo leer el PDF. Intenta de nuevo."),
    );
    this.name = "IAError";
  }
}

export async function generarJSON<T>(
  parts: unknown[],
  responseSchema: object,
  // Sin temperature: Google pide no tocarla en Gemini 3.x (desde 3.6 Flash la ignora).
  // mediaResolution alta solo para fotos y capturas: letra chica más legible. Los PDF se quedan en la de omisión.
  opts: { system?: string; maxTokens?: number; mediaResolution?: "MEDIA_RESOLUTION_HIGH" } = {},
): Promise<T> {
  const llave = process.env.GEMINI_API_KEY;
  if (!llave) throw new IAError("sin-llave");
  try {
    // undefined no entra al JSON: sin opciones, el cuerpo es el mismo de antes.
    const body = JSON.stringify({
      systemInstruction: opts.system ? { parts: [{ text: opts.system }] } : undefined,
      contents: [{ parts }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema,
        maxOutputTokens: opts.maxTokens,
        mediaResolution: opts.mediaResolution,
        thinkingConfig: { thinkingLevel: "low" },
      },
    });
    // Un reintento si Google no contesta a tiempo o falla de su lado (429 o 5xx): pasa de vez en cuando y a la segunda sale
    // (4 dic: 2 de 13 lecturas se colgaron más de 20 s). El primer intento conserva sus 30 s; con 25 s del segundo
    // caben en los 60 s de maxDuration de las rutas.
    let res: Response | null = null;
    for (const ms of [30_000, 25_000]) {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": llave },
        body,
        signal: AbortSignal.timeout(ms),
      }).catch(() => null);
      if (res && res.status !== 429 && res.status < 500) break;
    }
    if (!res) throw new Error("red");
    if (!res.ok) {
      console.error("gemini", res.status); // solo el codigo: el cuerpo de Google no se registra
      throw new Error("http");
    }
    const data = await res.json();
    const fin = data.candidates?.[0]?.finishReason;
    // Respuesta cortada o bloqueada: solo el enum, nunca el cuerpo.
    if (fin && fin !== "STOP") console.error("gemini", /^[A-Z_]{1,40}$/.test(fin) ? fin : "?");
    const texto = (data.candidates?.[0]?.content?.parts ?? [])
      .map((p: { text?: string }) => p.text ?? "")
      .join("");
    return JSON.parse(texto) as T;
  } catch {
    // Sin detalle: el mensaje de Google podría traer datos que no queremos registrar.
    throw new IAError("fallo");
  }
}

export type FilaBarra = {
  seccion: string;
  producto: string;
  producto_catalogo: string;
  cantidad: number;
  unidad: string;
};

export function promptBarra(catalogo: string[]): string {
  return [
    "Es el inventario semanal de la barra de un restaurante: una hoja de cálculo en PDF o en foto.",
    "Columnas: INVENTARIO, MÁXIMO, MÍNIMO y PEDIDO (la última, a la derecha). INVENTARIO es lo que hay: BT = botellas cerradas y PT = lo que queda de la botella abierta (0.1 a 0.9); en refrescos y abarrote va en Pz (piezas).",
    'Devuelve SOLO los productos con cantidad en la columna PEDIDO. INVENTARIO, MÁXIMO y MÍNIMO no son pedido. En los vinos, las "P" de MÁXIMO y MÍNIMO no son pedido; un guion tampoco.',
    "Ignora las páginas sin cantidades: son una plantilla vacía.",
    'producto: cópialo EXACTAMENTE como está escrito. No corrijas ni inventes. "355ml" o "237ml" son parte del nombre, no la cantidad.',
    'unidad: solo la que está escrita junto a la cantidad en PEDIDO ("1 caja", "10k", "100gr"; k = kg, gr = g). Si solo hay número, déjala vacía. BT, PT y Pz son encabezados de INVENTARIO: no los copies como unidad.',
    "producto_catalogo: el nombre EXACTO de la lista de abajo si es claramente el mismo producto; si dudas o no está, déjalo vacío.",
    "Lista del catálogo:",
    ...catalogo,
  ].join("\n");
}

/** Cualquier otra lista de pedido: un .md, una foto, o un PDF de cocina o limpieza con otro formato. */
export function promptLista(catalogo: string[]): string {
  return [
    "Es la lista del pedido de la semana de un restaurante: un PDF, una foto o un texto.",
    "Devuelve cada producto que hay que pedir con su cantidad. Ignora títulos, totales, notas y renglones sin cantidad.",
    'producto: cópialo EXACTAMENTE como está escrito. No corrijas ni inventes. "355ml" o "1 L" son parte del nombre, no la cantidad.',
    'unidad: solo la que está escrita junto a la cantidad ("1 caja", "10k", "100gr"; k = kg, gr = g). Si solo hay número, déjala vacía.',
    "seccion: la sección o categoría si la lista la trae; si no, déjala vacía.",
    "producto_catalogo: el nombre EXACTO de la lista de abajo si es claramente el mismo producto; si dudas o no está, déjalo vacío.",
    "Lista del catálogo:",
    ...catalogo,
  ].join("\n");
}

const str = { type: "STRING" };
export const ESQUEMA_BARRA = {
  type: "OBJECT",
  properties: {
    productos: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          seccion: str,
          producto: str,
          producto_catalogo: str,
          cantidad: { type: "NUMBER" },
          unidad: str,
        },
        required: ["seccion", "producto", "producto_catalogo", "cantidad", "unidad"],
      },
    },
  },
  required: ["productos"],
};

export function limpiarCatalogo(filas: FilaBarra[], catalogo: string[]): FilaBarra[] {
  const validos = new Set(catalogo);
  return filas.map((f) => ({
    ...f,
    producto_catalogo: validos.has(f.producto_catalogo) ? f.producto_catalogo : "",
  }));
}

/** El inventario de barra (PDF o foto) con su columna PEDIDO; lo demás, como lista sencilla. */
export async function leerPedido(
  base64: string,
  catalogo: string[],
  mime = "application/pdf",
  area = "barra",
): Promise<FilaBarra[]> {
  const prompt = area === "barra" && mime !== "text/plain" ? promptBarra(catalogo) : promptLista(catalogo);
  const resp = await generarJSON<{ productos?: FilaBarra[] } | null>(
    [
      { inline_data: { mime_type: mime, data: base64 } },
      { text: prompt },
    ],
    ESQUEMA_BARRA,
    mime.startsWith("image/") ? { mediaResolution: "MEDIA_RESOLUTION_HIGH" } : {},
  );
  if (!resp || !Array.isArray(resp.productos)) throw new IAError("fallo");
  return limpiarCatalogo(resp.productos, catalogo);
}

const nstr = { type: "STRING", nullable: true };
const nnum = { type: "NUMBER", nullable: true };

export const PROMPT_FACTURA = [
  "Es la factura o remisión de un proveedor de vinos de un restaurante, en imagen o PDF.",
  "Devuelve SOLO los vinos. Ignora cargos, IVA, flete, descuentos, totales y cualquier renglón que no sea un vino.",
  "No inventes datos: si algo no se ve en el documento, déjalo en null.",
  "nombre: SOLO el nombre del vino, sin la bodega, sin añada (año) y sin tamaño de botella; cópialo como está escrito. bodega: la casa que lo produce; no es el proveedor que factura ni la clave o código del producto (como CORDE9 o RIVE14): si no viene, null. uva: la(s) variedad(es) si aparecen.",
  "tipo: tinto, blanco, rosado o naranja; si el documento no lo dice ni la uva lo deja claro, null.",
  "cantidad: botellas. Si viene en cajas, multiplica por las botellas por caja solo si la factura lo dice; si no, deja la cantidad como viene.",
  "costo: precio por botella, sin IVA si la factura lo separa. Si solo viene el importe del renglón, divídelo entre las botellas.",
].join("\n");

export const ESQUEMA_FACTURA = {
  type: "OBJECT",
  properties: {
    lineas: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          nombre: { type: "STRING" },
          bodega: nstr,
          tipo: { ...nstr, enum: ["tinto", "blanco", "rosado", "naranja"] },
          uva: nstr,
          cantidad: nnum,
          costo: nnum,
        },
        required: ["nombre"],
      },
    },
  },
  required: ["lineas"],
};

export const PROMPT_RESERVACIONES = [
  "Es una captura de pantalla de las reservaciones de un día en OpenTable.",
  "Devuelve una fila por reservación, una sola vez cada una. No inventes datos: si algo no se ve, déjalo en null.",
  "Ignora las canceladas, los no-show y la lista de espera, y también encabezados, totales y resúmenes.",
  "hora: en formato 24 h HH:MM (7:30 PM es 19:30). nombre: el del huésped, como aparece. personas: solo el número de comensales de esa reservación.",
].join("\n");

export const ESQUEMA_RESERVACIONES = {
  type: "OBJECT",
  properties: {
    reservas: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { hora: nstr, nombre: { type: "STRING" }, personas: nnum },
        required: ["nombre"],
      },
    },
  },
  required: ["reservas"],
};

async function leer(mime: string, base64: string, prompt: string, esquema: object, campo: string): Promise<unknown[]> {
  const resp = await generarJSON<Record<string, unknown> | null>(
    [{ inline_data: { mime_type: mime, data: base64 } }, { text: prompt }],
    esquema,
    mime.startsWith("image/") ? { mediaResolution: "MEDIA_RESOLUTION_HIGH" } : {},
  );
  const filas = resp?.[campo];
  if (!Array.isArray(filas)) throw new IAError("fallo");
  return filas;
}

export const leerFacturaVinos = async (mime: string, base64: string) =>
  normalizarFactura(await leer(mime, base64, PROMPT_FACTURA, ESQUEMA_FACTURA, "lineas"));

export const leerReservaciones = async (mime: string, base64: string) =>
  normalizarReservas(await leer(mime, base64, PROMPT_RESERVACIONES, ESQUEMA_RESERVACIONES, "reservas"));
