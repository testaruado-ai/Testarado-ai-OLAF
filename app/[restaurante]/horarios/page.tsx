import { isoWeekday } from "@/components/finanzas/types";
import { fmtTime, type Person, type Shift } from "@/components/horarios/horario";
import { HorarioBoard } from "@/components/horarios/horario-board";
import { PageHeader } from "@/components/shell/page-header";
import { parseWeek, shiftWeek, todayIso, weekDays, weekStart } from "@/lib/reglas/semana";
import { createClient } from "@/lib/supabase/server";
import { requireModule } from "@/lib/tenant";

export default async function Page({ params, searchParams }: {
  params: Promise<{ restaurante: string }>;
  searchParams: Promise<{ semana?: string; dia?: string }>;
}) {
  const { restaurant, membership } = await requireModule((await params).restaurante, "horarios");
  const sp = await searchParams;
  const { timezone, closed_weekdays } = restaurant.settings;
  const week = parseWeek(sp.semana, weekStart(new Date(), timezone));
  const days = weekDays(week);
  const open = days.filter((d) => !closed_weekdays.includes(isoWeekday(d)));
  const today = todayIso(new Date(), timezone);
  const day = open.find((d) => d === sp.dia) ?? open.find((d) => d === today) ?? open[0] ?? days[0];
  const supabase = await createClient();

  const [{ data: roster }, { data: cur }, { data: prev }] = await Promise.all([
    supabase.rpc("staff_roster", { rid: restaurant.id }), // los no duenos no pueden leer `staff` (sueldos)
    supabase.from("shifts").select("staff_id, day, starts_at, ends_at").eq("restaurant_id", restaurant.id).in("day", days),
    supabase.from("shifts").select("staff_id, day, starts_at, ends_at").eq("restaurant_id", restaurant.id).in("day", weekDays(shiftWeek(week, -1))),
  ]);
  const norm = (rows: Shift[] | null): Shift[] => (rows ?? []).map((s) => ({ ...s, starts_at: fmtTime(s.starts_at), ends_at: s.ends_at && fmtTime(s.ends_at) }));

  return (
    <>
      <PageHeader title="Horarios" subtitle="Turnos del equipo" />
      <HorarioBoard
        key={week}
        restaurantId={restaurant.id}
        restaurantName={restaurant.name}
        brand={restaurant.brand}
        slug={restaurant.slug}
        week={week}
        timezone={timezone}
        initialDay={day}
        closedWeekdays={closed_weekdays}
        people={(roster ?? []) as Person[]}
        shifts={norm(cur)}
        prevShifts={norm(prev)}
        isOwner={membership.role === "dueno"}
      />
    </>
  );
}
