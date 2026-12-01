/** Lado largo maximo, sin agrandar. */
export function medidas(w: number, h: number, max = 1280): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

/** Reduce la foto a JPEG (lado largo `max`, 1280 por omision; calidad 0.8) para quedar bajo el limite del bucket. */
export async function reducirFoto(file: Blob, max = 1280): Promise<Blob> {
  const img = await createImageBitmap(file, { imageOrientation: "from-image" }); // respeta la orientacion EXIF
  const { w, h } = medidas(img.width, img.height, max);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
  img.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.8));
  if (!blob) throw new Error("No se pudo reducir la foto");
  return blob;
}

export const rutaFoto = (restaurantId: string, area: string, day: string) =>
  `${restaurantId}/${area}/${day}/${crypto.randomUUID()}.jpg`;
