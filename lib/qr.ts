/** Forma valida del link del QR: se revisa antes de llamar a la base. */
export const slugValido = (s: string) => /^[a-z0-9-]{1,40}$/.test(s);
export const codigoValido = (c: string) => /^[0-9a-f]{12}$/i.test(c);

/** Revision del lado del cliente: el pase es de este restaurante y no ha vencido. La firma solo la revisa la base. */
export function paseVigente(pase: string | null, restaurantId: string, ahora = Date.now()): boolean {
  const p = pase?.split(".");
  return !!p && p.length === 3 && p[0] === restaurantId && Number(p[1]) > ahora / 1000;
}

/** Texto de un QR leido con la camara: si es la liga `/qr/<slug>/<codigo>` de este restaurante, regresa el codigo; si no, null. Cualquier host. */
export function codigoDeQr(texto: string, slug: string): string | null {
  try {
    const [vacio, qr, s, c, ...resto] = new URL(texto).pathname.split("/");
    return vacio === "" && qr === "qr" && s === slug && c && !resto.length && codigoValido(c) ? c.toLowerCase() : null;
  } catch {
    return null;
  }
}
