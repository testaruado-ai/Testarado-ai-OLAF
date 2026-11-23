import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ActividadFeed } from "@/components/actividad/actividad-feed";
import { ResumenDia } from "@/components/actividad/resumen-dia";
import { PageHeader } from "@/components/shell/page-header";
import { limitesDia, type Evento } from "@/lib/actividad";
import { armarResumen } from "@/lib/resumen";
import { diaLaboral } from "@/lib/reglas/asistencia";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const fechaReal = (d: string) => ISO.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
const btn = "inline-flex size-11 items-center justify-center rounded-xl border outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50";
const mueve = (dia: string, d: number) => new Date(Date.parse(`${dia}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);

export default async function Page({ params, searchParams }: {
  params: Promise<{ restaurante: string }>;
  searchParams: Promise<{ dia?: string }>;
}) {
  const { restaurant, membership } = await requireModule((await params).restaurante, "actividad");
  const tz = restaurant.settings.timezone;
  const hoy = diaLaboral(new Date().getTime(), tz);
  const q = (await searchParams).dia;
  const dia = q && fechaReal(q) && q <= hoy ? q : hoy;
  const [desde, hasta] = limitesDia(dia, tz);
  const supabase = await createClient();
  const [{ data: rows }, { data: miembros }, resumen] = await Promise.all([
    supabase.from("actividad").select("id, at, actor, area, tipo, objeto, detalle").eq("restaurant_id", restaurant.id).gte("at", desde).lt("at", hasta).order("at", { ascending: false }),
    supabase.rpc("nombres_equipo", { rid: restaurant.id }),
    membership.role === "dueno" ? armarResumen(supabase, restaurant, dia).catch(() => {
      console.error("resumen", "error");
      return "error" as const;
    }) : null,
  ]);
  const nombres = Object.fromEntries((miembros ?? []).map((m) => [m.user_id, m.nombre]));
  const base = `/${restaurant.slug}/actividad`;
  const etiqueta = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${dia}T00:00:00Z`));

  return (
    <>
      <PageHeader
        title="Actividad"
        subtitle={dia === hoy ? "Hoy" : etiqueta}
        actions={
          <nav className="flex items-center gap-2" aria-label="Día">
            <Link href={`${base}?dia=${mueve(dia, -1)}`} className={btn} aria-label="Día anterior"><ChevronLeft className="size-5" strokeWidth={1.75} aria-hidden /></Link>
            {dia !== hoy && <Link href={base} className="inline-flex min-h-11 items-center rounded-xl border px-4 text-sm font-medium hover:bg-muted">Hoy</Link>}
            {dia < hoy
              ? <Link href={`${base}?dia=${mueve(dia, 1)}`} className={btn} aria-label="Día siguiente"><ChevronRight className="size-5" strokeWidth={1.75} aria-hidden /></Link>
              : <span className={`${btn} opacity-40`} aria-hidden><ChevronRight className="size-5" strokeWidth={1.75} /></span>}
          </nav>
        }
      />
      <div className="grid gap-5">
        {resumen === "error"
          ? <p className="surface px-4 py-6 text-sm text-muted-foreground">No se pudo armar el resumen. Recarga la página.</p>
          : resumen && <ResumenDia r={resumen} />}
        <ActividadFeed restaurantId={restaurant.id} timezone={tz} dia={dia} vivo={dia === hoy} eventos={(rows ?? []) as Evento[]} nombres={nombres} />
      </div>
    </>
  );
}
