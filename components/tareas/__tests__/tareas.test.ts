import { describe, expect, it } from "vitest";
import { dateEs } from "@/lib/format";
import { avance, avancesDe, estadoPersona, etiquetaArea, etiquetaDia, diaPermitido, moverEn, notaExtra, renglonHistorial, trabajanHoy } from "../tareas";
import type { DiaTareas, Movimiento, Persona } from "../types";

const hecha = { por: "Ana", a_las: "2026-11-17T15:05:00Z", foto: null };
const base: DiaTareas = { area: "sala", day: "2026-11-17", hoy: "2026-11-17", dueno: false, cabeza: false, gente: [], momentos: [], extras: [] };
const persona = (nombre: string, turno: Persona["turno"]): Persona => ({ staff_id: nombre, nombre, con_cuenta: true, turno, vino: null });

describe("avance", () => {
  it("cuenta tareas y extras", () => {
    const d: DiaTareas = {
      ...base,
      momentos: [{ momento: "apertura", tareas: [
        { id: "1", texto: "a", pide_foto: false, hecha },
        { id: "2", texto: "b", pide_foto: false, hecha: null },
      ] }],
      extras: [{ id: "e", texto: "x", para: "s", para_nombre: "Ana", de_nombre: "Luis", al_area: false, hecha: null }],
    };
    expect(avance(d)).toEqual({ hechas: 1, total: 3 });
  });
  it("sin tareas", () => expect(avance(base)).toEqual({ hechas: 0, total: 0 }));
});

describe("avancesDe", () => {
  it("una entrada por area cargada; las nulas no salen", () =>
    expect(avancesDe([{ ...base, area: "sala" }, null, { ...base, area: "loza" }])).toEqual({
      sala: { hechas: 0, total: 0 },
      loza: { hechas: 0, total: 0 },
    }));
});

describe("etiquetaArea", () => {
  it("con avance", () => expect(etiquetaArea("Sala", { hechas: 8, total: 18 })).toBe("Sala 8 de 18"));
  it("sin avance", () => expect(etiquetaArea("Sala")).toBe("Sala"));
});

describe("etiquetaDia", () => {
  it("hoy", () => expect(etiquetaDia({ day: "2026-11-17", hoy: "2026-11-17" })).toBe("Hoy"));
  it("otro dia lleva la fecha", () => expect(etiquetaDia({ day: "2026-11-16", hoy: "2026-11-17" })).toBe(dateEs("2026-11-16")));
});

describe("trabajanHoy", () => {
  const gente = [
    persona("Ana", { entra: "09:00", sale: "17:00", cierra: false }),
    persona("Beto", { entra: "17:00", sale: null, cierra: true }),
    persona("Caro", null),
  ];
  it("une con coma y marca quien cierra", () => expect(trabajanHoy({ ...base, gente })).toBe("Ana, Beto (cierra)"));
  it("soloCierre", () => expect(trabajanHoy({ ...base, gente }, true)).toBe("Beto (cierra)"));
  it("nadie", () => expect(trabajanHoy(base)).toBe(""));
});

describe("moverEn", () => {
  it("no se sale por arriba", () => expect(moverEn(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]));
  it("no se sale por abajo", () => expect(moverEn(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]));
  it("baja uno", () => expect(moverEn(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]));
  it("sube uno y no muta", () => {
    const l = ["a", "b", "c"];
    expect(moverEn(l, 2, -1)).toEqual(["a", "c", "b"]);
    expect(l).toEqual(["a", "b", "c"]);
  });
});

describe("estadoPersona", () => {
  it("descansa", () => expect(estadoPersona(persona("Ana", null))).toBe("Descansa ese día"));
  it("entra y sale", () => expect(estadoPersona(persona("Ana", { entra: "09:00", sale: "17:00", cierra: false }))).toBe("Trabaja 9:00 a 17:00"));
  it("cierra", () => expect(estadoPersona(persona("Ana", { entra: "09:00", sale: null, cierra: true }))).toBe("Trabaja 9:00, cierra"));
  it("sin cuenta gana", () => expect(estadoPersona({ ...persona("Ana", null), con_cuenta: false })).toBe("Sin cuenta"));
});

describe("renglonHistorial", () => {
  const tz = "America/Mexico_City";
  const m = (o: Partial<Movimiento>): Movimiento => ({ at: "2026-11-19T16:42:00Z", accion: "marco", texto: "Revisar tinacos", con_foto: false, quien: "Alma", de: null, a: null, ...o });
  it("marcó con foto", () => expect(renglonHistorial(m({ con_foto: true }), tz)).toBe("10:42 · Alma marcó «Revisar tinacos» con foto"));
  it("marcó sin foto", () => expect(renglonHistorial(m({}), tz)).toBe("10:42 · Alma marcó «Revisar tinacos»"));
  it("desmarcó con foto", () => expect(renglonHistorial(m({ accion: "desmarco", quien: "Diana", con_foto: true }), tz)).toBe("10:42 · Diana desmarcó «Revisar tinacos» (se borró la foto)"));
  it("desmarcó sin foto", () => expect(renglonHistorial(m({ accion: "desmarco", quien: "Diana" }), tz)).toBe("10:42 · Diana desmarcó «Revisar tinacos»"));
  it("pasó", () => expect(renglonHistorial(m({ accion: "paso", quien: "Cristian", texto: "Bajar sillas", de: "Kelly", a: "Jenny" }), tz)).toBe("10:42 · Cristian pasó «Bajar sillas» de Kelly a Jenny"));
  it("pasó con persona borrada", () => expect(renglonHistorial(m({ accion: "paso", quien: "Cristian", texto: "Bajar sillas", de: null, a: null }), tz)).toBe("10:42 · Cristian pasó «Bajar sillas» de alguien a alguien"));
});

describe("notaExtra", () => {
  const e = { para_nombre: "Edras", al_area: false, aviso: null as { enviado: string; visto: string | null } | null };
  it("nota de extra con aviso visto", () =>
    expect(notaExtra({ ...e, aviso: { enviado: "2026-11-17T12:00:00Z", visto: "2026-11-17T12:30:00Z" } }, "UTC")).toBe("Para Edras · Visto 12:30"));
  it("nota de extra sin ver", () => expect(notaExtra({ ...e, aviso: { enviado: "2026-11-17T12:00:00Z", visto: null } }, "UTC")).toBe("Para Edras · Sin ver todavía"));
  it("nota de extra sin aviso", () => expect(notaExtra(e, "UTC")).toBe("Para Edras"));
  it("nota de extra de toda el área", () => expect(notaExtra({ ...e, al_area: true }, "UTC")).toBe("Era de Edras"));
});

describe("diaPermitido", () => {
  it("día permitido al personal", () => {
    expect(diaPermitido("2026-11-17", "2026-11-17")).toBe("2026-11-17");
    expect(diaPermitido("2026-11-18", "2026-11-17")).toBe("2026-11-18");
    expect(diaPermitido("2026-11-16", "2026-11-17")).toBe("2026-11-17");
    expect(diaPermitido("2026-11-19", "2026-11-17")).toBe("2026-11-17");
  });
});
