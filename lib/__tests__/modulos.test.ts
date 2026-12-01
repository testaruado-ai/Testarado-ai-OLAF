import { expect, test } from "vitest";
import { MODULES, visibleModules } from "../modulos";

const all = { modules: ["inicio", "pedido", "faltantes", "barra", "vinos", "finanzas", "ajustes"] };
const keys = (r: { modules: string[] }, role: "dueno" | "jefe" | "personal", areas: string[] = [], modulos?: string[] | null) =>
  visibleModules(r, role, areas, modulos).map((m) => m.key);

test("secciones por usuario: solo quitan, no agregan; Inicio siempre; al dueño no le aplican", () => {
  expect(keys(all, "jefe", ["barra"], null)).toEqual(["inicio", "pedido", "faltantes", "barra", "vinos"]);
  expect(keys(all, "jefe", ["barra"], ["pedido", "vinos"])).toEqual(["inicio", "pedido", "vinos"]);
  // Finanzas y Barra no se las da su rol/área: la lista no las agrega.
  expect(keys(all, "personal", ["cocina"], ["pedido", "finanzas", "barra"])).toEqual(["inicio", "pedido"]);
  expect(keys(all, "personal", ["cocina"], [])).toEqual(["inicio"]);
  expect(keys(all, "dueno", [], ["inicio"])).toEqual(all.modules);
});

test("Mi nómina y Asistencia no se quitan: sin ellas no firma sus recibos ni marca con el QR", () => {
  const r = { modules: ["inicio", "asistencia", "pedido", "buzon"] };
  expect(keys(r, "personal", ["cocina"], [])).toEqual(["inicio", "asistencia", "buzon"]);
  expect(keys(r, "jefe", ["cocina"], ["pedido"])).toEqual(["inicio", "asistencia", "pedido", "buzon"]);
});

test("menu por rol, por areas y por modulos activos", () => {
  expect(keys(all, "dueno")).toEqual(all.modules);
  expect(keys(all, "jefe", ["barra"])).toEqual(["inicio", "pedido", "faltantes", "barra", "vinos"]);
  expect(keys(all, "jefe", ["cocina"])).toEqual(["inicio", "pedido", "faltantes"]);
  expect(keys(all, "personal", ["cocina"])).toEqual(["inicio", "pedido", "faltantes"]);
  expect(keys(all, "personal", ["barra"])).toEqual(["inicio", "pedido", "faltantes", "barra", "vinos"]);
  expect(keys({ modules: ["inicio", "finanzas"] }, "dueno")).toEqual(["inicio", "finanzas"]);
});

test("Mi nomina: jefe y personal si el restaurante lo tiene, el dueno no", () => {
  const con = { modules: ["inicio", "buzon"] };
  expect(keys(con, "personal")).toEqual(["inicio", "buzon"]);
  expect(keys(con, "jefe")).toEqual(["inicio", "buzon"]);
  expect(keys(con, "dueno")).toEqual(["inicio"]);
  expect(keys({ modules: ["inicio"] }, "personal")).toEqual(["inicio"]);
});

test("Asistencia: jefe y personal, debajo de Inicio; el dueno no; vinos fuera de la barra movil", () => {
  const r = { modules: ["inicio", "asistencia", "pedido", "faltantes", "horarios", "buzon"] };
  expect(keys(r, "personal", ["cocina"])).toEqual(["inicio", "asistencia", "pedido", "faltantes", "horarios", "buzon"]);
  expect(keys(r, "dueno")).not.toContain("asistencia");
  expect(MODULES.find((m) => m.key === "vinos")?.mobile).toBe(false);
});
