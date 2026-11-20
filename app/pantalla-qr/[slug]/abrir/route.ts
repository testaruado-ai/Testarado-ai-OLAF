import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { KIOSCO, KIOSCO_EDAD, PANTALLA } from "@/lib/kiosco";
import { slugValido } from "@/lib/qr";
import { createClient } from "@/lib/supabase/server";

// "Mostrar QR de asistencia" (dueño o jefe): este aparato recibe un permiso de pantalla y se cierra
// aquí su sesión. Así en la tablet de la entrada no queda nada de su cuenta.
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const noHay = () => new NextResponse("No encontrado", { status: 404 });
  if (!slugValido(slug)) return noHay();
  // Solo desde el botón de Ajustes o de Asistencia: un enlace de fuera (otra página, WhatsApp) o una carga
  // por adelantado no debe cerrar la sesión. Navegadores sin estos encabezados pasan.
  const sitio = request.headers.get("sec-fetch-site");
  if ((sitio && sitio !== "same-origin") || /prefetch|prerender/.test(request.headers.get("sec-purpose") ?? "")) return noHay();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (!userId) return NextResponse.redirect(new URL("/login", request.url));
  const { data: row } = await supabase
    .from("memberships")
    .select("role, restaurants!inner(id, slug)")
    .eq("user_id", userId)
    .eq("restaurants.slug", slug)
    .maybeSingle();
  if (row?.role !== "dueno" && row?.role !== "jefe") return noHay();
  const volver = `/${slug}/${row.role === "dueno" ? "ajustes" : "asistencia"}`;

  const { data: permiso, error } = await supabase.rpc("crear_pantalla_qr", { p_restaurant: row.restaurants.id });
  if (error || !permiso) return NextResponse.redirect(new URL(volver, request.url));

  const jar = await cookies();
  const base = { path: "/", sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", maxAge: KIOSCO_EDAD };
  jar.set(PANTALLA, permiso, { ...base, httpOnly: true });
  jar.set(KIOSCO, slug, base);
  // Solo en este aparato (local): su sesión en el celular sigue abierta.
  await supabase.auth.signOut({ scope: "local" });
  return NextResponse.redirect(new URL(`/pantalla-qr/${slug}`, request.url));
}
