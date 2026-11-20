// Sin server-only: el cliente importa estos tipos.
export type LineaFactura = {
  nombre: string;
  bodega: string | null;
  tipo: "tinto" | "blanco" | "rosado" | "naranja" | null;
  uva: string | null;
  cantidad: number | null;
  costo: number | null;
};

export type Reserva = { hora: string | null; nombre: string; personas: number | null };
