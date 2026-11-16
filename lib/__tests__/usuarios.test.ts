import { expect, test } from "vitest";
import { firmaValida, loginEmail, randomPin, suggestUsername, validUsername } from "../usuarios";

test("loginEmail completa el dominio interno", () => {
  expect(loginEmail(" Alma ")).toBe("alma@equipo.invalid");
  expect(loginEmail("@alma")).toBe("alma@equipo.invalid");
  expect(loginEmail("andres@olaf.demo")).toBe("andres@olaf.demo");
});

test("suggestUsername", () => {
  expect(suggestUsername("María Guadalupe")).toBe("maria");
  expect(suggestUsername("Ángela")).toBe("angela");
});

test("validUsername", () => {
  expect(validUsername("al")).toBe(false);
  expect(validUsername("ana lu")).toBe(false);
  expect(validUsername("maria.olaf")).toBe(true);
  expect(validUsername("ana.lu")).toBe(true);
  for (const x of [".ana", "ana.", "an..a"]) expect(validUsername(x)).toBe(false);
});

test("randomPin son 6 digitos", () => {
  for (let i = 0; i < 50; i++) expect(randomPin()).toMatch(/^\d{6}$/);
});

test("firmaValida", () => {
  expect(firmaValida("Alma Pérez López", "Alma")).toBe(true);
  expect(firmaValida("alma", "Alma")).toBe(false);
  expect(firmaValida("Juan Pérez", "Alma")).toBe(false);
  expect(firmaValida("x", "Alma")).toBe(false);
  expect(firmaValida("  Alma   Pérez ", "Alma")).toBe(true);
  expect(firmaValida("Almas Pérez", "Alma")).toBe(false);
  expect(firmaValida("maria guadalupe perez", "María Guadalupe")).toBe(true);
});
