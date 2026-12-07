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
let mis: { data: { id: string; nomina: number | string; propina: number | string | null }[] | null; error: { message: string } | null };

beforeEach(() => {
  vi.clearAllMocks();
  ine = INE;
  previa = null;
  mis = { data: [{ id: REC, nomina: 2500, propina: "100.5" }], error: null };
  firmar = { data: [{ signed_at: "2026-12-01T20:00:00Z", signed_name: "Edraz Prueba" }], error: null };
  m.rpc.mockImplementation(async (nombre: string) =>
    nombre === "mis_recibos" ? mis : nombre === "ine_para_firmar" ? (previa ?? { data: ine, error: null }) : nombre === "firmar_recibo" ? firmar : { data: null, error: null },
  );
  m.download.mockResolvedValue({ data: new Blob(["x"]), error: null });
});

const pedir = async (cambios: Record<string, unknown> = {}) => {
  const res = await POST(
    new Request("http://x/api/firmas/firmar", {
      method: "POST",
      body: JSON.stringify({ slug: "olaf", recibo: REC, firma: "r1/u1/a.png", intento: 1, monto: 2500, ...cambios }),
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
    expect(llamadas("firmar_recibo")).toEqual([{ p_id: REC, p_nombre: "", p_firma: "r1/u1/a.png", p_tipo: "nomina", p_monto: 2500 }]);
    expect(revision()).toEqual({ p_recibo: REC, p_resultado: "se_parece", p_nota: "Coincide", p_modelo: "claude-sonnet-5-5", p_tipo: "nomina" });
  });

  it("con tipo propina las tres llamadas lo llevan; sin tipo es nómina; otro valor es 400", async () => {
    m.compararFirma.mockResolvedValue({ resultado: "se_parece", nota: "Coincide" });
    await pedir({ tipo: "propina", monto: 100.5 });
    expect([llamadas("ine_para_firmar")[0], llamadas("firmar_recibo")[0], revision()].map((a) => a.p_tipo)).toEqual(["propina", "propina", "propina"]);
    vi.clearAllMocks();
    await pedir();
    expect([llamadas("ine_para_firmar")[0], llamadas("firmar_recibo")[0], revision()].map((a) => a.p_tipo)).toEqual(["nomina", "nomina", "nomina"]);
    vi.clearAllMocks();
    expect((await pedir({ tipo: "otro" })).status).toBe(400);
    expect(m.rpc).not.toHaveBeenCalled();
  });

  it("el monto que ve es el de la base: si cambió, 409 sin IA ni firma ni revisión", async () => {
    const { status, j } = await pedir({ monto: 2400 });
    expect(status).toBe(409);
    expect(j).toEqual({ error: "Tu recibo cambió, ábrelo de nuevo" });
    for (const n of ["ine_para_firmar", "firmar_recibo", "registrar_revision_firma"]) expect(llamadas(n)).toEqual([]);
    expect(m.compararFirma).not.toHaveBeenCalled();
  });

  it("recibo que ya no está en sus recibos: 409", async () => {
    mis = { data: [], error: null };
    expect((await pedir()).status).toBe(409);
    expect(llamadas("firmar_recibo")).toEqual([]);
  });

  it("la propina se compara con propina, no con nómina", async () => {
    m.compararFirma.mockResolvedValue({ resultado: "se_parece", nota: "Coincide" });
    expect((await pedir({ tipo: "propina", monto: 2500 })).status).toBe(409);
    expect(llamadas("firmar_recibo")).toEqual([]);
    expect((await pedir({ tipo: "propina", monto: 100.5 })).status).toBe(200);
    expect(llamadas("firmar_recibo")).toHaveLength(1);
  });

  it("si firmar_recibo dice que el recibo cambió (bajo su candado): 409 con ese mensaje y sin revisión", async () => {
    m.compararFirma.mockResolvedValue({ resultado: "se_parece", nota: "Coincide" });
    firmar = { data: null, error: { message: "Tu recibo cambió, ábrelo de nuevo" } };
    const { status, j } = await pedir();
    expect(status).toBe(409);
    expect(j).toEqual({ error: "Tu recibo cambió, ábrelo de nuevo" });
    expect(llamadas("registrar_revision_firma")).toEqual([]);
  });

  it("si mis_recibos falla: 500 y no hace ninguna otra llamada", async () => {
    mis = { data: null, error: { message: "boom" } };
    const { status, j } = await pedir();
    expect(status).toBe(500);
    expect(j).toEqual({ error: "No se pudo firmar. Intenta de nuevo." });
    expect(m.rpc.mock.calls.map((c) => c[0])).toEqual(["mis_recibos"]);
    expect(m.compararFirma).not.toHaveBeenCalled();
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
    expect(revision()).toEqual({ p_recibo: REC, p_resultado: "no_se_parece", p_nota: "No coincide (3 intentos)", p_modelo: "claude-sonnet-5-5", p_tipo: "nomina" });
  });

  it("sin INE: no gasta en IA, firma y registra que falta", async () => {
    ine = null;
    const { j } = await pedir();
    expect(j).toMatchObject({ ok: true, mensaje: "Firma guardada" });
    expect(m.compararFirma).not.toHaveBeenCalled();
    expect(revision()).toEqual({ p_recibo: REC, p_resultado: "no_se_ve", p_nota: "Falta su INE", p_modelo: undefined, p_tipo: "nomina" });
  });

  it("falla la IA (o no hay llave): firma igual desde el intento 1, sin modelo", async () => {
    m.compararFirma.mockResolvedValue(FALLA);
    const { j } = await pedir();
    expect(j).toMatchObject({ ok: true, mensaje: "Firma guardada" });
    expect(revision()).toEqual({ p_recibo: REC, p_resultado: "no_se_ve", p_nota: "No se pudo revisar", p_modelo: undefined, p_tipo: "nomina" });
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
      nombre === "mis_recibos" ? mis : nombre === "ine_para_firmar" ? { data: INE, error: null } : nombre === "firmar_recibo" ? firmar : { data: null, error: { code: "P0001" } },
    );
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await pedir()).j).toMatchObject({ ok: true, mensaje: "Firma coincidida correctamente" });
    spy.mockRestore();
  });

  it.each([
    ["firma en carpeta ajena", { firma: "r1/otro/a.png" }],
    ["intento 0", { intento: 0 }],
    ["recibo inválido", { recibo: "x" }],
    ["sin monto", { monto: undefined }],
    ["monto no numérico", { monto: "mucho" }],
  ])("pedido malo (%s): 400 sin tocar la base ni la IA", async (_, cambios) => {
    expect((await pedir(cambios)).status).toBe(400);
    expect(m.rpc).not.toHaveBeenCalled();
    expect(m.compararFirma).not.toHaveBeenCalled();
  });
});
