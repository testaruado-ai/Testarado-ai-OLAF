import { describe, expect, it } from "vitest";
import { ultimoAbierto } from "../asistente";

// 2026-11-22 domingo, 23 lunes, 24 martes. closed_weekdays usa isodow (1 = lunes … 7 = domingo).
describe("ultimoAbierto", () => {
  it("el día anterior si abrió", () => {
    expect(ultimoAbierto("2026-11-23", [])).toBe("2026-11-22");
  });

  it("salta los días cerrados: martes con lunes cerrado → domingo", () => {
    expect(ultimoAbierto("2026-11-24", [1])).toBe("2026-11-22");
  });

  it("hoy lunes cerrado → domingo", () => {
    expect(ultimoAbierto("2026-11-23", [1])).toBe("2026-11-22");
  });

  it("domingo cerrado usa 7, no 0", () => {
    expect(ultimoAbierto("2026-11-23", [7])).toBe("2026-11-21");
  });

  it("no busca más de 7 días atrás", () => {
    expect(ultimoAbierto("2026-11-23", [1, 2, 3, 4, 5, 6, 7])).toBe("2026-11-16");
  });
});
