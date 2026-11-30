// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
vi.mock("@/lib/supabase/client", () => ({ createClient: vi.fn() }));
import { CorteForm } from "../corte-form";

// Con la foto real del corte (20 nov): las tarjetas van sin propina, o la venta sale inflada.
it("cada monto dice de qué renglón del corte de Wansoft sale", () => {
  const html = renderToStaticMarkup(<CorteForm restaurantId="r1" hoy="2026-11-20" cortes={[]} onEnviado={() => {}} />);
  expect(html).toContain("Wansoft: Ventas por forma de pago › Tarjeta de crédito (sin propina)");
  expect(html).toContain("Wansoft: Propina por forma de pago › Efectivo");
  expect(html).toContain('aria-describedby="corte-credit-ayuda"');
});
