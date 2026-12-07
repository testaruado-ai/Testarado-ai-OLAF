import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ calls: [] as { tabla: string; metodo: string; args: unknown[] }[], resp: {} as Record<string, { data: unknown; error: null }>, compararFirma: vi.fn(), download: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/tenant", () => ({ requireModule: async () => ({ restaurant: { id: "r1" }, membership: { role: "dueno" } }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from: (tabla: string) => {
      const b: Record<string, unknown> = {};
      for (const metodo of ["select", "eq", "not", "in", "upsert"]) b[metodo] = (...args: unknown[]) => (m.calls.push({ tabla, metodo, args }), b);
      b.then = (ok: (v: unknown) => unknown) => ok(m.resp[tabla] ?? { data: [], error: null });
      return b;
    },
    storage: { from: () => ({ download: m.download }) },
  }),
}));
vi.mock("@/lib/ia/firma", () => ({ compararFirma: m.compararFirma }));

import { POST } from "../route";

const pago = { id: "p1", staff_id: "s1", signed_firma: "r1/u/n.png", propina_signed_firma: "r1/u/p.png", staff: { name: "Ana", ine_frente: "r1/s1/ine.jpg" } };
const pedir = async (cambios: Record<string, unknown> = {}) => {
  const res = await POST(new Request("http://x/api/firmas/revisar", { method: "POST", body: JSON.stringify({ slug: "olaf", week: "2026-11-23", ...cambios }) }));
  return { status: res.status, j: await res.json() };
};
const llamo = (tabla: string, metodo: string) => m.calls.filter((c) => c.tabla === tabla && c.metodo === metodo).map((c) => c.args);

beforeEach(() => {
  vi.clearAllMocks();
  m.calls.length = 0;
  m.resp = { week_payments: { data: [pago], error: null }, firma_revisiones: { data: [], error: null } };
  m.compararFirma.mockResolvedValue({ resultado: "se_parece", nota: "Coincide" });
  m.download.mockResolvedValue({ data: new Blob(["x"]), error: null });
});

describe("POST /api/firmas/revisar", () => {
  it("con tipo propina lee la firma de la propina y guarda por (recibo, tipo)", async () => {
    const { status, j } = await pedir({ tipo: "propina" });
    expect(status).toBe(200);
    expect(llamo("week_payments", "not")).toEqual([["propina_signed_firma", "is", null]]);
    expect(llamo("firma_revisiones", "eq")).toContainEqual(["tipo", "propina"]);
    const [filas, opc] = llamo("firma_revisiones", "upsert")[0] as [Record<string, unknown>[], unknown];
    expect(opc).toEqual({ onConflict: "week_payment_id,tipo" });
    expect(filas[0]).toMatchObject({ week_payment_id: "p1", tipo: "propina" });
    expect(m.download).toHaveBeenCalledWith("r1/u/p.png");
    expect(j.filas[0]).toMatchObject({ id: "p1:propina", tipo: "propina", firma: "r1/u/p.png" });
  });

  it("sin tipo es nómina; un tipo raro es 400", async () => {
    const { j } = await pedir();
    expect(llamo("week_payments", "not")).toEqual([["signed_firma", "is", null]]);
    expect(j.filas[0]).toMatchObject({ id: "p1:nomina", tipo: "nomina", firma: "r1/u/n.png" });
    expect((await pedir({ tipo: "otro" })).status).toBe(400);
  });
});
