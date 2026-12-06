import { describe, expect, it } from "vitest";
import { aMensajes, conTeclado, saludoDeTaru, saludoPorHora, pendienteDeTaru, ultimoAbierto } from "../asistente";

// iPhone: un `fixed` se mide contra el layout viewport, que en pantalla se recorre hacia arriba `desplazado` px.
describe("conTeclado", () => {
  const H = 844; // innerHeight
  const enPantalla = (vista: number, desplazado: number) => {
    const t = conTeclado(H, vista, desplazado)!;
    return { arriba: t.top - desplazado, abajo: H - t.bottom - desplazado, finContenido: H - t.bottom - desplazado - t.relleno };
  };

  it("sin teclado (o solo barras del navegador) no cambia nada", () => {
    expect(conTeclado(H, 844, 0)).toBeNull();
    expect(conTeclado(H, 790, 0)).toBeNull();
  });

  it("cubre toda la pantalla y la caja termina justo arriba del teclado, aunque el iPhone recorra la página", () => {
    // 444 = el alto del teclado: el usuario arrastró hasta el fondo (captura de Alex, iOS 26). Sigue habiendo teclado.
    for (const desplazado of [0, 150, 300, 444]) {
      expect(enPantalla(400, desplazado)).toEqual({ arriba: 0, abajo: H, finContenido: 400 });
    }
  });
});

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

describe("aMensajes", () => {
  it("la tarjeta sale después de la respuesta a la que pertenece", () => {
    const accion = { texto: "¿Está bien?", estado: "pendiente" as const };
    expect(
      aMensajes([
        { id: "1", de: "andres", lineas: ["pon turno"] },
        { id: "2", de: "accion", lineas: ["propuesta"], accion },
        { id: "3", de: "asistente", lineas: ["Te dejé la propuesta"] },
      ]).map((m) => (m.tarjeta ? "tarjeta" : m.de)),
    ).toEqual(["yo", "bot", "tarjeta"]);
  });
  it("si llega Andrés antes que la respuesta, suelta la tarjeta ahí", () => {
    const accion = { texto: "x", estado: "pendiente" as const };
    expect(
      aMensajes([
        { id: "2", de: "accion", lineas: ["p"], accion },
        { id: "4", de: "andres", lineas: ["hola"] },
      ]).map((m) => (m.tarjeta ? "tarjeta" : m.de)),
    ).toEqual(["tarjeta", "yo"]);
  });

  it("pinta Andrés, el asistente y las tarjetas; omite los resultados sin tarjeta", () => {
    const accion = { texto: "¿Está bien?", estado: "hecha" as const };
    expect(
      aMensajes([
        { id: "1", de: "andres", lineas: ["hola", "qué tal"] },
        { id: "2", de: "asistente", lineas: ["Hola, Andrés."] },
        { id: "3", de: "accion", lineas: ["propuesta"], accion },
        { id: "4", de: "accion", lineas: ["Andrés confirmó: algo. Hecho."] },
      ]),
    ).toEqual([
      { de: "yo", texto: "hola\nqué tal" },
      { de: "bot", lineas: ["Hola, Andrés."] },
      { de: "bot", tarjeta: { id: "3", ...accion } },
    ]);
  });
});

describe("saludoDeTaru", () => {
  it("dice su nombre, el del dueño y el del restaurante, con un emoji", () => {
    const s = saludoDeTaru("Andrés", "Olaf Osteria");
    expect(s).toMatch(/^¡Hola, Andrés! 👋/);
    expect(s).toContain("Soy Taru, tu asistente en Olaf Osteria.");
    // Pedido de Alex: que diga que también hace tareas del sistema.
    expect(s).toContain("También hago tareas por ti");
  });
  it("sin nombre saluda igual", () => expect(saludoDeTaru(undefined, "Olaf")).toMatch(/^¡Hola! 👋/));
});

describe("saludoPorHora", () => {
  it("buenos días de 6 a 11, buenas tardes de 12 a 18 y buenas noches el resto", () => {
    expect([5, 6, 11, 12, 18, 19, 23, 0].map(saludoPorHora)).toEqual([
      "Buenas noches", "Buenos días", "Buenos días", "Buenas tardes", "Buenas tardes", "Buenas noches", "Buenas noches", "Buenas noches",
    ]);
  });
});

describe("pendienteDeTaru", () => {
  it("sin cortes pendientes no dice nada", () => {
    expect(pendienteDeTaru(0)).toBeNull();
    expect(pendienteDeTaru(-1)).toBeNull();
  });
  it("uno en singular, varios en plural", () => {
    expect(pendienteDeTaru(1)).toBe("Tienes 1 corte por aprobar");
    expect(pendienteDeTaru(2)).toBe("Tienes 2 cortes por aprobar");
  });
});
