import { describe, expect, it } from "vitest";
import { facturaFileName, facturaMailto } from "../factura-card";

describe("factura-card", () => {
  it("mailto igual al de la tarjeta aprobada", () => {
    expect(facturaMailto("facturas@olaf.mx", "Olaf Osteria")).toBe(
      "mailto:facturas@olaf.mx?subject=Solicitud%20de%20factura&body=Hola%2C%20solicito%20factura%20por%20mi%20consumo%20en%20Olaf%20Osteria.%0A%0AAnexo%3A%0A-%20Constancia%20de%20situaci%C3%B3n%20fiscal%0A-%20Ticket%20de%20consumo%0A-%20Forma%20de%20pago%0A-%20Correo%20de%20contacto%0A%0AGracias.",
    );
  });
  it("codifica acentos y & del nombre", () => {
    expect(facturaMailto("a@b.mx", "Café & Vino")).toContain("en%20Caf%C3%A9%20%26%20Vino.");
  });
  it("nombre de archivo sin acentos ni simbolos", () => {
    expect(facturaFileName("Olaf Osteria")).toBe("Tarjeta_Factura_OlafOsteria.pdf");
    expect(facturaFileName("Café & Vino")).toBe("Tarjeta_Factura_CafeVino.pdf");
  });
});
