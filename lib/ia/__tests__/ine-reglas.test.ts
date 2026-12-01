import { describe, expect, it } from "vitest";
import { avisoIne, SIN_AVISO } from "../ine-reglas";

const bien = { es_ine: true, lado: "frente", se_ve_completa: true, se_ve_firma: true, nota: "Bien" };

describe("avisoIne", () => {
  it("frente completo con firma: sin aviso", () => expect(avisoIne(bien, "frente")).toEqual({ ok: true, aviso: null }));
  it("vuelta completa: sin aviso aunque no se vea firma", () =>
    expect(avisoIne({ ...bien, lado: "vuelta", se_ve_firma: false }, "vuelta")).toEqual({ ok: true, aviso: null }));

  it.each([
    ["no es INE", { es_ine: false }, "frente", "No parece una INE"],
    ["no se sabe el lado", { lado: "no_se" }, "frente", "No se distingue de qué lado es"],
    ["subió la vuelta en el frente", { lado: "vuelta" }, "frente", "Parece la vuelta de la INE y aquí va el frente"],
    ["subió el frente en la vuelta", {}, "vuelta", "Parece el frente de la INE y aquí va la vuelta"],
    ["cortada", { se_ve_completa: false }, "frente", "No se ve la INE completa"],
    ["sin firma en el frente", { se_ve_firma: false }, "frente", "No se ve la firma: toma la foto de nuevo"],
  ] as const)("%s: aviso", (_, cambio, lado, texto) => {
    const r = avisoIne({ ...bien, ...cambio }, lado);
    expect(r.ok).toBe(false);
    expect(r.aviso).toContain(texto);
  });

  it("no muestra la nota del modelo", () =>
    expect(avisoIne({ ...bien, se_ve_firma: false, nota: "JUAN PEREZ" }, "frente").aviso).not.toContain("JUAN"));

  it.each([
    ["null", null],
    ["texto", "no es json"],
    ["objeto vacío", {}],
    ["lado inventado", { ...bien, lado: "atras" }],
    ["booleano como texto", { ...bien, es_ine: "true" }],
  ])("respuesta rara (%s): no estorba", (_, x) => expect(avisoIne(x, "frente")).toBe(SIN_AVISO));
});
