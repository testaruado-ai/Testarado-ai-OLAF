import { reducirFoto } from "@/components/tareas/foto";
import { rutaCaja } from "@/lib/caja";
import { createClient } from "@/lib/supabase/client";

export const FOTO_FALLA = "No se pudo subir la foto. Intenta de nuevo.";

/** Sube la foto reducida al bucket `caja` y regresa la ruta. Lanza si falla (sin red, más de 1 MB). */
export async function subirFotoCaja(file: File, rid: string, tipo: "cortes" | "gastos", day: string) {
  const path = rutaCaja(rid, tipo, day);
  const { error } = await createClient().storage.from("caja").upload(path, await reducirFoto(file), { contentType: "image/jpeg" });
  if (error) throw error;
  return path;
}

export const borrarFotoCaja = (path: string) =>
  void createClient().storage.from("caja").remove([path]).then(undefined, () => {});

const fmt = new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
/** "2026-11-18" → "mar 18 nov" */
export const diaCorto = (iso: string) => fmt.format(new Date(`${iso}T00:00:00Z`)).replace(/[.,]/g, "");
