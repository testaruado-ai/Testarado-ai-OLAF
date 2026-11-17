import "server-only";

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

export async function generarJSON<T>(parts: unknown[], responseSchema: object): Promise<T> {
  const llave = process.env.GEMINI_API_KEY;
  if (!llave) throw new IAError("sin-llave");
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": llave },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema,
            temperature: 0,
            thinkingConfig: { thinkingLevel: "low" },
          },
        }),
        signal: AbortSignal.timeout(30_000),
      },
    );
    if (!res.ok) {
      console.error("gemini", res.status); // solo el codigo: el cuerpo de Google no se registra
      throw new Error("http");
    }
    const data = await res.json();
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
    "Es el inventario semanal de la barra de un restaurante: una hoja de cálculo en PDF.",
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

export async function leerInventarioBarra(
  pdfBase64: string,
  catalogo: string[],
): Promise<FilaBarra[]> {
  const resp = await generarJSON<{ productos?: FilaBarra[] } | null>(
    [
      { inline_data: { mime_type: "application/pdf", data: pdfBase64 } },
      { text: promptBarra(catalogo) },
    ],
    ESQUEMA_BARRA,
  );
  if (!resp || !Array.isArray(resp.productos)) throw new IAError("fallo");
  return limpiarCatalogo(resp.productos, catalogo);
}
