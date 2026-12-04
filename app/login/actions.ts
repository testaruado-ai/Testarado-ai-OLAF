"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { KIOSCO } from "@/lib/kiosco";
import { createClient } from "@/lib/supabase/server";
import { firstSlug } from "@/lib/tenant";
import { loginEmail } from "@/lib/usuarios";

export type LoginState = { error: string; email: string } | null;

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const supabase = await createClient();

  const { data, error } = await supabase.auth.signInWithPassword({ email: loginEmail(email), password });
  // 429: el límite de intentos es por IP y el login sale del servidor; no es que el PIN esté mal.
  if (error || !data.user) return { error: error?.status === 429 ? "Demasiados intentos. Espera unos minutos." : "Usuario o PIN incorrectos", email };

  const slug = await firstSlug(supabase, data.user.id);
  if (!slug) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: "Tu cuenta no tiene un restaurante asignado", email };
  }
  const jar = await cookies();
  // Para llegar aquí la sesión ya se había cerrado: el bloqueo de pantalla QR ya no protege nada.
  jar.delete(KIOSCO);
  // Con un pase de QR vigente, directo a marcar asistencia.
  const conPase = jar.has("pase_qr");
  redirect(conPase ? `/${slug}/asistencia` : `/${slug}/inicio`);
}

export async function logout() {
  const supabase = await createClient();
  // local: las cuentas del demo se comparten; no cerrar la sesion en otros equipos.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
