"use server";

import { cookies } from "next/headers";

/** Un escaneo es una marca: al marcar con exito se borra el pase para que recargar no marque otra vez. */
export async function soltarPase() {
  (await cookies()).delete("pase_qr");
}
