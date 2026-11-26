import { describe, expect, it } from "vitest";
import { agrupar, diaLocal, frase, hora, limitesDia, type Evento } from "../actividad";

const ev = (min: number, o: Partial<Evento> = {}): Evento => ({
  id: `e${min}${o.actor ?? ""}${o.tipo ?? ""}`,
  at: new Date(Date.UTC(2026, 10, 22, 18, 0) - min * 60_000).toISOString(),
  actor: "a",
  area: "barra",
  tipo: "conteo",
  objeto: "x",
  detalle: "1",
  ...o,
});

describe("agrupar", () => {
  it("junta 3 conteos con 10 min entre uno y otro", () => {
    const g = agrupar([ev(0), ev(10), ev(20)]);
    expect(g).toHaveLength(1);
    expect(g[0].n).toBe(3);
  });
  it("corta con 40 min de hueco", () => {
    expect(agrupar([ev(0), ev(40)])).toHaveLength(2);
  });
  it("no junta delicados", () => {
    expect(agrupar([ev(0, { tipo: "producto_quitado" }), ev(1, { tipo: "producto_quitado" })])).toHaveLength(2);
  });
  it("gasto_borrado es delicado y no se junta", () => {
    expect(agrupar([ev(0, { tipo: "gasto_borrado" }), ev(1, { tipo: "gasto_borrado" })])).toHaveLength(2);
    expect(agrupar([ev(0, { tipo: "gasto_borrado" })])[0].delicado).toBe(true);
  });
  it("contó N cuenta productos distintos, no guardados", () => {
    const [g] = agrupar([ev(0, { objeto: "x" }), ev(1, { objeto: "y" }), ev(2, { objeto: "x" })]);
    expect(g.n).toBe(3);
    expect(frase(g)).toBe("contó 2 productos de Barra");
  });
  it("otro actor en medio corta el grupo", () => {
    expect(agrupar([ev(0), ev(1, { actor: "b" }), ev(2)])).toHaveLength(3);
  });
});

describe("frase", () => {
  const f = (tipo: string, o = {}) => frase({ tipo, n: 1, objeto: "Violante", detalle: null, area: "barra", ...o });
  it("conteo", () => {
    expect(f("conteo", { objeto: "Gin Bombay", detalle: "1.4" })).toBe("contó Gin Bombay (1.4)");
    expect(f("conteo", { n: 45, objeto: "x" })).toBe("contó 45 productos de Barra");
  });
  it("otros", () => {
    expect(f("vino_botellas", { detalle: "3 → 1" })).toBe("cambió botellas de Violante: 3 → 1");
    expect(f("producto_quitado", { objeto: "Gin Bombay" })).toBe("quitó Gin Bombay");
    expect(f("marca", { objeto: "Paco", detalle: "entrada" })).toBe("marcó entrada");
    expect(f("producto_editado", { objeto: "Gin Bombay", detalle: "mín 1 → 2" })).toBe("editó Gin Bombay (mín 1 → 2)");
    expect(f("vino_quitado")).toBe("quitó el vino Violante");
    expect(f("vino_carta", { detalle: "en carta" })).toBe("puso Violante en carta");
    expect(f("vino_recibido", { detalle: "2" })).toBe("recibió 2 de Violante");
    expect(f("faltante", { objeto: "Limones" })).toBe("reportó faltante: Limones");
    expect(f("faltante_aprobado", { objeto: "Limones" })).toBe("aprobó faltante: Limones");
    expect(f("faltante_pedido", { objeto: "Limones" })).toBe("pidió faltante: Limones");
    expect(f("corte_subido", { objeto: "2026-11-22", detalle: "$3,300" })).toBe("subió el corte del 22 nov ($3,300)");
    expect(f("corte_aprobado", { objeto: "2026-11-22" })).toBe("aprobó el corte del 22 nov");
    expect(f("corte_rechazado", { objeto: "2026-11-22", detalle: "falta firma" })).toBe("rechazó el corte del 22 nov: falta firma");
    expect(f("gasto_borrado", { objeto: "Hielo", detalle: "$350" })).toBe("borró el gasto: Hielo ($350)");
    expect(f("gasto", { objeto: "Hielo", detalle: "$350" })).toBe("registró gasto: Hielo ($350)");
    expect(f("pedido_agregado", { objeto: "Limones", detalle: "2 kg" })).toBe("agregó Limones al pedido (2 kg)");
    expect(f("pedido_agregado", { n: 12 })).toBe("agregó 12 productos al pedido");
    expect(f("tarea", { n: 6, area: "cocina" })).toBe("hizo 6 tareas de Cocina");
  });
  it("tipo desconocido", () => {
    expect(f("zzz")).toBe("hizo un cambio");
  });
});

describe("diaLocal", () => {
  it("corte a las 06:00: 00:30 del viernes sigue siendo jueves", () => {
    expect(diaLocal("2026-11-27T06:30:00.000Z", "America/Mexico_City")).toBe("2026-11-26");
  });
  it("después de las 06:00 ya es el día nuevo", () => {
    expect(diaLocal("2026-11-27T12:00:00.000Z", "America/Mexico_City")).toBe("2026-11-27");
  });
});

describe("limitesDia", () => {
  it("de 06:00 local a 06:00 local del día siguiente", () => {
    expect(limitesDia("2026-11-26", "America/Mexico_City")).toEqual(["2026-11-26T12:00:00.000Z", "2026-11-27T12:00:00.000Z"]);
  });
});

describe("hora", () => {
  it("medianoche sale 00:xx, no 24:xx", () => expect(hora("2026-11-23T06:05:00Z", "America/Mexico_City")).toBe("00:05"));
});
