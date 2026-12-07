import { MODELO_CLAUDE } from "@/lib/ia/claude";
import { compararFirma } from "@/lib/ia/firma";
import { FALLA, type Revision } from "@/lib/ia/firma-reglas";
import { createClient } from "@/lib/supabase/server";
import { round2 } from "@/lib/reglas/dinero";
import { requireModule } from "@/lib/tenant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const err = (error: string, status: number) => Response.json({ error }, { status });
const CAMBIO = "Tu recibo cambió, ábrelo de nuevo";
const buffer = async (b: Blob) => Buffer.from(await b.arrayBuffer());

/**
 * Firma el recibo comparando al momento la firma dibujada (ya subida por el cliente a `firmas`) con su INE.
 * Coincide: firma. No coincide: pide otro intento, salvo al tercero. Sin INE o si falla la IA: firma igual.
 * Lo que no coincidió o no se revisó queda para Andrés en firma_revisiones (Finanzas → Firmas contra INE).
 */
export async function POST(req: Request) {
  let body: { slug?: unknown; recibo?: unknown; tipo?: unknown; monto?: unknown; firma?: unknown; intento?: unknown };
  try {
    body = await req.json();
  } catch {
    return err("Pedido mal formado.", 400);
  }
  const recibo = String(body?.recibo ?? "");
  const firma = String(body?.firma ?? "");
  const intento = Number(body?.intento);
  const tipo = body?.tipo ?? "nomina"; // sin tipo (cliente viejo) es el de nómina
  const monto = body?.monto;
  if (!/^[0-9a-f-]{36}$/.test(recibo) || !Number.isInteger(intento) || intento < 1 || (tipo !== "nomina" && tipo !== "propina") || typeof monto !== "number" || !Number.isFinite(monto)) return err("Pedido mal formado.", 400);

  // Fuera de try/catch por redirect()/notFound().
  const { restaurant, userId } = await requireModule(String(body?.slug ?? ""), "buzon");
  // Su carpeta; firmar_recibo revisa además que exista y que la subió él.
  if (!firma.startsWith(`${restaurant.id}/${userId}/`)) return err("Dibuja tu firma", 400);

  // Todo con la sesión del empleado. Antes de gastar en IA: los avisos de firmar_recibo (no es tuyo, ya firmado, propina) y su INE.
  const supabase = await createClient();
  // Firma solo lo que vio: si el dueño corrigió el monto mientras tenía el recibo abierto, que lo abra de nuevo.
  const { data: mis, error: e0 } = await supabase.rpc("mis_recibos");
  if (e0) return err("No se pudo firmar. Intenta de nuevo.", 500);
  const suyo = mis?.find((x) => x.id === recibo);
  if (!suyo || round2(Number(tipo === "propina" ? suyo.propina : suyo.nomina)) !== round2(monto)) return err(CAMBIO, 409);

  const { data: ine, error: e1 } = await supabase.rpc("ine_para_firmar", { p_recibo: recibo, p_tipo: tipo });
  if (e1) return err(e1.message || "No se pudo firmar. Intenta de nuevo.", 400);

  let r: Revision | null = null; // null = no tiene INE
  if (ine) {
    const [f, i] = await Promise.all([supabase.storage.from("firmas").download(firma), supabase.storage.from("ine").download(ine)]);
    r = f.data && i.data ? await compararFirma(await buffer(f.data), await buffer(i.data)) : FALLA;
  }
  if (r?.resultado === "no_se_parece" && intento < 3) return Response.json({ ok: false, mensaje: "Tu firma no coincide, inténtalo de nuevo" });

  // Lo que queda para Andrés. Al empleado solo se le dice algo de la IA cuando coincide.
  const rev =
    r === null ? { resultado: "no_se_ve", nota: "Falta su INE" }
    : r === FALLA ? FALLA
    : r.resultado === "no_se_parece" ? { resultado: r.resultado, nota: "No coincide (3 intentos)" }
    : r;
  const modelo = r === null || r === FALLA ? undefined : MODELO_CLAUDE;

  // Sin nombre escrito (0053): firmar_recibo guarda el nombre del personal y p_nombre se ignora.
  const { data, error } = await supabase.rpc("firmar_recibo", { p_id: recibo, p_nombre: "", p_firma: firma, p_tipo: tipo, p_monto: monto });
  const fila = data?.[0];
  if (error?.message === CAMBIO) return err(CAMBIO, 409); // lo corrigieron entre la lectura de arriba y la firma
  if (!fila) return err(error?.message || "No se pudo firmar. Intenta de nuevo.", 400);
  // Si no se guarda, la firma ya quedó: la tarjeta de Andrés la manda a la IA como un recibo viejo.
  const { error: e2 } = await supabase.rpc("registrar_revision_firma", { p_recibo: recibo, p_resultado: rev.resultado, p_nota: rev.nota, p_modelo: modelo, p_tipo: tipo });
  if (e2) console.error("registrar_revision_firma", e2.code);
  return Response.json({
    ok: true,
    mensaje: r?.resultado === "se_parece" ? "Firma coincidida correctamente" : "Firma guardada",
    signed_at: fila.signed_at,
    signed_name: fila.signed_name,
  });
}
