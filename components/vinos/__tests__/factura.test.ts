import { expect, test } from "vitest";
import { normalizarFactura } from "@/lib/ia/normalizar";
import type { LineaFactura } from "@/lib/ia/tipos";
import type { Wine } from "../types";
import { agrupar, cuadre, cuando, emparejar, resumen, listo, normalizar, type Renglon } from "../factura";

const L = (o: Partial<LineaFactura>): LineaFactura => ({ nombre: "Malbec", bodega: "Zuccardi", tipo: "tinto", uva: null, cantidad: 6, costo: 300, ...o });
const W = { id: "w1", name: "Malbec", winery: "Zuccardi", stock: 2 } as Wine;

test("normalizar quita acentos, mayúsculas y espacios dobles", () => {
  expect(normalizar("  Rosé  Reserva ")).toBe("rose reserva");
});

test("emparejar por nombre y bodega normalizados", () => {
  expect(emparejar([L({ nombre: " MALBEC ", bodega: "zuccardí" })], [W])[0].existente).toBe(W);
  expect(emparejar([L({ bodega: null })], [W])[0].existente).toBe(W);
  expect(emparejar([L({ nombre: "Syrah" })], [W])[0].existente).toBeNull();
  expect(emparejar([L({ bodega: "Otra" })], [W])[0].existente).toBeNull();
});

test("listo exige nombre, cantidad entera > 0 y costo >= 0", () => {
  const r = (o: Partial<LineaFactura>): Renglon => ({ ...L(o), incluir: true, existente: null });
  expect(listo(r({}))).toBe(true);
  expect(listo(r({ costo: 0 }))).toBe(true);
  for (const cantidad of [null, 0, 1.5]) expect(listo(r({ cantidad }))).toBe(false);
  expect(listo(r({ costo: -1 }))).toBe(false);
  expect(listo(r({ costo: null }))).toBe(false);
  expect(listo(r({ nombre: " " }))).toBe(false);
});

test("emparejar: existente sin bodega empareja con línea que trae bodega", () => {
  expect(emparejar([L({})], [{ ...W, winery: null } as Wine])[0].existente?.id).toBe("w1");
});

test("listo rechaza valores no finitos", () => {
  const r = (o: Partial<LineaFactura>): Renglon => ({ ...L(o), incluir: true, existente: null });
  expect(listo(r({ costo: 1e999 }))).toBe(false);
  expect(listo(r({ cantidad: 1e999 }))).toBe(false);
});

test("agrupar junta repetidos: suma cantidades, gana el último costo, ignora los no incluidos", () => {
  const R = (o: Partial<Renglon>): Renglon => ({ ...L({}), incluir: true, existente: null, ...o });
  const g = agrupar([
    R({ existente: W, cantidad: 2, costo: 100 }),
    R({ nombre: "Otro", cantidad: 1 }),
    R({ existente: W, cantidad: 3, costo: 120 }),
    R({ nombre: " OTRO ", bodega: "zuccardí", cantidad: 4 }),
    R({ nombre: "Fuera", incluir: false }),
  ]);
  expect(g.map((x) => x.idx)).toEqual([[0, 2], [1, 3]]);
  expect(g[0].r.cantidad).toBe(5);
  expect(g[0].r.costo).toBe(120);
  expect(g[1].r.cantidad).toBe(5);
});

test("agrupar: un renglón en $0 (bonificación) no borra el costo del mismo vino", () => {
  const R = (o: Partial<Renglon>): Renglon => ({ ...L({}), incluir: true, existente: null, ...o });
  const g = agrupar([R({ existente: W, cantidad: 12, costo: 300 }), R({ existente: W, cantidad: 1, costo: 0 })]);
  expect(g[0].r.cantidad).toBe(13);
  expect(g[0].r.costo).toBe(300);
  expect(agrupar([R({ existente: W, cantidad: 1, costo: 0 }), R({ existente: W, cantidad: 12, costo: 300 })])[0].r.costo).toBe(300);
});

test("emparejar: el existente puede ser el inicio del nombre leído, en palabras completas; gana el más largo", () => {
  const A = { ...W, id: "a", name: "Amarone", winery: "Zenato" } as Wine;
  const B = { ...W, id: "b", name: "Amarone della Valpolicella", winery: "Zenato" } as Wine;
  const leido = L({ nombre: "Amarone della Valpolicella Classico", bodega: "Zenato" });
  expect(emparejar([leido], [A])[0].existente).toBe(A);
  expect(emparejar([leido], [A, B])[0].existente).toBe(B);
  expect(emparejar([L({ nombre: "Amaroneto", bodega: "Zenato" })], [A])[0].existente).toBeNull();
  expect(emparejar([L({ nombre: "Amarone della", bodega: "Otra" })], [A])[0].existente).toBeNull();
});

test("cuando: el aviso de factura repetida dice hoy o el día de la semana", () => {
  const tz = "America/Mexico_City";
  const ahora = new Date("2026-12-04T22:00:00Z"); // viernes 16:00 en CDMX
  expect(cuando("2026-12-04T20:28:51Z", ahora, tz)).toBe("hoy a las 14:28");
  expect(cuando("2026-12-03T02:05:00Z", ahora, tz)).toBe("el miércoles a las 20:05");
});

test("resumen en singular y plural", () => {
  expect(resumen(2, 1)).toBe("Se agregaron 2 vinos y se actualizó 1.");
  expect(resumen(1, 3)).toBe("Se agregó 1 vino y se actualizaron 3.");
  expect(resumen(0, 0)).toBe("Se agregaron 0 vinos y se actualizaron 0.");
  expect(resumen(0, 2, 1)).toBe("Se agregaron 0 vinos y se actualizaron 2. 1 renglón del pedido quedó recibido.");
  expect(resumen(1, 2, 3)).toBe("Se agregó 1 vino y se actualizaron 2. 3 renglones del pedido quedaron recibidos.");
});

// 4 dic, factura real que subió Cristian: se duplicaron vinos que ya estaban en el catálogo.
test("emparejar: la denominación (DOC, DOCG, IGT) y la puntuación no hacen un vino nuevo", () => {
  const cat = [
    { ...W, id: "m", name: "Montepulciano d'Abruzzo", winery: "Fattoria La Valentina" },
    { ...W, id: "e", name: "Exergia", winery: "Cordero San Giorgio" },
    { ...W, id: "p", name: "Pinot Grigio", winery: "Castello di Roncade" },
    { ...W, id: "pc", name: "Pinot Grigio Cordero", winery: "Cordero San Giorgio" },
  ] as Wine[];
  const id = (nombre: string, bodega: string | null = null) => emparejar([L({ nombre, bodega })], cat)[0].existente?.id ?? null;
  // La factura lo escribe sin apóstrofo: antes no emparejaba y nació "MONTEPULCIANO D ABRUZZO DOC".
  expect(id("MONTEPULCIANO D ABRUZZO DOC")).toBe("m");
  expect(id("MONTEPULCIANO D'ABRUZZO DOC")).toBe("m");
  expect(id("EXERGIA DOCG")).toBe("e");
  expect(id("PINOT GRIGIO DOC")).toBe("p");
  // La bodega se escribe de varias formas: basta con que una contenga a la otra en palabras completas.
  expect(id("PINOT GRIGIO DOC", "Roncade")).toBe("p");
  expect(id("EXERGIA DOCG", "Cordero")).toBe("e");
  // Otra bodega de verdad sigue siendo otro vino.
  expect(id("EXERGIA DOCG", "Zenato")).toBeNull();
  expect(id("EXERGIA DOCG", "Corde")).toBeNull(); // un pedazo de palabra no basta
  expect(id("Exergiando")).toBeNull();
});

// Los 8 renglones de esa factura, tal como los leyó la IA la segunda vez (con la clave del producto como bodega), contra el catálogo real.
test("la factura del 4 dic ya no crea ningún vino nuevo", () => {
  const cat = [
    ["Exergia", "Cordero San Giorgio"], ["Pinot Grigio", "Castello di Roncade"], ["Pinot Grigio Cordero", "Cordero San Giorgio"],
    ["Trebbiano d'Abruzzo", "Fattoria La Valentina"], ["Pungirosa", "Cantine Rivera"], ["Negroamaro", "Cantine Rivera"],
    ["Tiamat", "Cordero San Giorgio"], ["Violante", "Cantine Rivera"], ["Montepulciano d'Abruzzo", "Fattoria La Valentina"],
  ].map(([name, winery]) => ({ ...W, id: name, name, winery })) as Wine[];
  const leidas = normalizarFactura([
    { nombre: "EXERGIA DOCG", bodega: "CORDE9" }, { nombre: "PINOT GRIGIO DOC", bodega: "RONCADE14" },
    { nombre: "TREBBIANO D'ABRUZZO DOC", bodega: null }, { nombre: "PUNGIROSA DOCG", bodega: "RIVE21" },
    { nombre: "NEGROAMARO IGT", bodega: null }, { nombre: "TIAMAT DOC", bodega: "CORDE10" },
    { nombre: "VIOLANTE DOC", bodega: "RIVE14" }, { nombre: "MONTEPULCIANO D ABRUZZO DOC", bodega: null },
  ]);
  expect(emparejar(leidas, cat).map((r) => r.existente?.name ?? "NUEVO")).toEqual([
    "Exergia", "Pinot Grigio", "Trebbiano d'Abruzzo", "Pungirosa", "Negroamaro", "Tiamat", "Violante", "Montepulciano d'Abruzzo",
  ]);
});


test("cuadre: compara la suma de los renglones incluidos con el total de la factura", () => {
  const r = (o: Partial<Renglon>): Renglon => ({ ...L({}), incluir: true, existente: null, ...o });
  const rs = [r({ cantidad: 2, costo: 690 }), r({ cantidad: 3, costo: 250 })]; // 2,130
  expect(cuadre(rs, 2130.02)).toEqual({ suma: 2130, cuadra: true }); // centavos de redondeo
  expect(cuadre(rs, 2430)).toEqual({ suma: 2130, cuadra: false }); // flete, o una cantidad mal leída
  // Los no incluidos y los incompletos no suman.
  expect(cuadre([...rs, r({ incluir: false, cantidad: 9, costo: 999 }), r({ costo: null })], 2130)).toEqual({ suma: 2130, cuadra: true });
  expect(cuadre([r({ cantidad: 100, costo: 999.5 })], 100000)?.cuadra).toBe(true); // en facturas grandes tolera una milésima
  expect(cuadre(rs, 2133)?.cuadra).toBe(false); // $3 ya no es redondeo
  expect(cuadre([r({ cantidad: 6, costo: 300 }), r({ cantidad: 6, costo: 0 })], 1800)?.cuadra).toBe(true); // un renglón en $0 (bonificación) no descuadra
  expect(cuadre(rs, null)).toBeNull(); // la factura no trae total
});
