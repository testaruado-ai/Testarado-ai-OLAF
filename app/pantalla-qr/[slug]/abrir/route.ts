import { NextResponse } from "next/server";
import { KIOSCO, KIOSCO_EDAD } from "@/lib/kiosco";
import { slugValido } from "@/lib/qr";
import { createClient } from "@/lib/supabase/server";

// "Mostrar QR de asistencia": solo el dueño. Deja este aparato bloqueado en la pantalla del QR.
export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const noHay = () => new NextResponse("No encontrado", { status: 404 });
  if (!slugValido(slug)) return noHay();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (!userId) return NextResponse.redirect(new URL("/login", request.url));
  const { data: row } = await supabase
    .from("memberships")
    .select("role, restaurants!inner(slug)")
    .eq("user_id", userId)
    .eq("restaurants.slug", slug)
    .maybeSingle();
  if (row?.role !== "dueno") return noHay();

  const res = NextResponse.redirect(new URL(`/pantalla-qr/${slug}`, request.url));
  res.cookies.set(KIOSCO, slug, {
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: KIOSCO_EDAD,
  });
  return res;
}
