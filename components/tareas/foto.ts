/** Lado largo maximo, sin agrandar. */
export function medidas(w: number, h: number, max = 1280): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

/**
 * Reduce la foto a JPEG (lado largo `max`, 1280 por omision; calidad 0.8) para quedar bajo el limite del bucket.
 * `giro`: grados en el sentido del reloj (90, 180 o 270) para enderezar una hoja que salio de lado o de cabeza.
 */
export async function reducirFoto(file: Blob, max = 1280, giro: 0 | 90 | 180 | 270 = 0): Promise<Blob> {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" }); // respeta la orientacion EXIF
  const { w, h } = medidas(img.width, img.height, max);
  const canvas = document.createElement("canvas");
  const deLado = giro === 90 || giro === 270;
  canvas.width = deLado ? h : w;
  canvas.height = deLado ? w : h;
  const ctx = canvas.getContext("2d")!;
  // Sin giro se dibuja como siempre: las demas fotos (tareas, caja) no cambian ni un pixel.
  if (giro) {
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((giro * Math.PI) / 180);
    ctx.translate(-w / 2, -h / 2);
  }
  ctx.drawImage(img, 0, 0, w, h);
  img.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.8));
  if (!blob) throw new Error("No se pudo reducir la foto");
  return blob;
}

export const rutaFoto = (restaurantId: string, area: string, day: string) =>
  `${restaurantId}/${area}/${day}/${crypto.randomUUID()}.jpg`;
