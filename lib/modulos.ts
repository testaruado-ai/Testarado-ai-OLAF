import {
  Activity,
  CalendarClock,
  ClipboardList,
  GlassWater,
  Inbox,
  LayoutDashboard,
  ListChecks,
  PackageX,
  Receipt,
  Settings,
  UserCheck,
  Wallet,
  Wine,
  type LucideIcon,
} from "lucide-react";
import type { Restaurant, Role } from "./tenant";

export type Module = {
  key: string;
  label: string;
  href: (slug: string) => string;
  icon: LucideIcon;
  roles: Role[];
  /** Fuera del dueño, solo lo ven los miembros con esta area. */
  area?: string;
  /** Va en la barra inferior del celular; los demas van en "Más". */
  mobile: boolean;
};

const ALL: Role[] = ["dueno", "jefe", "personal"];
const mod = (key: string, label: string, icon: LucideIcon, roles: Role[], mobile: boolean, area?: string): Module => ({
  key,
  label,
  href: (slug) => `/${slug}/${key}`,
  icon,
  roles,
  area,
  mobile,
});

export const MODULES: Module[] = [
  mod("inicio", "Inicio", LayoutDashboard, ALL, true),
  // Actividad va justo debajo de Inicio: es lo que más se consulta (junta con Stephano, 2026-11-25).
  mod("actividad", "Actividad", Activity, ["dueno", "jefe"], false),
  mod("asistencia", "Asistencia", UserCheck, ["jefe", "personal"], true),
  mod("tareas", "Tareas", ListChecks, ALL, true),
  mod("pedido", "Pedido", ClipboardList, ALL, true),
  mod("faltantes", "Faltantes", PackageX, ALL, false),
  mod("horarios", "Horarios", CalendarClock, ALL, false),
  // Los vinos son del area de barra.
  mod("barra", "Barra", GlassWater, ALL, true, "barra"),
  mod("vinos", "Vinos", Wine, ALL, false, "barra"),
  mod("buzon", "Mi nómina", Inbox, ["jefe", "personal"], false),
  mod("finanzas", "Finanzas", Wallet, ["dueno"], false),
  mod("caja", "Caja", Receipt, ["dueno", "jefe"], false, "sala"),
  mod("ajustes", "Ajustes", Settings, ["dueno"], false),
];

/** Modulos que ve este rol con sus areas y que el restaurante tiene activos. */
export const visibleModules = (restaurant: Pick<Restaurant, "modules">, role: Role, areas: string[]): Module[] =>
  MODULES.filter(
    (m) => m.roles.includes(role) && (!m.area || role === "dueno" || areas.includes(m.area)) && restaurant.modules.includes(m.key),
  );

/** La ruta actual esta en este modulo (o en una subruta). */
export const isActive = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);
