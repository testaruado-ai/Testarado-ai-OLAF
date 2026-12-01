import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ rpc: vi.fn(), download: vi.fn(), compararFirma: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/tenant", () => ({ requireModule: async () => ({ restaurant: { id: "r1" }, membership: { role: "personal" }, userId: "u1" }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ rpc: m.rpc, storage: { from: (bucket: string) => ({ download: (path: string) => m.download(bucket, path) }) } }),
}));
vi.mock("@/lib/ia/firma", () => ({ compararFirma: m.compararFirma }));

import { FALLA } from "@/lib/ia/firma-reglas";
import { POST } from "../route";

const REC = "11111111-1111-1111-1111-111111111111";
const INE = "r1/s1/ine.jpg";
let ine: string | null;
let firmar: { data: { signed_at: string; signed_name: string }[] | null; error: { message: string } | null };
let previa: { data: string | null; error: { message: string } | null } | null;

beforeEach(() => {
  vi.clearAllMocks();
  ine = INE;
  previa = null;
  firmar = { data: [{ signed_at: "2026-12-01T20:00:00Z", signed_name: "Edraz Prueba" }], error: null };
  m.rpc.mockImplementation(async (nombre: string) =>
    nombre === "ine_para_firmar" ? (previa ?? { data: ine, error: null }) : nombre === "firmar_recibo" ? firmar : { data: null, error: null },
  );
  m.download.mockResolvedValue({ data: new Blob(["x"]), error: null });
});

const pedir = async (cambios: Record<string, unknown> = {}) => {
  const res = await POST(
    new Request("http://x/api/firmas/firmar", {
      method: "POST",
      body: JSON.stringify({ slug: "olaf", recibo: REC, nombre: "Edraz Prueba", firma: "r1/u1/a.png", intento: 1, ...cambios }),
    }),
  );
  return { status: res.status, j: await res.json() };
};
const llamadas = (nombre: string) => m.rpc.mock.calls.filter((c) => c[0] === nombre).map((c) => c[1]);
const revision = () => llamadas("registrar_revision_firma")[0];

describe("POST /api/firmas/firmar", () => {
  it("coincide: firma, registra y se lo dice", async () => {
    m.compararFirma.mockResolvedValue({ resultado: "se_parece", nota: "Coincide" });
    const { status, j } = await pedir();
    expect(status).toBe(200);
    expect(j).toEqual({ ok: true, mensaje: "Firma coincidida correctamente", signed_at: "2026-12-01T20:00:00Z", signed_name: "Edraz Prueba" });
    expect(m.download.mock.calls).toEqual([["firmas", "r1/u1/a.png"], ["ine", INE]]);
    expect(llamadas("firmar_recibo")).toEqual([{ p_id: REC, p_nombre: "Edraz Prueba", p_firma: "r1/u1/a.png" }]);
    expect(revision()).toEqual({ p_recibo: REC, p_resultado: "se_parece", p_nota: "Coincide", p_modelo: "claude-sonnet-5-5" });
  });

  it("no coincide en el intento 1: no firma ni registra, pide otro", async () => {
    m.compararFirma.mockResolvedValue({ resultado: "no_se_parece", nota: "No coincide" });
    const { status, j } = await pedir({ intento: 1 });
    expect(status).toBe(200);
    expect(j).toEqual({ ok: false, mensaje: "Tu firma no coincide, inténtalo de nuevo" });
    expect(llamadas("firmar_recibo")).toEqual([]);
    expect(llamadas("registrar_revision_firma")).toEqual([]);
  });

  it("no coincide en el intento 3: firma igual y queda para Andrés", async () => {
    m.compararFirma.mockResolvedValue({ resultado: "no_se_parece", nota: "No coincide" });
    const { j } = await pedir({ intento: 3 });
    expect(j).toMatchObject({ ok: true, mensaje: "Firma guardada" });
    expect(revision()).toEqual({ p_recibo: REC, p_resultado: "no_se_parece", p_nota: "No coincide (3 intentos)", p_modelo: "claude-sonnet-5-5" });
  });

  it("sin INE: no gasta en IA, firma y registra que falta", async () => {
    ine = null;
    const { j } = await pedir();
    expect(j).toMatchObject({ ok: true, mensaje: "Firma guardada" });
    expect(m.compararFirma).not.toHaveBeenCalled();
    expect(revision()).toEqual({ p_recibo: REC, p_resultado: "no_se_ve", p_nota: "Falta su INE", p_modelo: undefined });
  });

  it("falla la IA (o no hay llave): firma igual desde el intento 1, sin modelo", async () => {
    m.compararFirma.mockResolvedValue(FALLA);
    const { j } = await pedir();
    expect(j).toMatchObject({ ok: true, mensaje: "Firma guardada" });
    expect(revision()).toEqual({ p_recibo: REC, p_resultado: "no_se_ve", p_nota: "No se pudo revisar", p_modelo: undefined });
  });

  it("no se pudo bajar la firma o la INE: como falla de la IA", async () => {
    m.download.mockResolvedValueOnce({ data: null, error: { message: "x" } });
    const { j } = await pedir();
    expect(j).toMatchObject({ ok: true, mensaje: "Firma guardada" });
    expect(m.compararFirma).not.toHaveBeenCalled();
    expect(revision()).toMatchObject({ p_resultado: "no_se_ve", p_nota: "No se pudo revisar" });
  });

  it("la IA no ve firma en la INE: firma y queda para Andrés con el modelo", async () => {
    m.compararFirma.mockResolvedValue({ resultado: "no_se_ve", nota: "No se ve la firma en su INE" });
    const { j } = await pedir();
    expect(j).toMatchObject({ ok: true, mensaje: "Firma guardada" });
    expect(revision()).toMatchObject({ p_resultado: "no_se_ve", p_nota: "No se ve la firma en su INE", p_modelo: "claude-sonnet-5-5" });
  });

  it("recibo ya firmado (o ajeno, o sin propina): el aviso de la base, sin gastar en IA", async () => {
    previa = { data: null, error: { message: "Ese recibo ya está firmado" } };
    const { status, j } = await pedir();
    expect(status).toBe(400);
    expect(j).toEqual({ error: "Ese recibo ya está firmado" });
    expect(m.compararFirma).not.toHaveBeenCalled();
  });

  it("firmar_recibo rechaza (nombre mal): su mensaje y no registra", async () => {
    m.compararFirma.mockResolvedValue({ resultado: "se_parece", nota: "Coincide" });
    firmar = { data: null, error: { message: "Escribe tu nombre completo, como aparece en tu identificación" } };
    const { status, j } = await pedir();
    expect(status).toBe(400);
    expect(j).toEqual({ error: "Escribe tu nombre completo, como aparece en tu identificación" });
    expect(llamadas("registrar_revision_firma")).toEqual([]);
  });

  it("si no se guarda la revisión, la firma ya quedó", async () => {
    m.compararFirma.mockResolvedValue({ resultado: "se_parece", nota: "Coincide" });
    m.rpc.mockImplementation(async (nombre: string) =>
      nombre === "ine_para_firmar" ? { data: INE, error: null } : nombre === "firmar_recibo" ? firmar : { data: null, error: { code: "P0001" } },
    );
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await pedir()).j).toMatchObject({ ok: true, mensaje: "Firma coincidida correctamente" });
    spy.mockRestore();
  });

  it.each([
    ["firma en carpeta ajena", { firma: "r1/otro/a.png" }],
    ["intento 0", { intento: 0 }],
    ["recibo inválido", { recibo: "x" }],
  ])("pedido malo (%s): 400 sin tocar la base ni la IA", async (_, cambios) => {
    expect((await pedir(cambios)).status).toBe(400);
    expect(m.rpc).not.toHaveBeenCalled();
    expect(m.compararFirma).not.toHaveBeenCalled();
  });
});
