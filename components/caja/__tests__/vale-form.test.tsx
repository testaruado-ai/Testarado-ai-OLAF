// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
import { ValeForm } from "../vale-form";

it("el vale de tarjeta sigue igual", () => {
  const html = renderToStaticMarkup(<ValeForm restaurantId="r1" hoy="2026-12-04" onGuardado={() => {}} />);
  for (const t of ["Vale de tarjeta", "Concepto", "Foto del vale", "Agregar vale"]) expect(html).toContain(t);
  expect(html).not.toContain("Factura");
});

// Andrés, 4 dic: se sube la factura y los licores se agregan a mano.
it("la factura de licor pide proveedor, monto y foto", () => {
  const html = renderToStaticMarkup(<ValeForm tipo="factura" restaurantId="r1" hoy="2026-12-04" onGuardado={() => {}} />);
  for (const t of ["Proveedor", "Monto", "Foto de la factura", "Subir factura"]) expect(html).toContain(t);
  expect(html).not.toContain("Vale de tarjeta");
});
