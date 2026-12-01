// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FirmasIne, ListaFirmas, textoFirma, type FilaFirma } from "../firmas-ine";

const fila = (nombre: string, resultado: FilaFirma["resultado"], nota: string | null): FilaFirma => ({
  id: nombre, nombre, resultado, nota, firma: `r/u/${nombre}.png`, ine: null,
});
const html = (filas: FilaFirma[]) => renderToStaticMarkup(<ListaFirmas filas={filas} onVer={() => {}} />);

describe("ListaFirmas", () => {
  it("el texto corto que lee Andrés", () => {
    const h = html([
      fila("Alma", "se_parece", "Coincide"),
      fila("Edraz", "no_se_parece", "No coincide (3 intentos)"),
      fila("Lalo", "no_se_parece", "No coincide"),
      fila("Paco", "no_se_ve", "Falta su INE"),
      fila("Pepe", "no_se_ve", "No se pudo revisar"),
      fila("Rosa", null, null),
    ]);
    for (const t of ["Coincide", "No coincide (3 intentos): revísala", "No coincide: revísala", "Falta su INE", "No se pudo revisar", "Sin revisar todavía"])
      expect(h).toContain(t);
  });

  it("sin nota, el texto del resultado", () => {
    expect(textoFirma({ resultado: "se_parece", nota: null })).toBe("Coincide");
    expect(textoFirma({ resultado: "no_se_parece", nota: null })).toBe("No coincide: revísala");
    expect(textoFirma({ resultado: "no_se_ve", nota: null })).toBe("No se pudo revisar");
  });

  it("solo la que no coincide va destacada, con ícono además del texto", () => {
    expect(html([fila("Edraz", "no_se_parece", "No coincide (3 intentos)")])).toMatch(/border-down[\s\S]*<svg[\s\S]*No coincide \(3 intentos\): revísala/);
    for (const r of ["se_parece", "no_se_ve"] as const) {
      const h = html([fila("Alma", r, "x")]);
      expect(h).not.toContain("border-down");
      expect(h).not.toContain("<svg");
    }
  });

  it("botón de 44 px para ver firma e INE, con el nombre para lector de pantalla", () => {
    const h = html([fila("Alma", "se_parece", "x")]);
    expect(h).toContain('aria-label="Ver la firma y la INE de Alma"');
    expect(h).toContain("min-h-11");
  });
});

describe("FirmasIne", () => {
  it("sin recibos firmados no muestra nada", () => {
    expect(renderToStaticMarkup(<FirmasIne slug="olaf" week="2026-11-23" firmados={0} />)).toBe("");
  });
  it("con firmados muestra la tarjeta cerrada", () => {
    const h = renderToStaticMarkup(<FirmasIne slug="olaf" week="2026-11-23" firmados={3} />);
    expect(h).toContain("Firmas contra INE · 3 firmados");
    expect(h).toContain('aria-expanded="false"');
  });
});
