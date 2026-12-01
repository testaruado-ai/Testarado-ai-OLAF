export type Caja = { x: number; y: number; w: number; h: number };

/**
 * Parte del video (en sus pixeles reales) que se ve dentro del `marco`.
 * El video ocupa `pantalla` con object-cover: se escala hasta llenarla y se centra, así que lo que sobra queda fuera.
 * `marco` va en pixeles de pantalla, relativo a la esquina del video.
 */
export function recorte(video: { w: number; h: number }, pantalla: { w: number; h: number }, marco: Caja): Caja {
  const s = Math.max(pantalla.w / video.w, pantalla.h / video.h);
  const x = Math.max(0, (marco.x - (pantalla.w - video.w * s) / 2) / s);
  const y = Math.max(0, (marco.y - (pantalla.h - video.h * s) / 2) / s);
  return { x, y, w: Math.min(video.w - x, marco.w / s), h: Math.min(video.h - y, marco.h / s) };
}
