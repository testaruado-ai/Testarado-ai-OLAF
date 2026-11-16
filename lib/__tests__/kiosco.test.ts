import { describe, expect, test } from "vitest";
import { destinoEnKiosco, kioscoDeGalletas } from "../kiosco";

describe("kioscoDeGalletas (guardia en el navegador)", () => {
  test("lee el restaurante bloqueado de document.cookie", () => {
    expect(kioscoDeGalletas("sb-x-auth-token=abc; kiosco_qr=olaf; otra=1")).toBe("olaf");
    expect(kioscoDeGalletas("kiosco_qr=olaf")).toBe("olaf");
  });
  test("sin bloqueo o con valor raro: null", () => {
    expect(kioscoDeGalletas("sb-x-auth-token=abc")).toBeNull();
    expect(kioscoDeGalletas("")).toBeNull();
    expect(kioscoDeGalletas("kiosco_qr=..%2Fevil")).toBeNull();
    expect(kioscoDeGalletas("xkiosco_qr=olaf")).toBeNull();
  });
});

describe("destinoEnKiosco (aparato bloqueado en la pantalla del QR)", () => {
  test("sin bloqueo: no redirige nada", () => {
    expect(destinoEnKiosco("/olaf/finanzas", undefined)).toBeNull();
  });
  test("bloqueado: la pantalla del QR y sus rutas sí abren", () => {
    expect(destinoEnKiosco("/pantalla-qr/olaf", "olaf")).toBeNull();
    expect(destinoEnKiosco("/pantalla-qr/olaf/abrir", "olaf")).toBeNull();
    expect(destinoEnKiosco("/api/version", "olaf")).toBeNull();
    expect(destinoEnKiosco("/sw.js", "olaf")).toBeNull();
  });
  test("bloqueado: cualquier otra pantalla regresa al QR", () => {
    expect(destinoEnKiosco("/olaf/finanzas", "olaf")).toBe("/pantalla-qr/olaf");
    expect(destinoEnKiosco("/olaf/ajustes", "olaf")).toBe("/pantalla-qr/olaf");
    expect(destinoEnKiosco("/login", "olaf")).toBe("/pantalla-qr/olaf");
    expect(destinoEnKiosco("/", "olaf")).toBe("/pantalla-qr/olaf");
    // El QR de otro restaurante tampoco: solo el que se dejó abierto.
    expect(destinoEnKiosco("/pantalla-qr/otro", "olaf")).toBe("/pantalla-qr/olaf");
    expect(destinoEnKiosco("/pantalla-qr/olafx", "olaf")).toBe("/pantalla-qr/olaf");
  });
  test("galleta rara: se ignora", () => {
    expect(destinoEnKiosco("/olaf/finanzas", "../evil")).toBeNull();
    expect(destinoEnKiosco("/olaf/finanzas", "")).toBeNull();
  });
});
