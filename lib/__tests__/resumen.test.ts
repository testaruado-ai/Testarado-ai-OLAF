import { describe, expect, it } from "vitest";
import { faltaEntrada, pedidoAtrasado, porRevisar, semanaFrases, tareasDeArea, vaBien, type Resumen } from "../resumen-reglas";

const base = (o: Partial<Resumen> = {}): Resumen => ({
  dia: "2026-11-22",
  abierto: true,
  despuesDelCierre: true,
  venta: { total: 1000, pasada: null },
  corte: { estado: "aprobado", por: "Ana", hora: "23:10", total: 1000 },
  gastos: { n: 0, total: 0 },
  llegadas: [],
  tareas: [],
  faltantes: { reportados: 0, aprobados: 0, resueltos: 0, porAprobar: 0 },
  barra: { contados: 0 },
  vinos: { recibidas: 0, nuevos: 0, quitados: 0, pedidosConFaltantes: 0 },
  cambios: [],
  descuentos: [],
  ...o,
});

describe("porRevisar", () => {
  it("todo bien → vacío", () => expect(porRevisar(base())).toEqual([]));
  it("día cerrado sin datos → vacío", () =>
    expect(porRevisar(base({ abierto: false, venta: null, corte: null }))).toEqual([]));
  it("sin corte después del cierre", () =>
    expect(porRevisar(base({ corte: null }))).toEqual(["Falta el corte del día."]));
  it("sin corte antes del cierre → nada", () =>
    expect(porRevisar(base({ corte: null, despuesDelCierre: false }))).toEqual([]));
  it("corte pendiente", () =>
    expect(porRevisar(base({ corte: { estado: "pendiente", por: null, hora: null, total: 1 } }))).toEqual(["El corte está pendiente de aprobar."]));
  it("corte rechazado", () =>
    expect(porRevisar(base({ corte: { estado: "rechazado", por: null, hora: null, total: 1 } }))).toEqual(["El corte fue rechazado."]));
  it("sin entrada y tarde", () =>
    expect(porRevisar(base({ llegadas: [
      { nombre: "Luis", entrada: null, sinEntrada: true, tarde: false, salida: null },
      { nombre: "Eva", entrada: "18:40", sinEntrada: false, tarde: true, salida: null },
      { nombre: "Ok", entrada: "18:00", sinEntrada: false, tarde: false, salida: "23:00" },
    ] }))).toEqual(["Luis no marcó entrada.", "Eva llegó tarde (18:40)."]));
  it("tareas sin hacer por área", () =>
    expect(porRevisar(base({ tareas: [
      { area: "cocina", hechas: 2, total: 5, faltan: ["a"] },
      { area: "barra", hechas: 3, total: 3, faltan: [] },
    ] }))).toEqual(["Cocina: faltan 3 tareas."]));
  it("faltantes por aprobar", () =>
    expect(porRevisar(base({ faltantes: { reportados: 2, aprobados: 0, resueltos: 0, porAprobar: 2 } }))).toEqual(["2 faltantes por aprobar."]));
  it("vinos sin llegar", () =>
    expect(porRevisar(base({ vinos: { recibidas: 0, nuevos: 0, quitados: 0, pedidosConFaltantes: 1 } }))).toEqual(["1 pedido de vino con botellas sin llegar."]));
  it("sin entrada pero aún no es hora → nada", () =>
    expect(porRevisar(base({ llegadas: [{ nombre: "Luis", entrada: null, sinEntrada: false, tarde: false, salida: null }] }))).toEqual([]));
  it("singulares y plurales", () => {
    expect(porRevisar(base({
      tareas: [{ area: "sala", hechas: 1, total: 2, faltan: ["x"] }],
      faltantes: { reportados: 1, aprobados: 0, resueltos: 0, porAprobar: 1 },
    }))).toEqual(["Sala: falta 1 tarea.", "1 faltante por aprobar."]);
    expect(porRevisar(base({ vinos: { recibidas: 0, nuevos: 0, quitados: 0, pedidosConFaltantes: 2 } }))).toEqual(["2 pedidos de vino con botellas sin llegar."]);
  });
  it("día cerrado no marca tareas", () =>
    expect(porRevisar(base({ abierto: false, tareas: [{ area: "sala", hechas: 0, total: 2, faltan: [] }] }))).toEqual([]));
});

const llega = (nombre: string, entrada: string | null, o: { tarde?: boolean; sinEntrada?: boolean } = {}) =>
  ({ nombre, entrada, sinEntrada: !!o.sinEntrada, tarde: !!o.tarde, salida: null });
const fal = (resueltos: number, porAprobar = 0) => ({ reportados: 0, aprobados: 0, resueltos, porAprobar });
const vin = (recibidas: number) => ({ recibidas, nuevos: 0, quitados: 0, pedidosConFaltantes: 0 });

describe("vaBien", () => {
  it("todo lo que va bien, en orden y en plural", () =>
    expect(vaBien(base({
      venta: { total: 1120, pasada: 1000 },
      llegadas: [llega("Ana", "18:00"), llega("Eva", "18:05")],
      tareas: [
        { area: "cocina", hechas: 5, total: 5, faltan: [] },
        { area: "loza", hechas: 1, total: 1, faltan: [] },
        { area: "sala", hechas: 1, total: 2, faltan: ["x"] },
      ],
      faltantes: fal(3),
      barra: { contados: 45 },
      vinos: vin(6),
    }))).toEqual([
      "Venta 12% arriba del mismo día de la semana pasada.",
      "Corte aprobado.",
      "Todos llegaron a tiempo.",
      "Cocina terminó sus 5 tareas.",
      "Loza terminó su tarea.",
      "3 faltantes resueltos.",
      "Llegaron 6 botellas de vino.",
      "Se contaron 45 productos de barra.",
    ]));
  it("singulares", () =>
    expect(vaBien(base({ corte: null, faltantes: fal(1), vinos: vin(1), barra: { contados: 1 } }))).toEqual([
      "1 faltante resuelto.",
      "Llegó 1 botella de vino.",
      "Se contó 1 producto de barra.",
    ]));
  it("nada que contar → vacío", () => expect(vaBien(base({ corte: null }))).toEqual([]));
  it.each([
    ["abajo", { total: 900, pasada: 1000 }],
    ["igual", { total: 1000, pasada: 1000 }],
    ["pasada en 0", { total: 1000, pasada: 0 }],
    ["sin semana pasada", { total: 1000, pasada: null }],
    ["sube menos de 0.5%", { total: 1004, pasada: 1000 }],
  ])("venta %s → no la dice", (_, venta) => expect(vaBien(base({ corte: null, venta }))).toEqual([]));
  it.each([
    ["alguien tarde", [llega("Ana", "18:00"), llega("Eva", "18:40", { tarde: true })]],
    ["alguien sin entrada", [llega("Ana", "18:00"), llega("Luis", null, { sinEntrada: true })]],
    ["alguien aún no llega", [llega("Ana", "18:00"), llega("Luis", null)]],
  ])("%s → no dice 'Todos llegaron a tiempo.'", (_, llegadas) => expect(vaBien(base({ corte: null, llegadas }))).toEqual([]));
  it("una sola persona a tiempo → \"Llegó a tiempo.\"", () =>
    expect(vaBien(base({ corte: null, llegadas: [llega("Ana", "18:00")] }))).toEqual(["Llegó a tiempo."]));
  it("corte pendiente o rechazado → no dice 'Corte aprobado.'", () => {
    expect(vaBien(base({ corte: { estado: "pendiente", por: null, hora: null, total: 1 } }))).toEqual([]);
    expect(vaBien(base({ corte: { estado: "rechazado", por: null, hora: null, total: 1 } }))).toEqual([]);
  });
});

describe("semanaFrases", () => {
  it("3 días: 1 sin corte, 2 tardes, tareas 17/20", () => {
    const tarde = llega("Eva", "18:40", { tarde: true });
    const rs = [
      base({ dia: "2026-11-18", corte: null, llegadas: [tarde], tareas: [{ area: "cocina", hechas: 5, total: 7, faltan: [] }] }),
      base({ dia: "2026-11-19", llegadas: [tarde], tareas: [{ area: "cocina", hechas: 6, total: 7, faltan: [] }] }),
      base({ dia: "2026-11-20", tareas: [{ area: "cocina", hechas: 6, total: 6, faltan: [] }] }),
    ];
    expect(semanaFrases(rs, { actual: 3000, anterior: null })).toEqual({
      revisar: ["Faltó el corte 1 día.", "2 llegadas tarde.", "Tareas: 85% hechas."],
      bien: [],
    });
  });
  it("plurales, faltantes por aprobar del último día y lo que va bien", () => {
    const rechazado = { estado: "rechazado" as const, por: null, hora: null, total: 1 };
    const ana = llega("Ana", "18:00");
    const luis = llega("Luis", null, { sinEntrada: true });
    const rs = [
      base({ corte: null, llegadas: [ana, luis], faltantes: fal(2, 5), vinos: vin(1) }),
      base({ corte: null, llegadas: [ana, luis] }),
      base({ corte: rechazado, llegadas: [ana], faltantes: fal(1, 3), vinos: vin(5), tareas: [{ area: "sala", hechas: 2, total: 2, faltan: [] }] }),
      base({ corte: rechazado, faltantes: fal(0, 3) }),
    ];
    expect(semanaFrases(rs, { actual: 1120, anterior: 1000 })).toEqual({
      revisar: ["Faltó el corte 2 días.", "2 cortes rechazados.", "2 veces sin marcar entrada.", "3 faltantes por aprobar."],
      bien: ["Venta 12% arriba de la semana anterior.", "Todas las tareas hechas.", "3 faltantes resueltos.", "Llegaron 6 botellas de vino.", "Nadie llegó tarde."],
    });
  });
  it("singulares", () =>
    expect(semanaFrases(
      [base({
        corte: { estado: "rechazado", por: null, hora: null, total: 1 },
        llegadas: [llega("Eva", "18:40", { tarde: true }), llega("Luis", null, { sinEntrada: true })],
        faltantes: fal(1, 1),
        vinos: vin(1),
      })],
      { actual: 900, anterior: 1000 },
    )).toEqual({
      revisar: ["1 corte rechazado.", "1 llegada tarde.", "1 vez sin marcar entrada.", "1 faltante por aprobar."],
      bien: ["1 faltante resuelto.", "Llegó 1 botella de vino."],
    }));
  it("199 de 200 tareas no llega a 100%", () =>
    expect(semanaFrases([base({ tareas: [{ area: "sala", hechas: 199, total: 200, faltan: [] }] })], { actual: 0, anterior: null }).revisar)
      .toEqual(["Tareas: 99% hechas."]));
  it("29 de 100 tareas → 29% (sin error de punto flotante)", () =>
    expect(semanaFrases([base({ tareas: [{ area: "sala", hechas: 29, total: 100, faltan: [] }] })], { actual: 0, anterior: null }).revisar)
      .toEqual(["Tareas: 29% hechas."]));
  it("sin días → nada", () => expect(semanaFrases([], { actual: 0, anterior: null })).toEqual({ revisar: [], bien: [] }));
});

describe("faltaEntrada", () => {
  it("antes del turno → false", () => expect(faltaEntrada("2026-11-22", "2026-11-22", "12:00", "18:00:00", 25)).toBe(false));
  it("dentro de la tolerancia → false", () => expect(faltaEntrada("2026-11-22", "2026-11-22", "18:24", "18:00:00", 25)).toBe(false));
  it("después de turno + tolerancia → true", () => expect(faltaEntrada("2026-11-22", "2026-11-22", "18:25", "18:00:00", 25)).toBe(true));
  it("pasada la medianoche cuenta como noche del mismo día laboral → true", () => expect(faltaEntrada("2026-11-26", "2026-11-26", "00:30", "18:00", 10)).toBe(true));
  it("17:00 con turno 18:00 → false", () => expect(faltaEntrada("2026-11-26", "2026-11-26", "17:00", "18:00", 10)).toBe(false));
  it("turno de madrugada (00:15) ya pasó a las 00:20 → true", () => expect(faltaEntrada("2026-11-26", "2026-11-26", "00:20", "00:15", 0)).toBe(true));
  it("turno de madrugada (00:15) a las 23:50 aún no → false", () => expect(faltaEntrada("2026-11-26", "2026-11-26", "23:50", "00:15", 0)).toBe(false));
  it("día pasado → true", () => expect(faltaEntrada("2026-11-21", "2026-11-22", "08:00", "18:00:00", 25)).toBe(true));
});

describe("pedidoAtrasado", () => {
  it("hace 2 días → false", () => expect(pedidoAtrasado("2026-11-20", "2026-11-22")).toBe(false));
  it("hace 3 días → true", () => expect(pedidoAtrasado("2026-11-19", "2026-11-22")).toBe(true));
});

describe("tareasDeArea", () => {
  it("cuenta hechas y pendientes", () =>
    expect(tareasDeArea("sala", { momentos: [
      { momento: "apertura", tareas: [{ id: "1", texto: "Barrer", hecha: { por: "A", a_las: "x", foto: null } }] },
      { momento: "cierre", tareas: [{ id: "2", texto: "Trapear", hecha: null }] },
    ] })).toEqual({ area: "sala", hechas: 1, total: 2, faltan: ["Trapear"] }));
  it("sin tareas → null", () => expect(tareasDeArea("sala", { momentos: [] })).toBeNull());
  it("formato raro → null", () => {
    expect(tareasDeArea("sala", null)).toBeNull();
    expect(tareasDeArea("sala", { momentos: "x" })).toBeNull();
  });
});
