import { afterEach, describe, expect, it, vi } from "vitest";
import { dbFalsa } from "./db-falsa";

vi.mock("@/lib/tenant", () => ({ requireModule: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/resumen", () => ({ armarResumen: vi.fn(), porRevisar: () => ["Falta el corte"] }));
vi.mock("@/lib/resumen-reglas", async (o) => ({ ...(await o<typeof import("@/lib/resumen-reglas")>()), vaBien: () => ["Todos llegaron"] }));
vi.mock("@/lib/ia/gemini", () => ({ generarJSON: vi.fn(), IAError: class extends Error {} }));

import { requireModule } from "@/lib/tenant";
import { createClient } from "@/lib/supabase/server";
import { generarJSON } from "@/lib/ia/gemini";
import { diaLaboral } from "@/lib/reglas/asistencia";
import { POST } from "@/app/api/resumen/bot/route";

const tz = "America/Mexico_City";
const hoy = diaLaboral(Date.now(), tz);
const inserts = (db: ReturnType<typeof dbFalsa>) =>
  db.llamadas.filter((l) => l.metodo === "insert").map((l) => l.args[0] as Record<string, unknown>).filter((f) => "de" in f);

afterEach(() => vi.restoreAllMocks());

const preparar = () => {
  const db = dbFalsa({ asistente_mensajes: { data: Object.assign([], { id: "m1" }) }, resumen_bot: { data: null } });
  vi.mocked(requireModule).mockResolvedValue({
    restaurant: { id: "r1", name: "Olaf", settings: { timezone: tz, closed_weekdays: [] } },
    membership: { display_name: "Andrés", role: "dueno" },
  } as never);
  vi.mocked(createClient).mockResolvedValue(db as never);
  vi.mocked(generarJSON).mockResolvedValue({ linea: "Atiende primero el corte", revisar: ["r1"], bien: ["b1"] });
  return db;
};
const pedir = (body: object) => POST(new Request("http://x", { method: "POST", body: JSON.stringify({ slug: "olaf", dia: hoy, ...body }) }));

describe("resumen con IA en el historial", () => {
  it("guarda etiqueta y texto, y saluda si es la primera", async () => {
    const db = preparar();
    const r = await pedir({});
    const j = await r.json();
    expect(j.saludo).toBe("Hola, Andrés.");
    const [andres, asistente] = inserts(db);
    expect(andres).toMatchObject({ de: "andres", texto: "Resumen de hoy" });
    expect(asistente).toMatchObject({ de: "asistente", tokens_in: null });
    expect(asistente.texto).toMatch(/^Hola, Andrés\.\nAtiende primero el corte\n/);
  });

  it("la precarga al abrir no guarda nada ni gasta el saludo", async () => {
    const db = preparar();
    const j = await (await pedir({ precarga: true })).json();
    expect(j.linea).toBe("Atiende primero el corte");
    expect(j.saludo).toBeUndefined();
    expect(inserts(db)).toEqual([]);
  });
});
