/** Tipos de Actividad que cambian lo que Finanzas calcula: marcas del QR, corte aprobado (trae la venta), gastos y descuentos.
 * Tareas, conteos, pedido o vinos no: sin este filtro cualquier movimiento del equipo pausaba las casillas de Pagar. */
export const afectaFinanzas = (tipo: unknown): boolean => typeof tipo === "string" && /^(marca|corte_aprobado|gasto|descuento)/.test(tipo);

/**
 * Qué hacer cuando llegan datos del servidor al tablero.
 * `pedido`: null = nadie pidió; 0 = hay otra petición programada; mayor que 0 = la hora en que se pidió.
 * `escrito`: último guardado hecho desde esta pantalla. `fallo`: alguna consulta de la página no cargó.
 */
export function alLlegar(pedido: number | null, escrito: number, fallo: boolean): "ignorar" | "soltar" | "aplicar" | "repetir" {
  if (pedido === null || pedido <= 0) return "ignorar"; // no es la respuesta que esperamos
  if (fallo) return "soltar"; // datos a medias: no se aplica nada y Pagar se queda en espera
  // Si se guardó algo aquí mientras llegaba, esa respuesta puede venir vieja: se pide otra.
  return escrito < pedido ? "aplicar" : "repetir";
}
