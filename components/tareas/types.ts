export type AreaTarea = "sala" | "cocina" | "barra" | "loza";
export const AREAS_TAREAS: { key: AreaTarea; label: string }[] = [
  { key: "sala", label: "Sala" },
  { key: "cocina", label: "Cocina" },
  { key: "barra", label: "Barra" },
  { key: "loza", label: "Loza" },
];

export type Momento = "apertura" | "servicio" | "limpieza" | "cierre";
export const MOMENTOS: { key: Momento; label: string }[] = [
  { key: "apertura", label: "Apertura" },
  { key: "servicio", label: "Servicio" },
  { key: "limpieza", label: "Limpieza" },
  { key: "cierre", label: "Cierre" },
];

export type Hecha = { por: string; a_las: string };
export type Tarea = { id: string; texto: string; pide_foto: boolean; hecha: (Hecha & { foto: string | null }) | null };
export type Extra = {
  id: string;
  texto: string;
  para: string;
  para_nombre: string;
  de_nombre: string;
  al_area: boolean;
  hecha: Hecha | null;
  /** Solo lo ve el dueño o el jefe del área. */
  aviso?: { enviado: string; visto: string | null } | null;
};
export type Persona = {
  staff_id: string;
  nombre: string;
  con_cuenta: boolean;
  turno: { entra: string; sale: string | null; cierra: boolean } | null;
  vino: boolean | null;
};

/** Respuesta de la RPC tareas_del_dia. */
export type DiaTareas = {
  area: AreaTarea;
  day: string;
  hoy: string;
  dueno: boolean;
  cabeza: boolean;
  gente: Persona[];
  momentos: { momento: Momento; tareas: Tarea[] }[];
  extras: Extra[];
};

export type Movimiento = { at: string; accion: "marco" | "desmarco" | "paso"; texto: string; con_foto: boolean; quien: string; de: string | null; a: string | null };
