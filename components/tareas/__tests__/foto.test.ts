import { describe, expect, it } from "vitest";
import { medidas, rutaFoto } from "../foto";

describe("medidas", () => {
  it("reduce horizontal al lado largo 1280", () => expect(medidas(4000, 3000)).toEqual({ w: 1280, h: 960 }));
  it("reduce vertical al lado largo 1280", () => expect(medidas(900, 1600)).toEqual({ w: 720, h: 1280 }));
  it("no agranda", () => expect(medidas(800, 600)).toEqual({ w: 800, h: 600 }));
});

describe("rutaFoto", () => {
  it("arma restaurante/area/dia/uuid.jpg", () =>
    expect(rutaFoto("r1", "sala", "2026-11-17")).toMatch(/^r1\/sala\/2026-11-17\/[0-9a-f-]{36}\.jpg$/));
});
