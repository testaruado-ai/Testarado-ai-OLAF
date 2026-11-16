import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { destinoEnKiosco, KIOSCO } from "@/lib/kiosco";

// Refresca la sesion de Supabase en cada request y manda a /login si no hay sesion.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();

  // Sin sesion solo pasan /login, el pase de QR y /api/version (solo dice que version esta publicada).
  const libre = ["/login", "/api/version"].includes(request.nextUrl.pathname) || request.nextUrl.pathname.startsWith("/qr/");
  if (!data?.claims && !libre) {
    const redirect = NextResponse.redirect(new URL("/login", request.url));
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }
  // Aparato en modo QR: cualquier otra pantalla (atrás, otra dirección, otra pestaña) regresa al QR.
  const qr = data?.claims ? destinoEnKiosco(request.nextUrl.pathname, request.cookies.get(KIOSCO)?.value) : null;
  if (qr) {
    const redirect = NextResponse.redirect(new URL(qr, request.url));
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest)$).*)"],
};
