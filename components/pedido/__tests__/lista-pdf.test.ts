// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it, test } from "vitest";
import { filasDesdeIA, matchRows, parseLista, parseQty, toPdfItems, type PdfItem } from "../lista-pdf";
import type { Area, Product } from "../types";

const it_ = (str: string, x: number, y: number, w = 40): PdfItem => ({ str, x, y, w });

test("toPdfItems: toma x,y del transform y descarta vacios", () => {
  expect(toPdfItems([{ str: "a", transform: [1, 0, 0, 1, 72, 700], width: 5 }, { str: "", transform: [1, 0, 0, 1, 1, 1], width: 0 }])).toEqual([
    { str: "a", x: 72, y: 700, w: 5 },
  ]);
});

test("parseQty", () => {
  expect(parseQty("1 kg")).toEqual({ qty: 1, unit: "kg", unsure: false });
  expect(parseQty("500 gr")).toEqual({ qty: 500, unit: "g", unsure: false });
  expect(parseQty("2 lts")).toEqual({ qty: 2, unit: "L", unsure: false });
  expect(parseQty("1 1/2 kg")).toEqual({ qty: 1.5, unit: "kg", unsure: false });
  expect(parseQty("1,5 kg")).toEqual({ qty: 1.5, unit: "kg", unsure: false });
  expect(parseQty("500 g")).toEqual({ qty: 500, unit: "g", unsure: false });
  expect(parseQty("2 l")).toEqual({ qty: 2, unit: "L", unsure: false });
  expect(parseQty("1 o")).toEqual({ qty: 1, unit: null, unsure: false });
  expect(parseQty("2 paq tamaño mediano")).toEqual({ qty: 2, unit: "paq tamaño mediano", unsure: false });
  expect(parseQty("un domo")).toEqual({ qty: 1, unit: null, unsure: true });
});

const header = (y: number): PdfItem[] => [it_("PRODUCTO", 76, y), it_("CANTIDAD", 310, y)];

describe("parseLista", () => {
  it("une continuaciones, ignora '-' y no pega un producto sin cantidad", () => {
    const page = [
      it_("Insumos", 72, 740),
      it_("Requisición:", 72, 720),
      it_("ALMACÉN", 72, 700),
      ...header(680),
      it_("Spaghetti", 76, 660),
      it_("-", 310, 660),
      it_("Pimiento morron", 76, 640),
      it_("1 bolsa", 310, 640),
      it_("bolsa de 2,85 kg", 76, 628),
      it_("Romero", 76, 608),
    ];
    expect(parseLista([page])).toEqual([{ section: "ALMACÉN", name: "Pimiento morron bolsa de 2,85 kg", qtyText: "1 bolsa" }]);
  });

  it("pega ligaduras sin espacio y recuerda columnas y seccion en la hoja 2", () => {
    const p1 = [it_("Requisición:", 72, 720), it_("Secos", 72, 700), ...header(680), it_("Arroz", 76, 660), it_("1 kg", 310, 660)];
    const p2 = [it_("Coli", 76, 700, 19), it_("fl", 95, 700, 6), it_("or", 101, 700), it_("2 kg", 310, 700)];
    expect(parseLista([p1, p2])).toEqual([
      { section: "Secos", name: "Arroz", qtyText: "1 kg" },
      { section: "Secos", name: "Coliflor", qtyText: "2 kg" },
    ]);
  });

  it("sin encabezado devuelve null; limpieza no tiene seccion", () => {
    expect(parseLista([[it_("Hola", 72, 700)]])).toBeNull();
    const p = [it_("Requisición:", 72, 720), ...header(700), it_("Cloro", 76, 680), it_("2 pz", 310, 680)];
    expect(parseLista([p])).toEqual([{ section: null, name: "Cloro", qtyText: "2 pz" }]);
  });
});

const prod = (id: string, section: string | null, name: string): Product => ({ id, area: "cocina", section, name, unit: "pz", sort: 0, supplier_id: null });

test("matchRows: gana la misma seccion, un producto una vez, sin parecido -> null", () => {
  const catalog = [prod("s", "Secos", "Romero"), prod("v", "Verduras", "Romero")];
  const m = matchRows(
    [
      { section: "Verduras", name: "Romero", qtyText: "2 kg" },
      { section: null, name: "Producto inventado xyz", qtyText: "1" },
    ],
    catalog,
  );
  expect(m[0].product?.id).toBe("v");
  expect(m[0]).toMatchObject({ qty: 2, unit: "kg" });
  expect(m[1].product).toBeNull();
  expect(m[1].unit).toBe("");
  const dup = matchRows(
    [
      { section: "Secos", name: "Romero", qtyText: "1" },
      { section: "Secos", name: "Romero", qtyText: "1" },
    ],
    catalog,
  );
  expect(dup.map((x) => x.product?.id).sort()).toEqual(["s", "v"]);
  expect(matchRows([{ section: "Lácteos", name: "Queso", qtyText: "1" }], [prod("l", "Lácteos y charcutería", "Queso")])[0].product?.id).toBe("l");
});

test("matchRows: no cae en un producto parecido pero distinto", () => {
  const row = (name: string) => [{ section: null, name, qtyText: "1" }];
  expect(matchRows(row("Vino rosado “Viña Maipo”"), [prod("t", "Almacén", "Vino tinto “Viña Maipo”")])[0].product).toBeNull();
  const tazon = [prod("a", null, "Tazón plástico de 1/2 L"), prod("b", null, "Tazón plástico de 1/4 L")];
  expect(matchRows(row("Tazón plástico de 1 L"), tazon)[0].product).toBeNull();
  expect(matchRows(row("Berengena"), [prod("b", null, "Berenjena")])[0].product?.id).toBe("b");
  expect(matchRows(row("Guantes para loza"), [prod("g", null, "Guantes para loza (mediano)")])[0].product?.id).toBe("g");
});

// ---- PDF reales (fuera del repo) ----
const dir = "../contexto/entradas-pedido/";
const seed = (f: string) => readFileSync(`supabase/seed/olaf/${f}`, "utf8");
const blocks = (sql: string) => [...sql.matchAll(/\(\s*'([^']*)',\s*'([^']*)',\s*(?:\d+,\s*)?\$q\$([\s\S]*?)\$q\$\)/g)];
const lines = (b: string) => b.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

async function leer(file: string) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({ data: new Uint8Array(readFileSync(file)) }).promise;
  const pages: PdfItem[][] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const tc = await (await doc.getPage(n)).getTextContent();
    pages.push(toPdfItems(tc.items as { str: string; transform: number[]; width: number }[]));
  }
  return parseLista(pages);
}

describe.each([
  ["cocina", "2026-11-09-insumos-cocina.pdf", 80],
  ["limpieza", "2026-11-09-insumos-limpieza.pdf", 11],
] as [Area, string, number][])("PDF real %s", (area, file, n) => {
  const pdf = dir + file;
  it.skipIf(!existsSync(pdf))("coincide con el pedido sembrado", async () => {
    const catalog: Product[] = blocks(seed("03-catalogo.sql"))
      .filter((b) => b[1] === area)
      .flatMap((b) => lines(b[3]).map((l, i) => ({ id: `${b[2]}-${i}`, area, section: b[2], name: l.split("|")[0], unit: l.split("|")[1], sort: 0, supplier_id: null })));
    const expected = new Map(
      blocks(seed("04-pedido-2026-11-09.sql"))
        .filter((b) => b[1] === area)
        .flatMap((b) => lines(b[3]).map((l) => l.split("|")))
        .map(([name, qty]) => [name, Number(qty)] as const),
    );
    const rows = await leer(pdf);
    expect(rows).not.toBeNull();
    const m = matchRows(rows!, catalog);
    expect(m).toHaveLength(n);
    expect(m.filter((x) => !x.product).map((x) => x.row.name)).toEqual([]);
    expect(new Set(m.map((x) => x.product!.name))).toEqual(new Set(expected.keys()));
    for (const x of m) expect([x.product!.name, x.qty]).toEqual([x.product!.name, expected.get(x.product!.name)]);
  });
});

describe("filasDesdeIA", () => {
  const cat = [prod("1", "Licores", "Lichi"), prod("2", "Frutas", "Jengibre")];
  const f = (o: Partial<{ producto: string; producto_catalogo: string; cantidad: number; unidad: string }>) => ({
    seccion: "Bar", producto: "x", producto_catalogo: "", cantidad: 2, unidad: "pz", ...o,
  });
  it("producto_catalogo exacto: no dudoso", () => {
    const [m] = filasDesdeIA([f({ producto: "lichi en lata", producto_catalogo: "Lichi" })], cat);
    expect(m.product?.id).toBe("1");
    expect(m.unsure).toBe(false);
    expect(m.qty).toBe(2);
  });
  it("sin producto_catalogo: lo busca el emparejador y es dudoso", () => {
    const [m] = filasDesdeIA([f({ producto: "Gengibre" })], cat);
    expect(m.product?.id).toBe("2");
    expect(m.unsure).toBe(true);
  });
  it("sin parecido: product null", () => {
    expect(filasDesdeIA([f({ producto: "Cosa rara" })], cat)[0].product).toBeNull();
  });
  it("cantidad 0 no sale", () => {
    expect(filasDesdeIA([f({ producto_catalogo: "Lichi", cantidad: 0 })], cat)).toEqual([]);
  });
  it("unidad igual a la del catalogo (mayúsculas incluidas): la del catalogo, sin Revisar", () => {
    expect(filasDesdeIA([f({ producto_catalogo: "Lichi", unidad: "" })], cat)[0].unit).toBe("pz");
    const bt = [{ ...prod("3", "Licores", "Tequila"), unit: "bt" }];
    expect(filasDesdeIA([f({ producto_catalogo: "Tequila", unidad: "BT" })], bt)[0].unit).toBe("bt");
    expect(filasDesdeIA([f({ producto_catalogo: "Lichi", unidad: "Pz" })], cat)[0]).toMatchObject({ unit: "pz", unsure: false });
  });
  it("unidad igual a la del catalogo con otras mayusculas: la del catalogo, sin Revisar", () => {
    const pz = [{ ...prod("1", "Licores", "Lichi"), unit: "Pz" }];
    expect(filasDesdeIA([f({ producto_catalogo: "Lichi", unidad: "pz" })], pz)[0]).toMatchObject({ unit: "Pz", unsure: false });
  });
  it("unidad null no revienta: la del catalogo, sin Revisar", () => {
    expect(filasDesdeIA([f({ producto_catalogo: "Lichi", unidad: null as unknown as string })], cat)[0]).toMatchObject({ unit: "pz", unsure: false });
  });
  it("cajas se lee como caja: distinta a pz, sale Revisar", () => {
    expect(filasDesdeIA([f({ producto_catalogo: "Lichi", unidad: "cajas" })], cat)[0]).toMatchObject({ unit: "caja", unsure: true });
  });
  it("unidad distinta a la del catalogo: se guarda la de Cristian y sale Revisar", () => {
    const [m] = filasDesdeIA([f({ producto_catalogo: "Lichi", unidad: " Caja " })], cat);
    expect(m).toMatchObject({ unit: "caja", unsure: true });
    expect(m.product?.id).toBe("1");
  });
  it("k y gr se leen como kg y g", () => {
    const kg = { ...prod("4", "Fruta", "Limón"), unit: "kg" };
    expect(filasDesdeIA([f({ producto_catalogo: "Limón", unidad: "k" })], [kg])[0]).toMatchObject({ unit: "kg", unsure: false });
    const g = [{ ...prod("5", "Fruta", "Menta"), unit: "g" }];
    expect(filasDesdeIA([f({ producto_catalogo: "Menta", unidad: "gr" })], g)[0]).toMatchObject({ unit: "g", unsure: false });
  });
  it("producto sin unidad en el catalogo: la de Cristian, sin Revisar", () => {
    const sin = [{ ...prod("6", "Abarrote", "Sal"), unit: "" }];
    expect(filasDesdeIA([f({ producto_catalogo: "Sal", unidad: "caja" })], sin)[0]).toMatchObject({ unit: "caja", unsure: false });
  });
  it("sin producto usa la unidad de la IA", () => {
    expect(filasDesdeIA([f({ producto: "Cosa rara", unidad: "caja" })], cat)[0].unit).toBe("caja");
  });
  it("dos filas con el mismo producto_catalogo: una sola toma el producto", () => {
    const r = filasDesdeIA([f({ producto_catalogo: "Lichi" }), f({ producto_catalogo: "Lichi" })], cat);
    expect(r.map((m) => m.product?.id ?? null)).toEqual(["1", null]);
  });
  it("una fila del emparejador no toma un producto ya tomado por una exacta", () => {
    const r = filasDesdeIA([f({ producto: "Lichi" }), f({ producto: "x", producto_catalogo: "Lichi" })], cat);
    expect(r.map((m) => m.product?.id ?? null)).toEqual([null, "1"]);
    expect(r.map((m) => m.unsure)).toEqual([true, false]);
  });
});

import { cantidadValida } from "../lista-pdf";

test("cantidadValida: lo que se escribe al corregir un renglón leído", () => {
  expect(cantidadValida("2")).toBe(2);
  expect(cantidadValida(" 1.5 ")).toBe(1.5);
  expect(cantidadValida("1000")).toBe(1000);
  for (const mal of ["", "0", "-1", "1,5", "1.555", "abc", "100000", "1e3"]) expect(cantidadValida(mal)).toBeNull();
});
