import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

type Handler = (e: unknown) => void;

function cargarSw(opts: { ahora?: number; fetch?: () => Promise<Response> } = {}) {
  const handlers: Record<string, Handler> = {};
  const self = { addEventListener: (t: string, h: Handler) => (handlers[t] = h) };
  const fetchFalla = () => Promise.reject(new TypeError("offline"));
  const ctx: Record<string, unknown> = {
    self,
    Response,
    Promise,
    fetch: opts.fetch ?? fetchFalla,
    URL,
    setTimeout: (f: () => void, ms: number) => globalThis.setTimeout(f, ms), // lazy: toma los timers falsos del test
  };
  if (opts.ahora !== undefined) ctx.Date = { now: () => opts.ahora };
  vm.runInNewContext(fs.readFileSync(path.join(process.cwd(), "public/sw.js"), "utf8"), ctx);
  return handlers;
}

function pedir(url: string, mode = "navigate", opts: Parameters<typeof cargarSw>[0] = {}) {
  let promesa: Promise<Response> | undefined;
  cargarSw(opts).fetch({
    request: { mode, url },
    respondWith: (p: Promise<Response>) => (promesa = p),
  });
  return promesa;
}

function ejecutarPagina(html: string, store: Map<string, string>, over: { setItem?: () => void; ahora?: number } = {}) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1];
  const els: Record<string, { textContent: string; hidden: boolean }> = {};
  const el = (id: string) => (els[id] ??= { textContent: "", hidden: false });
  const loc = { href: "" };
  let online: (() => void) | undefined;
  vm.runInNewContext(script, {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: over.setItem ?? ((k: string, v: string) => store.set(k, v)) },
    document: { getElementById: el },
    window: { addEventListener: (_: string, h: () => void) => (online = h) },
    location: loc,
    // Date.now de la página distinto del capturado por el service worker.
    Date: over.ahora === undefined ? Date : class extends Date { static now() { return over.ahora!; } },
    JSON,
  });
  online!();
  return { el, loc };
}

afterEach(() => vi.useRealTimers());

describe("service worker sin señal", () => {
  it("responde la página sin señal en una navegación al QR", async () => {
    const r = await pedir("https://x/qr/olaf/0123456789AB");
    expect(r).toBeDefined();
    const res = await r!;
    expect(res.headers.get("Content-Type")).toContain("text/html");
    const html = await res.text();
    expect(html).toContain("Sin señal");
    expect(html).toContain("asistencia_pendientes");
    expect(html).toContain("0123456789ab");
    expect(html).not.toContain("0123456789AB");
    expect(html).toContain("/olaf/asistencia");
    expect(html).toContain('<a href="/olaf/asistencia">Abrir la plataforma</a>');
    expect(html).toContain("Guardamos tu marca de las");
    expect(html).toContain("máximo 30 minutos");
  });

  it("no toca otras rutas, códigos inválidos ni peticiones que no son navegación", () => {
    expect(pedir("https://x/olaf/inicio")).toBeUndefined();
    expect(pedir("https://x/qr/olaf/xyz")).toBeUndefined();
    expect(pedir("https://x/qr/olaf/0123456789AB/extra")).toBeUndefined();
    expect(pedir("https://x/qr/olaf/0123456789AB", "cors")).toBeUndefined();
  });

  it("el script guarda la marca con la forma compartida, sin duplicar y conservando lo previo", async () => {
    const antes = Date.now();
    const html = await (await pedir("https://x/qr/olaf/0123456789AB"))!.text();
    const store = new Map<string, string>();
    const previo = { slug: "olaf", codigo: "aaaaaaaaaaaa", at: 1, confirmada: true };
    store.set("asistencia_pendientes", JSON.stringify([previo]));
    const { el, loc } = ejecutarPagina(html, store);
    ejecutarPagina(html, store);
    const lista = JSON.parse(store.get("asistencia_pendientes")!);
    expect(lista).toHaveLength(2);
    expect(lista[0]).toEqual(previo);
    expect(lista[1]).toEqual({ slug: "olaf", codigo: "0123456789ab", at: expect.any(Number), confirmada: false });
    expect(lista[1].at).toBeGreaterThanOrEqual(antes);
    expect(lista[1].at).toBeLessThan(Date.now() + 1000);
    expect(el("h").textContent).toMatch(/^\d{2}:\d{2}$/);
    expect(el("mal").hidden).toBe(false);
    expect(loc.href).toBe("/olaf/asistencia");
  });

  it("`at` y la hora mostrada son los capturados al iniciar la petición, no los de la página", async () => {
    const t = new Date(2026, 10, 19, 8, 5, 0).getTime();
    const html = await (await pedir("https://x/qr/olaf/0123456789AB", "navigate", { ahora: t }))!.text();
    const store = new Map<string, string>();
    const { el } = ejecutarPagina(html, store, { ahora: t + 600_000 });
    expect(JSON.parse(store.get("asistencia_pendientes")!)[0].at).toBe(t);
    expect(el("h").textContent).toBe("08:05");
  });

  it("si no se puede guardar en el celular lo dice y no promete el envío", async () => {
    const html = await (await pedir("https://x/qr/olaf/0123456789AB"))!.text();
    expect(html).toContain("No pudimos guardar tu marca en este celular. Avísale a tu jefe.");
    const { el } = ejecutarPagina(html, new Map(), { setItem: () => { throw new Error("lleno"); } });
    expect(el("mal").hidden).toBe(false);
    expect(el("ok").hidden).toBe(true);
    expect(el("ok2").hidden).toBe(true);
  });

  it("la red tiene 10 s: si no responde, sirve la página sin señal", async () => {
    vi.useFakeTimers();
    const r = pedir("https://x/qr/olaf/0123456789AB", "navigate", { fetch: () => new Promise<Response>(() => {}) })!;
    let listo = false;
    void r.then(() => (listo = true));
    await vi.advanceTimersByTimeAsync(9_999);
    expect(listo).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    expect(listo).toBe(true);
    expect(await (await r).text()).toContain("Sin señal");
  });

  it("si la red responde a tiempo, pasa la respuesta tal cual", async () => {
    const ok = new Response("hola");
    const res = await pedir("https://x/qr/olaf/0123456789AB", "navigate", { fetch: () => Promise.resolve(ok) })!;
    expect(res).toBe(ok);
  });
});
