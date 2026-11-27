import { hhmm } from "@/components/tareas/tareas";
import { esDia, nulo, nuloEnum, schema } from "./ayudas";
import type { Ctx } from "./tipos";

// task_extras, task_checks y task_log no se leen directo (sin grant): igual que la pantalla, por la RPC tareas_del_dia.
const AREAS = ["sala", "cocina", "barra", "loza"];
type Hecha = { por: string; a_las: string } | null;
type Dia = {
  momentos: { momento: string; tareas: { texto: string; hecha: Hecha }[] }[];
  extras: { texto: string; para_nombre: string; al_area: boolean; hecha: Hecha; aviso?: { enviado: string; visto: string | null } | null }[];
};

export const SCHEMA_TAREAS = schema({
  dia: nulo("string", { description: "YYYY-MM-DD; null = hoy." }),
  area: nuloEnum(AREAS, { description: "null = todas las áreas." }),
});

/** Tareas de un día por área: globales hechas (con quién y a qué hora) y pendientes, y extras con a quién, si la vio y si la hizo. */
export async function leerTareas(ctx: Ctx, input: { dia: unknown; area: unknown }) {
  const dia = esDia(input.dia) ? input.dia : ctx.hoy;
  const areas = typeof input.area === "string" && AREAS.includes(input.area) ? [input.area] : AREAS;
  const tz = ctx.tenant.restaurant.settings.timezone;
  const res = await Promise.all(areas.map((a) => ctx.db.rpc("tareas_del_dia", { p_restaurant: ctx.tenant.restaurant.id, p_area: a, p_day: dia })));
  if (res.some((r) => r.error || !r.data)) return { error: "No se pudo consultar." };
  const quien = (h: Hecha) => h && `${h.por} ${hhmm(h.a_las, tz)}`;
  return {
    dia,
    areas: res.map((r, i) => {
      const d = r.data as unknown as Dia;
      const tareas = d.momentos.flatMap((m) => m.tareas);
      const hechas = tareas.filter((t) => t.hecha);
      return {
        area: areas[i],
        globales: `${hechas.length} de ${tareas.length}`,
        hechas: hechas.map((t) => `${t.texto} (${quien(t.hecha)})`),
        pendientes: tareas.filter((t) => !t.hecha).map((t) => t.texto),
        extras: d.extras.map((e) => ({
          texto: e.texto,
          para: e.al_area ? `${e.para_nombre} (pasó al área)` : e.para_nombre,
          hecha: quien(e.hecha),
          visto: e.aviso ? (e.aviso.visto ? hhmm(e.aviso.visto, tz) : "sin ver") : null,
        })),
      };
    }),
  };
}
