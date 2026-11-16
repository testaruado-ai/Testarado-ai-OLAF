/** Forma valida del link del QR: se revisa antes de llamar a la base. */
export const slugValido = (s: string) => /^[a-z0-9-]{1,40}$/.test(s);
export const codigoValido = (c: string) => /^[0-9a-f]{12}$/i.test(c);

/** Revision del lado del cliente: el pase es de este restaurante y no ha vencido. La firma solo la revisa la base. */
export function paseVigente(pase: string | null, restaurantId: string, ahora = Date.now()): boolean {
  const p = pase?.split(".");
  return !!p && p.length === 3 && p[0] === restaurantId && Number(p[1]) > ahora / 1000;
}
