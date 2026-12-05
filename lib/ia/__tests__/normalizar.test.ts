import { describe, expect, it } from "vitest";
import { facturaLeida, normalizarFactura, normalizarReservas } from "../normalizar";

describe("normalizarFactura", () => {
  it("limpia una fila completa", () => {
    expect(
      normalizarFactura([{ nombre: "  Malbec ", bodega: " Zuccardi ", tipo: "TINTO", uva: " Malbec ", cantidad: "6", costo: 350.5 }]),
    ).toEqual([{ nombre: "Malbec", bodega: "Zuccardi", tipo: "tinto", uva: "Malbec", cantidad: 6, costo: 350.5 }]);
  });
  it("tipo sin acentos y minúsculas; desconocido es null", () => {
    const t = (tipo: unknown) => normalizarFactura([{ nombre: "x", tipo }])[0].tipo;
    expect(t("Rosádo")).toBe("rosado");
    expect(t("Naranja")).toBe("naranja");
    expect(t("espumoso")).toBeNull();
    expect(t(5)).toBeNull();
  });
  it("vacíos y no numéricos van a null", () => {
    expect(normalizarFactura([{ nombre: "x", bodega: "  ", uva: "", cantidad: "abc", costo: undefined }])[0]).toEqual({
      nombre: "x", bodega: null, tipo: null, uva: null, cantidad: null, costo: null,
    });
  });
  // 4 dic, factura real: la IA leyó la clave del producto del proveedor como bodega y 7 vinos nacieron duplicados.
  it("una clave de producto no es bodega", () => {
    const b = (bodega: unknown) => normalizarFactura([{ nombre: "x", bodega }])[0].bodega;
    for (const clave of ["CORDE9", "RIVE14", "RONCADE14", "rive-21", "12345"]) expect(b(clave)).toBeNull();
    expect(b("Cordero San Giorgio")).toBe("Cordero San Giorgio");
    expect(b("Bodega 1870")).toBe("Bodega 1870"); // con espacios es un nombre, aunque traiga números
    expect(b("Zenato")).toBe("Zenato");
  });
  it("descarta filas sin nombre válido", () => {
    expect(normalizarFactura([null, "x", {}, { nombre: "  " }, { nombre: 3 }, { nombre: "ok" }])).toHaveLength(1);
  });

  // 4 dic, factura real de Wine Expert (folio 34463): el costo se guardó sin IEPS ni IVA (Exergia bajó de $690.00 a $470.22)
  // y Andrés lo corrigió a mano. Su costo es lo que paga por botella.
  describe("costo con IEPS e IVA", () => {
    const pie = { ieps: 1499.13, iva: 1145.01 };
    // [botellas, valor unitario, IEPS unitario]: los 8 renglones de la factura. Suman el subtotal, 5,657.12.
    const FACTURA: [number, number, number][] = [
      [2, 470.22, 124.61], // Exergia
      [3, 170.37, 45.15], // Pinot Grigio
      [3, 238.52, 63.21], // Trebbiano
      [3, 231.7, 61.4], // Pungirosa
      [4, 238.73, 63.26], // Montepulciano
      [3, 231.7, 61.4], // Negroamaro
      [1, 470.22, 124.61], // Tiamat
      [3, 224.89, 59.6], // Violante
    ];
    const BIEN = [690, 250, 350, 340, 350.31, 340, 690, 330];
    type Linea = { cantidad?: unknown; costo: unknown; ieps?: unknown };
    const costos = (filas: Linea[], p: object = pie) => normalizarFactura(filas.map((f) => ({ nombre: "x", ...f })), p).map((l) => l.costo);
    /** La factura real, con el IEPS de cada renglón pasado por `ieps`. */
    const factura = (ieps: (unitario: number, botellas: number) => unknown, p?: object) =>
      costos(FACTURA.map(([cantidad, costo, u]) => ({ cantidad, costo, ieps: ieps(u, cantidad) })), p);

    it("suma el IEPS del renglón y el IVA: da los precios redondos del proveedor", () => {
      expect(factura((u) => u)).toEqual(BIEN);
    });
    it("sin IEPS por renglón (o en 0), reparte el del pie de la factura", () => {
      for (const nada of [undefined, null, 0]) expect(factura(() => nada)).toEqual(BIEN);
    });
    it("un IEPS mal leído se cambia por el del pie", () => {
      expect(factura((u, n) => u * n)).toEqual(BIEN); // el de todas las botellas del renglón (con 2 da 0.53; con 3, 0.795)
      expect(factura(() => 26.5)).toEqual(BIEN); // el porcentaje en vez de pesos
      expect(factura(() => -5)).toEqual(BIEN);
    });
    it("pie con flete en el subtotal, o una cantidad mal leída: la tasa del pie sigue siendo 26.5 %", () => {
      // Flete de $300 dentro del subtotal: manda la suma de los vinos.
      expect(factura(() => null, { subtotal: 5957.12, ...pie })).toEqual(BIEN);
      // 5 dic, foto de lado: la IA leyó 1 botella de Negroamaro en vez de 3 y la suma ya no da; manda el subtotal impreso.
      const malLeida = FACTURA.map(([cantidad, costo], i) => ({ cantidad: i === 5 ? 1 : cantidad, costo }));
      expect(costos(malLeida, { subtotal: 5657.12, ...pie })).toEqual(BIEN);
      expect(costos(malLeida)[0]).not.toBe(690); // sin el subtotal no hay cómo saberlo
    });
    it("la foto no trae el pie: el IEPS del renglón basta para saber que el IVA va aparte", () => {
      expect(factura((u) => u, {})).toEqual(BIEN);
    });
    it("un centavo de más por el redondeo de la factura se ajusta al peso", () => {
      // Precio de $850.00: la factura imprime 579.26 + 153.50 y la cuenta da 850.01, que subiría $5 el precio de carta.
      expect(costos([{ cantidad: 1, costo: 579.26, ieps: 153.5 }], {})).toEqual([850]);
    });
    it("vino de más de 14° (30 %) y destilado solo en la factura (53 %, por el pie)", () => {
      expect(costos([{ cantidad: 1, costo: 1000, ieps: 300 }], {})).toEqual([1508]);
      expect(costos([{ cantidad: 2, costo: 100, ieps: 53 }], { ieps: 106, iva: 48.96 })).toEqual([177.48]);
    });
    it("sin impuestos aparte, el costo queda como viene", () => {
      expect(costos([{ cantidad: 6, costo: 349.99 }], {})).toEqual([349.99]);
      expect(costos([{ cantidad: 6, costo: 690 }], { ieps: null, iva: 0 })).toEqual([690]);
      expect(normalizarFactura([{ nombre: "x", costo: 690 }])[0].costo).toBe(690);
    });
    it("solo IVA aparte (factura sin IEPS)", () => {
      expect(costos([{ cantidad: 1, costo: 100 }], { iva: 16 })).toEqual([116]);
    });
    it("sin costo sigue en null y el de $0 (bonificación) en 0", () => {
      expect(costos([{ cantidad: 1, costo: null, ieps: 10 }, { cantidad: 1, costo: 0, ieps: 0 }])).toEqual([null, 0]);
    });
  });
});

describe("facturaLeida", () => {
  it("regresa los renglones con su costo, el total y cuánto girar la foto", () => {
    const r = facturaLeida({ lineas: [{ nombre: "Exergia", cantidad: 2, costo: 470.22, ieps: 124.61 }], subtotal: 940.44, ieps_total: 249.22, iva: 190.35, total: 1380.01, arriba: "derecha" });
    expect(r).toEqual({ lineas: [{ nombre: "Exergia", bodega: null, tipo: null, uva: null, cantidad: 2, costo: 690 }], total: 1380.01, giro: 270 });
  });
  // "derecha" = la parte de arriba del texto apunta al borde derecho: la hoja está girada 90° y se endereza con 270°.
  it("giro: derecha 270, abajo 180, izquierda 90; arriba o un dato raro, 0", () => {
    const g = (arriba: unknown) => facturaLeida({ lineas: [], arriba }).giro;
    expect([g("derecha"), g("abajo"), g("izquierda")]).toEqual([270, 180, 90]);
    for (const x of ["arriba", undefined, null, "toString", "constructor", 90]) expect(g(x)).toBe(0);
  });
  it("un total que no es un número mayor que 0 queda en null", () => {
    for (const total of [undefined, null, 0, -5, "abc"]) expect(facturaLeida({ lineas: [], total }).total).toBeNull();
    expect(facturaLeida({ lineas: [], total: "8301.26" }).total).toBe(8301.26);
  });
});

describe("normalizarReservas", () => {
  it("limpia una fila", () => {
    expect(normalizarReservas([{ hora: " 19:30 ", nombre: " Ana ", personas: "4" }])).toEqual([
      { hora: "19:30", nombre: "Ana", personas: 4 },
    ]);
  });
  it("personas se redondea a entero y debe ser mayor que 0", () => {
    const r = normalizarReservas([{ nombre: "A", personas: 3.6 }, { nombre: "B", personas: 0 }, { nombre: "C", personas: -2 }]);
    expect(r.map((x) => x.personas)).toEqual([4, null, null]);
  });
  it("hora vacía y personas inválidas son null", () => {
    expect(normalizarReservas([{ hora: " ", nombre: "Bo", personas: "x" }])).toEqual([{ hora: null, nombre: "Bo", personas: null }]);
  });
  it("descarta filas sin nombre", () => {
    expect(normalizarReservas([null, {}, { nombre: "" }, { nombre: "Ok" }])).toHaveLength(1);
  });
});
