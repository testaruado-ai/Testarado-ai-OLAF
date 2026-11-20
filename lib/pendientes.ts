export type Pendiente = { slug: string; codigo: string; at: number; confirmada: boolean };

export const PENDIENTES_KEY = "asistencia_pendientes";
export const PENDIENTES_EVENTO = "asistencia-pendientes";
export const ENVIAR_EVENTO = "asistencia-enviar";

/** Todas las pendientes guardadas (de todos los restaurantes); [] si no hay almacenamiento o el JSON está roto. */
function todas(): Pendiente[] {
  try {
    const v = JSON.parse(localStorage.getItem(PENDIENTES_KEY) ?? "[]");
    if (!Array.isArray(v)) return [];
    return v
      .filter((p) => p && typeof p.slug === "string" && typeof p.codigo === "string" && typeof p.at === "number" && Number.isFinite(p.at))
      .map((p) => ({ slug: p.slug, codigo: p.codigo, at: p.at, confirmada: p.confirmada === true }));
  } catch {
    return [];
  }
}

function escribir(l: Pendiente[]): boolean {
  try {
    localStorage.setItem(PENDIENTES_KEY, JSON.stringify(l));
  } catch {
    return false;
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(PENDIENTES_EVENTO));
  return true;
}

const igual = (a: Pendiente, b: Pendiente) => a.slug === b.slug && a.codigo === b.codigo && a.at === b.at;

export const leerPendientes = (slug: string): Pendiente[] =>
  todas().filter((p) => p.slug === slug).sort((a, b) => a.at - b.at);

export function guardarPendiente(p: Pendiente): boolean {
  const l = todas();
  return l.some((x) => igual(x, p)) ? true : escribir([...l, p]);
}

export function quitarPendiente(p: Pendiente): void {
  escribir(todas().filter((x) => !igual(x, p)));
}

export const vencida = (p: Pendiente, ahora: number): boolean => ahora - p.at > 1_800_000;

/** Corta la espera a los ms dados. AbortController + setTimeout: iPhones viejos no tienen AbortSignal.timeout. */
export function senalLimite(ms = 10_000): AbortSignal {
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}

/** P0001 = error lanzado por nuestras funciones SQL (regla de negocio). Cualquier otro (42501, PGRST*, sin code) se trata como falta de red. */
export const esErrorDeNegocio = (error: { code?: string } | null): boolean => error?.code === "P0001";

/** Acota TODA la llamada: supabase-js espera getSession() antes de su fetch, y abortSignal solo corta el fetch. */
export function conLimite<T>(promesa: PromiseLike<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const cortar = () => reject(Object.assign(new Error("AbortError"), { name: "AbortError" }));
    if (signal.aborted) return cortar();
    signal.addEventListener("abort", cortar, { once: true });
    promesa.then(resolve, reject);
  });
}
