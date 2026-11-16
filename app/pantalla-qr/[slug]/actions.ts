"use server";

import { createClient as clienteSuelto } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { KIOSCO } from "@/lib/kiosco";
import { slugValido } from "@/lib/qr";
import { createClient } from "@/lib/supabase/server";

/** "Salir" de la pantalla del QR: pide la contraseña del dueño. Regresa el error a mostrar; si es correcta, desbloquea. */
export async function salirDePantallaQr(slug: string, password: string): Promise<string> {
  if (!slugValido(slug)) return "No se pudo salir.";
  if (!password) return "Escribe la contraseña del dueño.";
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return "La sesión terminó. Vuelve a entrar.";
  const { data: row } = await supabase
    .from("memberships")
    .select("role, restaurants!inner(slug)")
    .eq("user_id", user.id)
    .eq("restaurants.slug", slug)
    .maybeSingle();
  if (row?.role !== "dueno") return "Solo el dueño puede quitar la pantalla del QR.";

  // Se revisa con un cliente aparte (sin galletas) para no tocar la sesión de este aparato.
  const prueba = clienteSuelto(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await prueba.auth.signInWithPassword({ email: user.email, password });
  if (error) return error.status === 429 ? "Demasiados intentos. Espera unos minutos." : "Contraseña incorrecta.";
  await prueba.auth.signOut({ scope: "local" }); // cierra solo esa sesión de prueba

  (await cookies()).delete(KIOSCO);
  redirect(`/${slug}/ajustes`, RedirectType.replace); // sin dejar el QR en el historial

}
