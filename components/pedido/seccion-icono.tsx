import { createElement } from "react";
import { Beef, Beer, Carrot, Citrus, Croissant, CupSoda, Martini, Milk, Package, SprayCan, Sprout, Tag, Wheat, Wine, type LucideIcon } from "lucide-react";

// Las secciones las escribe el equipo: el ícono sale de palabras del nombre (sin acentos). Gana la primera; lo demás lleva Tag.
const ICONOS: [RegExp, LucideIcon][] = [
  [/\bvinos?\b/, Wine],
  [/\bcervezas?\b/, Beer],
  [/\brefrescos?\b/, CupSoda],
  [/\b(gin|licor(es)?|mezcal(es)?|ron|tequilas?|vodka|whisky|anis|conac|destilados?)\b/, Martini],
  [/\b(frutas?|hierbas?)\b/, Citrus],
  [/\bverduras?\b/, Carrot],
  [/\bhongos?\b/, Sprout],
  [/\b(lacteos?|charcuteria|quesos?)\b/, Milk],
  [/\b(proteinas?|carnes?)\b/, Beef],
  [/\bpan(es|aderia)?\b/, Croissant],
  [/\b(secos|materias? primas?)\b/, Wheat],
  [/\b(almacen|abarrotes?)\b/, Package],
  [/\blimpieza\b/, SprayCan],
];

export function iconoSeccion(section: string | null): LucideIcon {
  const s = (section ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return ICONOS.find(([re]) => re.test(s))?.[1] ?? Tag;
}

export function SeccionIcono({ section, className }: { section: string | null; className?: string }) {
  return createElement(iconoSeccion(section), { className, strokeWidth: 1.75, "aria-hidden": true });
}
