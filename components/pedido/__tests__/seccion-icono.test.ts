import { expect, test } from "vitest";
import { Beef, Beer, Carrot, Citrus, Croissant, CupSoda, Martini, Milk, Package, SprayCan, Sprout, Tag, Wheat, Wine } from "lucide-react";
import { iconoSeccion } from "../seccion-icono";

test("iconoSeccion: las 27 secciones de Olaf tienen su ícono", () => {
  const esperado = {
    Abarrote: Package, Almacén: Package, Anís: Martini, Cerveza: Beer, Coñac: Martini, "Fruta y hierbas": Citrus, Gin: Martini,
    Hongos: Sprout, "Lácteos y charcutería": Milk, Licores: Martini, "Materias primas": Wheat, Mezcal: Martini, Otros: Tag,
    Pan: Croissant, Proteínas: Beef, Refrescos: CupSoda, Ron: Martini, Secos: Wheat, Tequila: Martini, Verduras: Carrot,
    "Vino blanco": Wine, "Vino espumoso": Wine, "Vino rosado": Wine, "Vino tinto": Wine, Vodka: Martini, Whisky: Martini, Limpieza: SprayCan,
  };
  for (const [s, icon] of Object.entries(esperado)) expect(iconoSeccion(s), s).toBe(icon);
});

test("iconoSeccion: lo desconocido o vacío lleva Tag y no confunde palabras dentro de otras", () => {
  expect(iconoSeccion(null)).toBe(Tag);
  expect(iconoSeccion("")).toBe(Tag);
  expect(iconoSeccion("Toronja")).toBe(Tag);
  expect(iconoSeccion("Champaña")).toBe(Tag);
  expect(iconoSeccion("Panadería")).toBe(Croissant);
});
