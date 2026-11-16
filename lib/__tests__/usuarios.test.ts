import { expect, test } from "vitest";
import { coincideUsuario, firmaValida, loginEmail, randomPin, suggestUsername, validUsername } from "../usuarios";

const alma = { nombre: "Alma", username: "alma", role: "personal" as const, areas: ["cocina"] };
const andres = { nombre: "Andrés", username: "andres", role: "dueno" as const, areas: [] };
const cristian = { nombre: "Cristian", username: "cristian", role: "jefe" as const, areas: ["barra"] };

test("coincideUsuario: busca por nombre o usuario, sin acentos ni mayúsculas", () => {
  expect(coincideUsuario(andres, "andres", "todos")).toBe(true);
  expect(coincideUsuario(andres, "ANDRÉS", "todos")).toBe(true);
  expect(coincideUsuario(alma, "alm", "todos")).toBe(true);
  expect(coincideUsuario(alma, "  ", "todos")).toBe(true);
  expect(coincideUsuario(alma, "paco", "todos")).toBe(false);
});

test("coincideUsuario: filtra por área o dueños", () => {
  expect(coincideUsuario(alma, "", "cocina")).toBe(true);
  expect(coincideUsuario(cristian, "", "cocina")).toBe(false);
  expect(coincideUsuario(cristian, "", "barra")).toBe(true);
  expect(coincideUsuario(andres, "", "dueno")).toBe(true);
  expect(coincideUsuario(alma, "", "dueno")).toBe(false);
  expect(coincideUsuario(cristian, "alma", "barra")).toBe(false);
  // El dueño tiene todas las áreas, pero solo sale en "Dueños".
  expect(coincideUsuario({ ...andres, areas: ["cocina", "barra"] }, "", "barra")).toBe(false);
});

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
