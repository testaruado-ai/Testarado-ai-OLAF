import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  IAError,
  generarJSON,
  leerInventarioBarra,
  limpiarCatalogo,
  promptBarra,
  type FilaBarra,
} from "../gemini";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const fila = (producto_catalogo: string): FilaBarra => ({
  seccion: "A",
  producto: "x",
  producto_catalogo,
  cantidad: 1,
  unidad: "pza",
});

describe("promptBarra", () => {
  it("termina con el catálogo, un nombre por renglón", () => {
    const p = promptBarra(["Lichi", "Jengibre"]);
    expect(p.endsWith("Lista del catálogo:\nLichi\nJengibre")).toBe(true);
    expect(p).toContain("columna PEDIDO");
  });
  it("trae el glosario de la hoja de Cristian", () => {
    const p = promptBarra([]);
    for (const t of ["BT = botellas cerradas", "PT = lo que queda de la botella abierta", "Pz (piezas)", 'las "P" de MÁXIMO y MÍNIMO no son pedido', "BT, PT y Pz son encabezados de INVENTARIO: no los copies como unidad.", "k = kg, gr = g", '"355ml"'])
      expect(p).toContain(t);
  });
});

describe("limpiarCatalogo", () => {
  it("deja solo coincidencias exactas", () => {
    expect(limpiarCatalogo([fila("Lichi")], ["Lichi"])[0].producto_catalogo).toBe("Lichi");
    for (const mal of ["lichi", "Lichi ", "Mango"]) {
      expect(limpiarCatalogo([fila(mal)], ["Lichi"])[0].producto_catalogo).toBe("");
    }
  });
});

describe("generarJSON", () => {
  it("sin llave lanza sin-llave y no llama a fetch", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    await expect(generarJSON([], {})).rejects.toMatchObject({ tipo: "sin-llave" });
    expect(f).not.toHaveBeenCalled();
  });

  it("respuesta 500 lanza fallo", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const e: unknown = await generarJSON([], {}).catch((x) => x);
    expect(e).toBeInstanceOf(IAError);
    expect((e as IAError).tipo).toBe("fallo");
    expect(log).toHaveBeenCalledExactlyOnceWith("gemini", 500);
    log.mockRestore();
  });

  it("regresa el JSON y manda la configuración correcta", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const f = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{"productos":[]}' }] } }],
      }),
    });
    vi.stubGlobal("fetch", f);
    await expect(generarJSON([{ text: "hola" }], { type: "object" })).resolves.toEqual({
      productos: [],
    });
    const [url, init] = f.mock.calls[0];
    expect(url).toContain("gemini-3.8-flash");
    const body = JSON.parse(init.body);
    expect(body.generationConfig.thinkingConfig.thinkingLevel).toBe("low");
    expect(body.generationConfig).not.toHaveProperty("temperature");
    expect(body.generationConfig).not.toHaveProperty("mediaResolution");
    expect(body.systemInstruction).toBeUndefined();
    expect(body.generationConfig.maxOutputTokens).toBeUndefined();
  });

  it("opciones: instrucción de sistema, tope de tokens y resolución", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const f = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"texto":"hola"}' }] } }] }) });
    vi.stubGlobal("fetch", f);
    await generarJSON([{ text: "DATOS: {}" }], {}, { system: "sé breve", maxTokens: 200, mediaResolution: "MEDIA_RESOLUTION_HIGH" });
    const body = JSON.parse(f.mock.calls[0][1].body);
    expect(body.systemInstruction).toEqual({ parts: [{ text: "sé breve" }] });
    expect(body.generationConfig).toMatchObject({ maxOutputTokens: 200, mediaResolution: "MEDIA_RESOLUTION_HIGH", thinkingConfig: { thinkingLevel: "low" } });
  });

  it.each([
    ["MAX_TOKENS", "MAX_TOKENS"],
    ["SAFETY", "SAFETY"],
    ["texto raro del cuerpo", "?"],
  ])("finishReason %s se registra solo como enum", async (fin, esperado) => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ candidates: [{ finishReason: fin, content: { parts: [{ text: '{"texto":"x"}' }] } }] }) }));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await generarJSON([], {}).catch(() => null);
    expect(log).toHaveBeenCalledExactlyOnceWith("gemini", esperado);
    log.mockRestore();
  });

  it("finishReason STOP no registra nada", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "{}" }] } }] }) }));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await generarJSON([], {});
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("leerInventarioBarra", () => {
  const stubRespuesta = (texto: string) => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const f = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: texto }] } }] }),
    });
    vi.stubGlobal("fetch", f);
    return f;
  };

  it.each(["null", "{}", '{"productos":null}'])("JSON %s lanza fallo", async (texto) => {
    stubRespuesta(texto);
    const e: unknown = await leerInventarioBarra("AAA", ["Lichi"]).catch((x) => x);
    expect(e).toBeInstanceOf(IAError);
    expect((e as IAError).tipo).toBe("fallo");
  });

  it("regresa filas con producto_catalogo vacío si no es exacto", async () => {
    const f = stubRespuesta(
      JSON.stringify({
        productos: [
          { seccion: "A", producto: "lichi", producto_catalogo: "Lichi", cantidad: 2, unidad: "pza" },
          { seccion: "A", producto: "mango", producto_catalogo: "mango ", cantidad: 1, unidad: "pza" },
        ],
      }),
    );
    const filas = await leerInventarioBarra("AAA", ["Lichi"]);
    expect(filas.map((x) => x.producto_catalogo)).toEqual(["Lichi", ""]);
    const [, init] = f.mock.calls[0];
    expect(init.headers["x-goog-api-key"]).toBe("test-key");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body).generationConfig.responseMimeType).toBe("application/json");
  });
});
