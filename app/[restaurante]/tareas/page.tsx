import { TareasBoard } from "@/components/tareas/tareas-board";
import { avancesDe, diaPermitido } from "@/components/tareas/tareas";
import { AREAS_TAREAS, type AreaTarea, type DiaTareas } from "@/components/tareas/types";
import { PageHeader } from "@/components/shell/page-header";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

const esArea = (a: string | null | undefined): a is AreaTarea => AREAS_TAREAS.some((x) => x.key === a);
const NO_CARGA = "No se pudieron cargar las tareas. Intenta de nuevo.";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ restaurante: string }>;
  searchParams: Promise<{ area?: string; dia?: string }>;
}) {
  const slug = (await params).restaurante;
  const { restaurant, membership } = await requireModule(slug, "tareas");
  const dueno = membership.role === "dueno";
  const supabase = await createClient();
  // Por RPC: staff solo lo lee el dueño (RLS). El dueño no tiene persona en Tareas.
  const yo = dueno ? null : await supabase.rpc("mi_persona_tareas", { p_restaurant: restaurant.id });
  const persona = (yo?.data ?? null) as { staff_id: string; area: string | null } | null;

  const { area: pedida, dia: diaPedido } = await searchParams;
  // ?dia= viene del aviso "Tareas de ayer"; mal escrito, se ignora y abre hoy.
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(diaPedido ?? "") ? diaPedido : undefined;
  const area = dueno ? (esArea(pedida) ? pedida : "sala") : esArea(persona?.area) ? persona.area : null;

  if (!area) {
    return (
      <>
        <PageHeader title="Tareas" />
        <p className="surface p-6 text-center text-muted-foreground">
          {yo?.error
            ? NO_CARGA
            : persona
              ? "Tu persona no tiene un área de Tareas (sala, cocina, barra o loza). Pídele al dueño que la asigne."
              : "Pide al dueño que ligue tu cuenta a tu persona del equipo."}
        </p>
      </>
    );
  }

  // El dueño carga las 4 areas a la vez, para el avance de cada pestaña.
  const areas = dueno ? AREAS_TAREAS.map((a) => a.key) : [area];
  const dias = (await Promise.all(areas.map((a) => supabase.rpc("tareas_del_dia", { p_restaurant: restaurant.id, p_area: a, p_day: dia }))))
    .map((r) => (r.error ? null : (r.data as unknown as DiaTareas | null)));
  let data = dias[areas.indexOf(area)];
  // El personal solo ve hoy o mañana: otro ?dia= se vuelve a pedir como hoy.
  if (!dueno && data && !data.cabeza && dia && data.day !== diaPermitido(data.day, data.hoy)) {
    const r = await supabase.rpc("tareas_del_dia", { p_restaurant: restaurant.id, p_area: area, p_day: undefined });
    data = r.error ? null : (r.data as unknown as DiaTareas | null);
    dias[areas.indexOf(area)] = data;
  }
  return (
    <>
      <PageHeader title="Tareas" subtitle="La lista del día, compartida por área" />
      {!data ? (
        <p className="surface p-6 text-center text-muted-foreground">{NO_CARGA}</p>
      ) : (
        <TareasBoard
          slug={slug}
          restaurantId={restaurant.id}
          inicial={data}
          avancesIniciales={avancesDe(dias)}
          areas={areas}
          miStaffId={persona?.staff_id ?? null}
          timezone={restaurant.settings.timezone}
        />
      )}
    </>
  );
}
