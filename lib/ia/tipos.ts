// Sin server-only: el cliente importa estos tipos.
export type LineaFactura = {
  nombre: string;
  bodega: string | null;
  tipo: "tinto" | "blanco" | "rosado" | "naranja" | null;
  uva: string | null;
  cantidad: number | null;
  costo: number | null;
};

/** `giro`: grados, en el sentido del reloj, que hay que girar la foto para que el texto quede derecho. */
export type FacturaLeida = { lineas: LineaFactura[]; total: number | null; giro: 0 | 90 | 180 | 270 };

export type Reserva = { hora: string | null; nombre: string; personas: number | null };
