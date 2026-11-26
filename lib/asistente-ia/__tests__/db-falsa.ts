type Respuesta = { data: unknown; error?: unknown; count?: number };
export type Llamada = { metodo: string; args: unknown[] };

const METODOS = ["select", "eq", "gte", "lt", "lte", "ilike", "in", "order", "limit", "insert", "update", "delete", "upsert", "single", "maybeSingle", "like"];

/** Supabase falso: encadenable, registra cada llamada y responde por tabla (o por nombre de rpc). */
export function dbFalsa(respuestas: Record<string, Respuesta>) {
  const llamadas: Llamada[] = [];
  const armar = (clave: string) => {
    const b: Record<string, unknown> = {
      then: (ok: (r: Respuesta) => unknown, no?: (e: unknown) => unknown) =>
        Promise.resolve(respuestas[clave] ?? { data: null }).then(ok, no),
    };
    for (const m of METODOS) b[m] = (...args: unknown[]) => (llamadas.push({ metodo: m, args }), b);
    return b;
  };
  return {
    llamadas,
    from: (t: string) => (llamadas.push({ metodo: "from", args: [t] }), armar(t)),
    rpc: (n: string, ...args: unknown[]) => (llamadas.push({ metodo: "rpc", args: [n, ...args] }), armar(n)),
  };
}
