import { afterEach, describe, expect, it, vi } from "vitest";

const { create } = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@anthropic-ai/sdk", () => ({ default: class { messages = { create } } }));

import sharp from "sharp";
import { acercamientoFirma, compararFirma, prepararIne } from "../firma";
import { FALLA, leerFirma, porRevisar, PROMPT_FIRMA } from "../firma-reglas";

afterEach(() => {
  vi.unstubAllEnvs();
  create.mockReset();
});

describe("leerFirma", () => {
  it.each([
    ["si", "se_parece", "Coincide"],
    ["Sí.", "se_parece", "Coincide"],
    ["  **si**", "se_parece", "Coincide"],
    ["no", "no_se_parece", "No coincide"],
    ["No coincide", "no_se_parece", "No coincide"],
    ["no_se_ve", "no_se_ve", "No se ve la firma en su INE"],
    ["No se ve", "no_se_ve", "No se ve la firma en su INE"],
  ])("%j: %s", (texto, resultado, nota) => expect(leerFirma(texto)).toEqual({ resultado, nota }));
  it.each([["vacío", ""], ["basura", "tal vez"], ["JSON", '{"resultado":"se_parece"}'], ["sin", "sin firma"], ["nop", "nop"]])(
    "otra cosa (%s): FALLA",
    (_, texto) => expect(leerFirma(texto)).toBe(FALLA),
  );
  it("FALLA es no_se_ve con la nota que lee Andrés", () => expect(FALLA).toEqual({ resultado: "no_se_ve", nota: "No se pudo revisar" }));
});

describe("porRevisar", () => {
  const ahora = Date.parse("2026-12-01T20:00:00Z");
  const hace = (h: number) => new Date(ahora - h * 3_600_000).toISOString();
  it("sin revisión: sí; ya comparada por la IA: no", () => {
    expect(porRevisar(undefined, false, ahora)).toBe(true);
    expect(porRevisar({ nota: "Igual trazo", modelo: "gemini", revisado_at: hace(100) }, true, ahora)).toBe(false);
  });
  it("falló la IA: solo pasadas 12 horas, no en cada recarga", () => {
    expect(porRevisar({ nota: FALLA.nota, modelo: null, revisado_at: hace(1) }, true, ahora)).toBe(false);
    expect(porRevisar({ nota: FALLA.nota, modelo: null, revisado_at: hace(11.9) }, true, ahora)).toBe(false);
    expect(porRevisar({ nota: FALLA.nota, modelo: null, revisado_at: hace(12) }, true, ahora)).toBe(true);
  });
  it("faltaba la INE: en cuanto la suben; sin INE, no", () => {
    expect(porRevisar({ nota: "Falta su INE", modelo: null, revisado_at: hace(0) }, true, ahora)).toBe(true);
    expect(porRevisar({ nota: "Falta su INE", modelo: null, revisado_at: hace(100) }, false, ahora)).toBe(false);
  });
});

describe("prepararIne", () => {
  it("manda la INE completa: derecha según su EXIF, en JPG y con el lado largo de máximo 1600", async () => {
    // Foto de 3000x2000 guardada "acostada" (EXIF 6 = girada 90°): debe salir de 1067x1600.
    const foto = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: "#ffffff" } }).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    const out = await sharp(await prepararIne(foto)).metadata();
    expect(out).toMatchObject({ format: "jpeg", width: 1067, height: 1600 });
    expect(out.orientation ?? 1).toBe(1);
  });
  it("una foto chica (baja resolución) se agranda a 1600 para que la IA la lea mejor", async () => {
    const foto = await sharp({ create: { width: 800, height: 500, channels: 3, background: "#ffffff" } }).png().toBuffer();
    expect(await sharp(await prepararIne(foto)).metadata()).toMatchObject({ format: "jpeg", width: 1600, height: 1000 });
  });
});

describe("acercamientoFirma", () => {
  it("recorta abajo a la izquierda de la credencial (donde va la firma), a 600 de ancho", async () => {
    // Credencial de 1600x1000: blanca, con la zona de la firma (abajo a la izquierda) negra.
    const blanco = { create: { width: 1600, height: 1000, channels: 3 as const, background: "#ffffff" } };
    const firma = await sharp({ create: { width: 720, height: 400, channels: 3, background: "#000000" } }).png().toBuffer();
    const ine = await sharp(blanco).composite([{ input: firma, left: 0, top: 600 }]).jpeg().toBuffer();
    const out = sharp(await acercamientoFirma(ine));
    expect(await out.metadata()).toMatchObject({ format: "jpeg", width: 600 });
    expect((await out.stats()).channels[0].mean).toBeLessThan(40); // casi todo es la zona de la firma
  });
});

const msg = (texto: string, stop_reason = "end_turn") => ({ stop_reason, content: [{ type: "text", text: texto }] });
const png = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#ffffff" } }).png().toBuffer();
const jpg = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: "#ffffff" } }).jpeg().toBuffer();

describe("compararFirma", () => {
  it("manda a Sonnet solo la firma (PNG, 400 de ancho) y la zona de la firma de la INE (JPG, 600), sin thinking y con tope de una palabra", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    create.mockResolvedValue(msg("si"));
    expect(await compararFirma(await png(700, 300), await jpg(1600, 1000))).toEqual({ resultado: "se_parece", nota: "Coincide" });
    const [params, opciones] = create.mock.calls[0];
    expect(params).toMatchObject({ model: "claude-sonnet-5-5", max_tokens: 5, thinking: { type: "between_tools" }, output_config: { effort: "low" } });
    const [firma, zona, prompt] = params.messages[0].content;
    expect(firma.source.media_type).toBe("image/png");
    expect(await sharp(Buffer.from(firma.source.data, "base64")).metadata()).toMatchObject({ format: "png", width: 400 });
    expect(zona.source.media_type).toBe("image/jpeg");
    expect(await sharp(Buffer.from(zona.source.data, "base64")).metadata()).toMatchObject({ format: "jpeg", width: 600 });
    expect(prompt).toEqual({ type: "text", text: PROMPT_FIRMA });
    expect(opciones).toMatchObject({ maxRetries: 1 });
  });
  it("no", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    create.mockResolvedValue(msg("no"));
    expect(await compararFirma(await png(700, 300), await jpg(1600, 1000))).toMatchObject({ resultado: "no_se_parece" });
  });
  it("se niega, responde basura, error de red o foto que no abre: FALLA, sin lanzar", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const [f, i] = [await png(700, 300), await jpg(1600, 1000)];
    create.mockResolvedValueOnce(msg("", "refusal"));
    expect(await compararFirma(f, i)).toBe(FALLA);
    create.mockResolvedValueOnce(msg("quizá"));
    expect(await compararFirma(f, i)).toBe(FALLA);
    create.mockRejectedValueOnce(Object.assign(new Error("red"), { status: 529 }));
    expect(await compararFirma(f, i)).toBe(FALLA);
    expect(spy).toHaveBeenCalledWith("claude", 529);
    expect(await compararFirma(f, Buffer.from("no es foto"))).toBe(FALLA);
    spy.mockRestore();
  });
  it("sin llave: FALLA y no llama", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(await compararFirma(await png(700, 300), await jpg(1600, 1000))).toBe(FALLA);
    expect(create).not.toHaveBeenCalled();
  });
});
