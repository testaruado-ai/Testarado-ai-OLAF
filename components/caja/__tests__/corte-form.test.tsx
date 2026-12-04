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
  // La propina con tarjeta va aparte, como en el Corte X: entra a la bolsa de propina (llamada del 3 dic).
  expect(html).toContain("Propina débito");
  expect(html).toContain("Wansoft: Propina por forma de pago › Tarjeta de crédito (0 si no hubo)");
  expect(html).toContain('aria-describedby="corte-credit-ayuda"');
});

it("venta de bebidas: opcional, con su ayuda y precargada del corte pendiente", () => {
  const vacio = renderToStaticMarkup(<CorteForm restaurantId="r1" hoy="2026-11-20" cortes={[]} onEnviado={() => {}} />);
  expect(vacio).toContain("Venta de bebidas (opcional)");
  expect(vacio).toContain("Wansoft: la parte de bebidas de la venta del día, con IVA");
  expect(vacio).toContain('aria-describedby="corte-bebidas-ayuda"');
  const corte = { id: "c1", day: "2026-11-20", cash: 60000, cash_tips: 500, debit: 30000, credit: 26000, credit_tips: 3900, debit_tips: 0, bebidas: 34800, nota: null, foto: "f", estado: "pendiente", motivo: null, subido_por: null, subido_at: "2026-11-20T23:00:00Z" } as const;
  const html = renderToStaticMarkup(<CorteForm restaurantId="r1" hoy="2026-11-20" cortes={[corte]} onEnviado={() => {}} />);
  expect(html).toMatch(/id="corte-bebidas"[^>]*value="34800"|value="34800"[^>]*id="corte-bebidas"/);
});
