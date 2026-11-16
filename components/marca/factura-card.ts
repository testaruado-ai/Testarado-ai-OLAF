import { fileSlug } from "@/components/vinos/order-doc";

/** Lo que el QR abre: un correo a la casilla de facturas con asunto, texto y lista de anexos ya escritos. */
export function facturaMailto(email: string, restaurant: string): string {
  const body = `Hola, solicito factura por mi consumo en ${restaurant}.\n\nAnexo:\n- Constancia de situación fiscal\n- Ticket de consumo\n- Forma de pago\n- Correo de contacto\n\nGracias.`;
  return `mailto:${email}?subject=${encodeURIComponent("Solicitud de factura")}&body=${encodeURIComponent(body)}`;
}

export const facturaFileName = (restaurant: string) => `Tarjeta_Factura_${fileSlug(restaurant)}.pdf`;
