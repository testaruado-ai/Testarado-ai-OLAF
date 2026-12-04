import { expect, test } from "vitest";
import { afectaFinanzas, alLlegar } from "../en-vivo";

test("solo lo que cambia Finanzas pausa Pagar", () => {
  for (const t of ["marca", "corte_aprobado", "gasto", "gasto_borrado", "descuento"]) expect(afectaFinanzas(t)).toBe(true);
  for (const t of ["tarea", "conteo", "pedido_agregado", "vino_botellas", "corte_subido", "faltante", undefined, null]) expect(afectaFinanzas(t)).toBe(false);
});

test("datos del servidor: se aplican solo si se pidieron y no hubo un guardado después", () => {
  expect(alLlegar(null, 0, false)).toBe("ignorar"); // nadie pidió (por ejemplo, otra navegación)
  expect(alLlegar(0, 0, false)).toBe("ignorar"); // ya hay otra petición programada: se espera esa
  expect(alLlegar(1000, 900, false)).toBe("aplicar");
  expect(alLlegar(1000, 1000, false)).toBe("repetir"); // se guardó algo mientras llegaba
  expect(alLlegar(1000, 1500, false)).toBe("repetir");
  expect(alLlegar(1000, 900, true)).toBe("soltar"); // una consulta falló: nada a medias
});
