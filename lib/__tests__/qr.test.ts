import { expect, test } from "vitest";
import { codigoValido, paseVigente, slugValido } from "../qr";

test("codigo: 12 hex", () => {
  expect(codigoValido("0123456789ab")).toBe(true);
  expect(codigoValido("0123456789AB")).toBe(true);
  expect(codigoValido("0123456789a")).toBe(false);
  expect(codigoValido("0123456789abc")).toBe(false);
  expect(codigoValido("0123456789ag")).toBe(false);
});

test("slug: minusculas, numeros y guion", () => {
  expect(slugValido("olaf-osteria")).toBe(true);
  expect(slugValido("Olaf")).toBe(false);
  expect(slugValido("a/b")).toBe(false);
  expect(slugValido("")).toBe(false);
  expect(slugValido("a".repeat(41))).toBe(false);
});

test("paseVigente: dueño del restaurante y sin vencer", () => {
  const ahora = 1_000_000_000_000;
  const exp = ahora / 1000 + 60;
  expect(paseVigente(`rid.${exp}.firma`, "rid", ahora)).toBe(true);
  expect(paseVigente(`otro.${exp}.firma`, "rid", ahora)).toBe(false);
  expect(paseVigente(`rid.${ahora / 1000 - 1}.firma`, "rid", ahora)).toBe(false);
  expect(paseVigente(null, "rid", ahora)).toBe(false);
  expect(paseVigente("basura", "rid", ahora)).toBe(false);
  expect(paseVigente(`rid.${exp}`, "rid", ahora)).toBe(false);
});
