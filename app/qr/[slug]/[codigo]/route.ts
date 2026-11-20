import { NextResponse, type NextRequest } from "next/server";
import { codigoValido, slugValido } from "@/lib/qr";
import { createClient } from "@/lib/supabase/server";

// Publica a proposito (proxy.ts la deja pasar): el codigo del QR cambia cada 2 minutos y la base lo valida.
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string; codigo: string }> }) {
  const { slug, codigo } = await params;
  if (!slugValido(slug) || !codigoValido(codigo)) return NextResponse.redirect(new URL("/login", request.url));

  const supabase = await createClient();
  const { data: pase } = await supabase.rpc("pase_qr", { p_slug: slug, p_codigo: codigo });
  if (!pase) return NextResponse.redirect(new URL(`/${slug}/asistencia?qr=vencido`, request.url));

  const res = NextResponse.redirect(new URL(`/${slug}/asistencia`, request.url));
  res.cookies.set("pase_qr", pase, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
    secure: request.nextUrl.protocol === "https:",
  });
  return res;
}
