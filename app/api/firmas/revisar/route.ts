import type { FilaFirma } from "@/components/finanzas/firmas-ine";
import { claveRecibo, type TipoRecibo } from "@/components/finanzas/recibo";
import { MODELO_CLAUDE } from "@/lib/ia/claude";
import { compararFirma } from "@/lib/ia/firma";
import { FALLA, porRevisar, type Resultado } from "@/lib/ia/firma-reglas";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TOPE = 12; // por llamada, en paralelo: caben en los 60 s (cada una tiene 20 s de tope y un reintento)
const err = (error: string, status: number) => Response.json({ error }, { status });
const buffer = async (b: Blob) => Buffer.from(await b.arrayBuffer());

/**
 * Devuelve las firmas de la semana con su revisión. Al firmar (/api/firmas/firmar) se guarda un primer resultado desde la
 * sesión del empleado, sin modelo (0056): aquí, con la sesión del dueño, se vuelve a comparar y ese resultado es el que cuenta.
 * A la IA van las que no tienen revisión, las que quedaron sin modelo y, según porRevisar, las que fallaron o ya tienen la INE que les faltaba.
 */
export async function POST(req: Request) {
  let body: { slug?: unknown; week?: unknown; tipo?: unknown };
  try {
    body = await req.json();
  } catch {
    return err("Pedido mal formado.", 400);
  }
  const week = String(body?.week ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return err("Semana inválida.", 400);
  const tipo = (body?.tipo ?? "nomina") as TipoRecibo;
  if (tipo !== "nomina" && tipo !== "propina") return err("Tipo de recibo inválido.", 400);
  // Cada pago puede tener dos firmas: se revisa la de este tipo.
  const col = tipo === "propina" ? "propina_signed_firma" : "signed_firma";

  // Fuera de try/catch por redirect()/notFound(). Finanzas es del dueño; el rol se revisa antes de gastar en IA.
  const { restaurant, membership } = await requireModule(String(body?.slug ?? ""), "finanzas");
  if (membership.role !== "dueno") return err("No tienes permiso.", 403);

  // Con la sesión del dueño: la RLS le deja leer recibos, INE y firmas de su restaurante.
  const supabase = await createClient();
  const { data: pagos, error: e1 } = await supabase
    .from("week_payments")
    .select("id, staff_id, signed_firma, propina_signed_firma, staff(name, ine_frente)")
    .eq("restaurant_id", restaurant.id)
    .eq("week", week)
    .not(col, "is", null);
  if (e1) return err("No se pudieron leer los recibos.", 500);
  const ids = (pagos ?? []).map((p) => p.id);
  const { data: previas, error: e2 } = ids.length
    ? await supabase.from("firma_revisiones").select("week_payment_id, resultado, nota, modelo, revisado_at").in("week_payment_id", ids).eq("tipo", tipo)
    : { data: [], error: null };
  if (e2) return err("No se pudieron leer las revisiones.", 500);

  const hechas = new Map((previas ?? []).map((r) => [r.week_payment_id, r]));
  const pendientes = (pagos ?? []).filter((p) => porRevisar(hechas.get(p.id), !!p.staff?.ine_frente));
  const tanda = pendientes.slice(0, TOPE);

  let nuevas;
  try {
    nuevas = await Promise.all(
      tanda.map(async (p) => {
        const ine = p.staff?.ine_frente;
        let r = { resultado: "no_se_ve" as Resultado, nota: "Falta su INE" };
        let modelo: string | null = null;
        if (ine) {
          const [f, i] = await Promise.all([supabase.storage.from("firmas").download(p[col]!), supabase.storage.from("ine").download(ine)]);
          // compararFirma no lanza: una foto que no abre o la IA caída quedan como FALLA y no tumban la tanda.
          if (f.data && i.data) {
            r = await compararFirma(await buffer(f.data), await buffer(i.data));
            if (r !== FALLA) modelo = MODELO_CLAUDE;
          } else r = { resultado: "no_se_ve", nota: "No se pudo abrir la firma o la INE" };
        }
        return { week_payment_id: p.id, tipo, restaurant_id: restaurant.id, staff_id: p.staff_id, resultado: r.resultado, nota: r.nota, modelo, revisado_at: new Date().toISOString() };
      }),
    );
  } catch {
    return err("No se pudieron revisar las firmas. Intenta de nuevo.", 502);
  }
  if (nuevas.length) {
    const { error } = await supabase.from("firma_revisiones").upsert(nuevas, { onConflict: "week_payment_id,tipo" });
    if (error) return err("No se pudo guardar la revisión.", 500);
    for (const n of nuevas) hechas.set(n.week_payment_id, n);
  }

  const filas: FilaFirma[] = (pagos ?? [])
    .map((p) => {
      const r = hechas.get(p.id);
      return { id: claveRecibo({ id: p.id, tipo }), tipo, nombre: p.staff?.name ?? "", resultado: (r?.resultado ?? null) as Resultado | null, nota: r?.nota ?? null, firma: p[col]!, ine: p.staff?.ine_frente ?? null };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  return Response.json({ filas, faltan: pendientes.length - tanda.length });
}
