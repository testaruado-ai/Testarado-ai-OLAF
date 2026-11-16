import type { OrderStatus } from "@/lib/reglas/pedido";

export type Area = "cocina" | "limpieza" | "barra";
export const AREAS: { key: Area; label: string }[] = [
  { key: "cocina", label: "Cocina" },
  { key: "limpieza", label: "Limpieza" },
  { key: "barra", label: "Barra" },
];

export type Product = { id: string; area: Area; section: string | null; name: string; unit: string; sort: number };

export type Item = {
  id: string;
  product_id: string;
  qty: number;
  unit: string;
  status: OrderStatus;
  updated_at: string;
  name: string;
  area: Area;
  section: string;
  sort: number;
  supplier: string | null;
};

/** Renglon con su producto y proveedor en una sola consulta. */
export const ITEM_SELECT =
  "id, product_id, qty, unit, status, updated_at, products!inner(name, area, section, unit, sort, suppliers(name))";

type Row = {
  id: string;
  product_id: string;
  qty: number;
  unit: string | null;
  status: string;
  updated_at: string;
  products: { name: string; area: string; section: string | null; unit: string; sort: number; suppliers: { name: string } | null };
};

export function toItem(r: unknown): Item {
  const x = r as Row;
  return {
    id: x.id,
    product_id: x.product_id,
    qty: Number(x.qty),
    unit: x.unit ?? x.products.unit,
    status: x.status as OrderStatus,
    updated_at: x.updated_at,
    name: x.products.name,
    area: x.products.area as Area,
    section: x.products.section ?? "Otros",
    sort: x.products.sort,
    supplier: x.products.suppliers?.name ?? null,
  };
}
