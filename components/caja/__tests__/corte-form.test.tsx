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
  const corte = { id: "c1", day: "2026-11-20", cash: 60000, cash_tips: 500, debit: 30000, credit: 26000, credit_tips: 3900, debit_tips: 100, terminal_total: 60075.75, fotos: [] as string[], bebidas: 34800, nota: null, foto: "f", estado: "pendiente", motivo: null, subido_por: null, subido_at: "2026-11-20T23:00:00Z" } as const;
  const html = renderToStaticMarkup(<CorteForm restaurantId="r1" hoy="2026-11-20" cortes={[corte]} onEnviado={() => {}} />);
  expect(html).toMatch(/id="corte-bebidas"[^>]*value="34800"|value="34800"[^>]*id="corte-bebidas"/);
  // Tarjetas 30,000 + 26,000 + 3,900 + 100 = 60,000 contra 60,075.75 de la terminal: avisa sin bloquear el envío.
  expect(html).toContain("No cuadra con la terminal: trae $75.75 de más");
  expect(html).toContain("Enviar corte");
});

it("pide el total de la terminal y las fotos una por una; sin montos no hay aviso", () => {
  const html = renderToStaticMarkup(<CorteForm restaurantId="r1" hoy="2026-11-20" cortes={[]} onEnviado={() => {}} />);
  expect(html).toContain("Total del ticket de la terminal");
  for (const f of ["Foto del Corte X", "Foto del ticket de la terminal", "Otra foto (opcional)"]) expect(html).toContain(f);
  expect(html).not.toContain("No cuadra con la terminal");
});

it("reabrir un corte: la propina 0 del formulario nuevo sale escrita (el aviso se ve) y dice que las fotos se reemplazan", () => {
  const base = { id: "c1", day: "2026-11-20", cash: 0, cash_tips: 0, debit: 4000, credit: 6000, credit_tips: 600, debit_tips: 0, fotos: ["t"] as string[], bebidas: null, nota: null, foto: "f", estado: "rechazado", motivo: "revisa", subido_por: null, subido_at: "2026-11-20T23:00:00Z" } as const;
  const html = renderToStaticMarkup(<CorteForm restaurantId="r1" hoy="2026-11-20" cortes={[{ ...base, terminal_total: 10700 }]} onEnviado={() => {}} />);
  expect(html).toContain("No cuadra con la terminal: trae $100.00 de más");
  expect(html).toContain("Al reenviar se reemplazan las fotos");
  // Un corte de antes de estos campos (sin total de terminal) no se reenvía con la propina en 0 sin que alguien la escriba.
  const viejo = renderToStaticMarkup(<CorteForm restaurantId="r1" hoy="2026-11-20" cortes={[{ ...base, terminal_total: null, fotos: [] }]} onEnviado={() => {}} />);
  expect(viejo).not.toMatch(/id="corte-debit_tips"[^>]*value="0"|value="0"[^>]*id="corte-debit_tips"/);
  expect(viejo).not.toContain("No cuadra con la terminal");
});

// Corte real del vie 4 dic 2026: en Débito y Crédito pusieron el total con propina y la propina otra vez.
it("si las tarjetas ya traen la propina, lo dice en vez del aviso general", () => {
  const corte = { id: "c1", day: "2026-11-20", cash: 2420, cash_tips: 280, debit: 2281.25, credit: 5961.5, credit_tips: 571.5, debit_tips: 281.25, terminal_total: 8242.75, fotos: ["t"] as string[], bebidas: null, nota: null, foto: "f", estado: "pendiente", motivo: null, subido_por: null, subido_at: "2026-11-20T23:00:00Z" } as const;
  const html = renderToStaticMarkup(<CorteForm restaurantId="r1" hoy="2026-11-20" cortes={[corte]} onEnviado={() => {}} />);
  expect(html).toContain("No cuadra con la terminal: trae $852.75 de menos");
  expect(html).toContain("Parece que Débito y Crédito ya traen la propina");
  expect(html).not.toContain("si así salió el ticket");
  // Un descuadre cualquiera conserva el aviso general.
  const otro = renderToStaticMarkup(<CorteForm restaurantId="r1" hoy="2026-11-20" cortes={[{ ...corte, terminal_total: 9000 }]} onEnviado={() => {}} />);
  expect(otro).toContain("si así salió el ticket");
  expect(otro).not.toContain("ya traen la propina");
});
