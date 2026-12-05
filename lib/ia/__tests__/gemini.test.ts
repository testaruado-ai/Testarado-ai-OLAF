import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  IAError,
  generarJSON,
  leerFacturaVinos,
  leerPedido,
  leerReservaciones,
  limpiarCatalogo,
  promptBarra,
  promptLista,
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

  const ok = (obj: unknown) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(obj) }] } }] }) });

  it("si Google no contesta a tiempo o falla de su lado, reintenta una vez y sale", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const sinRespuesta = vi.fn().mockRejectedValueOnce(new DOMException("timeout", "TimeoutError")).mockResolvedValueOnce(ok({ a: 1 }));
    vi.stubGlobal("fetch", sinRespuesta);
    await expect(generarJSON([], {})).resolves.toEqual({ a: 1 });
    expect(sinRespuesta).toHaveBeenCalledTimes(2);
    const saturado = vi.fn().mockResolvedValueOnce({ ok: false, status: 503 }).mockResolvedValueOnce(ok({ b: 2 }));
    vi.stubGlobal("fetch", saturado);
    await expect(generarJSON([], {})).resolves.toEqual({ b: 2 });
    expect(saturado).toHaveBeenCalledTimes(2);
    expect(log).not.toHaveBeenCalled(); // al final salió: no hay nada que registrar
    log.mockRestore();
  });

  it("si los dos intentos fallan, lanza fallo tras 2 llamadas y registra una sola línea", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const caido = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    vi.stubGlobal("fetch", caido);
    await expect(generarJSON([], {})).rejects.toMatchObject({ tipo: "fallo" });
    expect(caido).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledExactlyOnceWith("gemini", 503);
    const mudo = vi.fn().mockRejectedValue(new DOMException("timeout", "TimeoutError"));
    vi.stubGlobal("fetch", mudo);
    await expect(generarJSON([], {})).rejects.toMatchObject({ tipo: "fallo" });
    expect(mudo).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it("un error de la petición (400) no se reintenta", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const f = vi.fn().mockResolvedValue({ ok: false, status: 400 });
    vi.stubGlobal("fetch", f);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(generarJSON([], {})).rejects.toMatchObject({ tipo: "fallo" });
    expect(f).toHaveBeenCalledTimes(1);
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

describe("promptLista", () => {
  it("pide producto y cantidad y termina con el catálogo", () => {
    const p = promptLista(["Papa", "Cebolla"]);
    expect(p).toContain("cantidad");
    expect(p).not.toContain("columna PEDIDO");
    expect(p.endsWith("Lista del catálogo:\nPapa\nCebolla")).toBe(true);
  });
});

describe("leerPedido", () => {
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
    const e: unknown = await leerPedido("AAA", ["Lichi"]).catch((x) => x);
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
    const filas = await leerPedido("AAA", ["Lichi"]);
    expect(filas.map((x) => x.producto_catalogo)).toEqual(["Lichi", ""]);
    const [, init] = f.mock.calls[0];
    expect(init.headers["x-goog-api-key"]).toBe("test-key");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body).generationConfig.responseMimeType).toBe("application/json");
  });

  const partes = (f: ReturnType<typeof stubRespuesta>) => JSON.parse(f.mock.calls[0][1].body).contents[0].parts;

  it("barra en PDF: el inventario con la columna PEDIDO", async () => {
    const f = stubRespuesta('{"productos":[]}');
    await leerPedido("AAA", ["Lichi"], "application/pdf", "barra");
    const [archivo, texto] = partes(f);
    expect(archivo.inline_data.mime_type).toBe("application/pdf");
    expect(texto.text).toContain("columna PEDIDO");
  });

  it("un .md o una lista de cocina: la lista sencilla, con su tipo", async () => {
    for (const [mime, area] of [["text/plain", "barra"], ["image/jpeg", "cocina"]] as const) {
      const f = stubRespuesta('{"productos":[]}');
      await leerPedido("AAA", ["Papa"], mime, area);
      const [archivo, texto] = partes(f);
      expect(archivo.inline_data.mime_type).toBe(mime);
      expect(texto.text).not.toContain("columna PEDIDO");
    }
  });
});

describe("leerFacturaVinos y leerReservaciones", () => {
  const stub = (texto: string) => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: texto }] } }] }) }));
  };

  it("la factura suma al costo el IEPS y el IVA que la IA leyó al pie", async () => {
    stub(JSON.stringify({ lineas: [{ nombre: "Exergia", cantidad: 2, costo: 470.22 }], ieps_total: 249.22, iva: 190.35, total: 1380.01, arriba: "abajo" }));
    expect(await leerFacturaVinos("image/jpeg", "AAA")).toEqual({
      lineas: [{ nombre: "Exergia", bodega: null, tipo: null, uva: null, cantidad: 2, costo: 690 }],
      total: 1380.01,
      giro: 180,
    });
  });

  it.each(["null", "{}", '{"lineas":null,"reservas":null}'])("sin la lista (%s) lanzan fallo", async (texto) => {
    stub(texto);
    for (const leer of [leerFacturaVinos, leerReservaciones]) {
      const e: unknown = await leer("image/jpeg", "AAA").catch((x) => x);
      expect(e).toBeInstanceOf(IAError);
      expect((e as IAError).tipo).toBe("fallo");
    }
  });

  it("las reservaciones siguen saliendo de su lista", async () => {
    stub('{"reservas":[{"hora":"19:30","nombre":"Ana","personas":4}]}');
    expect(await leerReservaciones("image/png", "AAA")).toEqual([{ hora: "19:30", nombre: "Ana", personas: 4 }]);
  });
});
