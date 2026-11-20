"use server";

import { cookies } from "next/headers";
import { redirect, RedirectType } from "next/navigation";
import { KIOSCO, PANTALLA, permisoValido } from "@/lib/kiosco";
import { slugValido } from "@/lib/qr";
import { createClient } from "@/lib/supabase/server";
import { loginEmail } from "@/lib/usuarios";

/**
 * "Salir" de la pantalla del QR: entra con usuario y contraseña. Solo si es el dueño o un jefe de este
 * restaurante se cierra el permiso de pantalla y queda adentro en este aparato. Regresa el error a mostrar.
 */
export async function salirDePantallaQr(slug: string, usuario: string, password: string): Promise<string> {
  if (!slugValido(slug)) return "No se pudo salir.";
  if (!usuario.trim() || !password) return "Escribe usuario y PIN del dueño o de un jefe.";
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: loginEmail(usuario), password });
  if (error || !data.user) return error?.status === 429 ? "Demasiados intentos. Espera unos minutos." : "Usuario o PIN incorrectos.";

  const { data: row } = await supabase
    .from("memberships")
    .select("role, restaurants!inner(slug)")
    .eq("user_id", data.user.id)
    .eq("restaurants.slug", slug)
    .maybeSingle();
  if (row?.role !== "dueno" && row?.role !== "jefe") {
    await supabase.auth.signOut({ scope: "local" }); // un empleado no se queda con sesión en la pantalla
    return "Solo el dueño o un jefe pueden quitar la pantalla del QR.";
  }

  const jar = await cookies();
  const permiso = jar.get(PANTALLA)?.value;
  if (permisoValido(permiso)) await supabase.rpc("cerrar_pantalla_qr", { p_token: permiso });
  jar.delete(PANTALLA);
  jar.delete(KIOSCO);
  redirect(`/${slug}/${row.role === "dueno" ? "ajustes" : "asistencia"}`, RedirectType.replace); // sin dejar el QR en el historial
}
