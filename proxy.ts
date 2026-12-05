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

  const ruta = request.nextUrl.pathname;
  // Aparato en modo QR (sin sesión del dueño o jefe): cualquier otra pantalla, incluso /login, regresa al QR.
  const qr = destinoEnKiosco(ruta, request.cookies.get(KIOSCO)?.value);
  // Sin sesión solo pasan /login, el pase de QR, la pantalla del QR (usa su permiso) y /api/version.
  const libre = ["/login", "/api/version", "/sw.js"].includes(ruta) || ruta.startsWith("/qr/") || ruta.startsWith("/pantalla-qr/");
  const destino = qr ?? (!data?.claims && !libre ? "/login" : null);
  if (destino) {
    const redirect = NextResponse.redirect(new URL(destino, request.url));
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }
  return response;
}

// La entrada ("/") queda fuera (".+" pide al menos una letra después de la diagonal): es solo la pantalla de arranque,
// no enseña datos y manda a /entrar, que sí pasa por aquí. Así se sirve ya hecha, sin esperar a revisar la sesión.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest)$).+)"],
};
