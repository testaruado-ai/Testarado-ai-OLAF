export type Area = "cocina" | "limpieza" | "barra";
export const AREAS: { key: Area; label: string }[] = [
  { key: "cocina", label: "Cocina" },
  { key: "limpieza", label: "Limpieza" },
  { key: "barra", label: "Barra" },
];
// pedido: ya se pidió al proveedor y no ha llegado (entre "Por comprar" y "Ya llegó").
export type Status = "capturado" | "aprobado" | "pedido" | "resuelto";
export type CatalogProduct = { id: string; area: Area; name: string };

export type Shortage = {
  id: string;
  area: Area;
  product_id: string | null;
  description: string;
  qty: string | null;
  status: Status;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
};

export const SHORTAGE_SELECT =
  "id, area, product_id, description, qty, status, created_by, approved_by, approved_at, created_at, updated_at";

export function toShortage(r: unknown): Shortage {
  const x = r as Shortage;
  return { ...x, area: x.area as Area, status: x.status as Status };
}
