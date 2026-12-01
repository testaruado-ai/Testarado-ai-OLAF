import { describe, expect, it } from "vitest";
import { recorte } from "../marco";

describe("recorte (video con object-cover)", () => {
  it("video más ancho que la pantalla: se recortan los lados", () =>
    // escala 0.5: el video se ve de 1000×500 y sobran 250 px a cada lado
    expect(recorte({ w: 2000, h: 1000 }, { w: 500, h: 500 }, { x: 50, y: 150, w: 400, h: 200 })).toEqual({ x: 600, y: 300, w: 800, h: 400 }));

  it("video más alto que la pantalla: se recorta arriba y abajo", () =>
    expect(recorte({ w: 1000, h: 2000 }, { w: 500, h: 500 }, { x: 25, y: 200, w: 450, h: 100 })).toEqual({ x: 50, y: 900, w: 900, h: 200 }));

  it("marco de credencial centrado: sale centrado y con la misma proporción", () => {
    const w = 351, h = 351 / 1.586; // 90 % de una pantalla de 390 px
    const r = recorte({ w: 1080, h: 1920 }, { w: 390, h: 700 }, { x: (390 - w) / 2, y: (700 - h) / 2, w, h });
    expect(r.x + r.w / 2).toBeCloseTo(540);
    expect(r.y + r.h / 2).toBeCloseTo(960);
    expect(r.w / r.h).toBeCloseTo(1.586);
  });

  it("nunca se sale del video", () => {
    const r = recorte({ w: 1000, h: 1000 }, { w: 500, h: 500 }, { x: -2, y: 0, w: 504, h: 500 });
    expect(r.x).toBe(0);
    expect(r.x + r.w).toBeLessThanOrEqual(1000);
  });
});
