"use client";

import { useId, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ChevronRight, LoaderCircle, Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { dateEs } from "@/lib/format";
import { useRealtime } from "@/lib/realtime";
import { todayIso } from "@/lib/reglas/semana";
import { createClient } from "@/lib/supabase/client";
import type { Tables } from "@/lib/supabase/types";
import type { Brand } from "@/lib/tenant";
import { cn } from "@/lib/utils";
import { listaDe, personasTxt, reservacionesTxt } from "./reservas";
import { SubirCaptura } from "./subir-captura";

export type Pack = Pick<Tables<"packs">, "service" | "people" | "reservations" | "updated_at" | "lista">;

const SERVICES = [
  { key: "desayuno", label: "Desayuno" },
  { key: "comida", label: "Comida" },
  { key: "cena", label: "Cena" },
] as const;

const COLUMNS = "service, people, reservations, updated_at, lista";
const MAX = 9999;

/** Franja de packs de hoy (desayuno, comida, cena), en vivo. Con un toque todos ven la lista con horas; dueño y jefes editan los números. */
export function PacksStrip({
  restaurantId,
  userId,
  slug,
  restaurant,
  day,
  timezone,
  canEdit,
  initial,
}: {
  restaurantId: string;
  userId: string;
  slug: string;
  restaurant: { name: string; brand: Brand };
  /** Hoy en la zona del restaurante, YYYY-MM-DD. */
  day: string;
  timezone: string;
  canEdit: boolean;
  initial: Pack[];
}) {
  // `day` se fija al cargar. Si la app queda abierta pasada la medianoche: al volver se pide la pantalla otra vez,
  // el layout manda el día nuevo y aquí se reinician los packs; lo que se guarde va siempre al día de hoy.
  const router = useRouter();
  const [packs, setPacks] = useState<Pack[]>(initial);
  const [visto, setVisto] = useState(day);
  if (visto !== day) {
    setVisto(day);
    setPacks(initial);
  }
  // El botón de subir solo sale en Inicio: en las demás pantallas se confundía con "Subir pedido".
  const enInicio = usePathname() === `/${slug}/inicio`;

  // Mezcla, no reemplaza: un cambio en vivo que no tocó una lista grande llega sin ella (Postgres no la repite) y no debe borrarla.
  const put = (row: Pack) => setPacks((prev) => [...prev.filter((p) => p.service !== row.service), { ...prev.find((p) => p.service === row.service), ...row }]);

  useRealtime(
    "packs",
    restaurantId,
    (payload) => {
      if (payload.eventType === "DELETE") return; // los packs no se borran desde la app
      const row = payload.new as Tables<"packs">;
      if (row.day === day) put(row);
    },
    // Al volver o reconectar: se reemplazan con lo que hay en la base.
    async () => {
      if (todayIso(new Date(), timezone) !== day) router.refresh();
      const { data } = await createClient().from("packs").select(COLUMNS).eq("restaurant_id", restaurantId).eq("day", day);
      if (data) setPacks(data);
    },
  );

  const last = Math.max(0, ...packs.map((p) => Date.parse(p.updated_at) || 0));
  const time = last
    ? new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: timezone }).format(last)
    : null;

  return (
    <section aria-label="Packs de hoy" className="flex min-w-0 flex-col gap-1.5 lg:flex-row lg:items-center lg:gap-4">
      <div className="grid grid-cols-3 gap-2 lg:flex">
        {SERVICES.map((s) => (
          <PackChip
            key={s.key}
            label={s.label}
            pack={packs.find((p) => p.service === s.key) ?? { service: s.key, people: 0, reservations: 0, updated_at: "", lista: null }}
            canEdit={canEdit}
            onSave={async (people, reservations) => {
              const hoy = todayIso(new Date(), timezone);
              const { data, error } = await createClient()
                .from("packs")
                .upsert(
                  { restaurant_id: restaurantId, day: hoy, service: s.key, people, reservations, updated_by: userId },
                  { onConflict: "restaurant_id,day,service" },
                )
                .select(COLUMNS)
                .single();
              if (error || !data) return false;
              put(data);
              if (hoy !== day) router.refresh();
              return true;
            }}
            day={day}
          />
        ))}
      </div>
      <p className="px-1 text-xs text-muted-foreground" aria-live="polite">
        {time ? `Actualizado ${time}` : "Sin captura hoy"}
      </p>
      {canEdit && (
        <SubirCaptura
          conBoton={enInicio}
          restaurantId={restaurantId}
          userId={userId}
          slug={slug}
          day={day}
          restaurant={restaurant}
          timezone={timezone}
          onGuardado={(rows) => rows.forEach(put)}
        />
      )}
    </section>
  );
}

function PackChip({
  label,
  pack,
  canEdit,
  onSave,
  day,
}: {
  label: string;
  pack: Pack;
  canEdit: boolean;
  onSave: (people: number, reservations: number) => Promise<boolean>;
  day: string;
}) {
  const [open, setOpen] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const chip = "glass flex min-w-0 flex-col items-start gap-1 px-3 py-2.5 text-left md:w-36";
  const body = (
    <>
      <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</span>
      <span className="text-2xl leading-none font-semibold tabular-nums">{pack.people}</span>
      <span className="truncate text-xs text-muted-foreground tabular-nums">
        {pack.reservations} {pack.reservations === 1 ? "reserva" : "reservas"}
      </span>
    </>
  );

  const lista = listaDe(pack.lista);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        aria-label={`${canEdit ? "Ver o editar" : "Ver"} ${label}: ${pack.people} personas, ${pack.reservations} reservas`}
        className={cn(
          chip,
          "tocable relative cursor-pointer transition-transform duration-150 outline-none active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        )}
      >
        {body}
        <ChevronRight className="absolute top-1/2 right-1.5 size-4 -translate-y-1/2 text-brand" aria-hidden />
      </DialogTrigger>
      {/* El foco va al título: si cayera en los números (abajo de la lista), el diálogo abriría desplazado y sin las primeras horas. */}
      <DialogContent initialFocus={titulo} className="glass max-h-[90dvh] gap-5 overflow-y-auto p-5 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle ref={titulo} tabIndex={-1} className="font-display text-3xl leading-none font-bold outline-none">{label}</DialogTitle>
          <DialogDescription>
            Hoy, {dateEs(day)} · {personasTxt(pack.people)} · {reservacionesTxt(pack.reservations)}
          </DialogDescription>
        </DialogHeader>
        {/* Lu (jefa de sala, 4 dic): después de guardar la captura hay que poder ver las horas. */}
        {lista.length ? (
          <div>
            <h3 className="text-sm font-medium">Reservaciones de la captura</h3>
            <ul className="mt-1 divide-y">
              {lista.map((x, i) => (
                <li key={i} className="flex items-baseline gap-3 py-2 text-sm">
                  <span className="w-12 shrink-0 font-semibold tabular-nums">{x.hora}</span>
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{x.nombre}</span>
                  <span className="shrink-0 text-muted-foreground tabular-nums">{personasTxt(x.personas)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Sin lista de horas. Sale cuando se sube la captura de reservaciones de hoy.</p>
        )}
        {/* key: si los números cambian en vivo con el diálogo abierto, el editor toma los nuevos y no guarda encima con los viejos. */}
        {canEdit && <PackEditor key={pack.updated_at} pack={pack} onSave={onSave} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function PackEditor({
  pack,
  onSave,
  onDone,
}: {
  pack: Pack;
  onSave: (people: number, reservations: number) => Promise<boolean>;
  onDone: () => void;
}) {
  const [people, setPeople] = useState(pack.people);
  const [reservations, setReservations] = useState(pack.reservations);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  return (
    <form
      className="grid gap-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        setFailed(false);
        const ok = await onSave(people, reservations);
        setSaving(false);
        if (ok) onDone();
        else setFailed(true);
      }}
    >
      <h3 className="text-sm font-medium">Corregir los números a mano</h3>
      <Stepper label="Personas" value={people} onChange={setPeople} />
      <Stepper label="Reservas" value={reservations} onChange={setReservations} />
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          No se pudo guardar. Intenta de nuevo.
        </p>
      )}
      <Button type="submit" disabled={saving} className="h-11 rounded-xl text-sm">
        {saving && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
        {saving ? "Guardando" : "Guardar"}
      </Button>
    </form>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const id = useId();
  const set = (n: number) => onChange(Math.min(MAX, Math.max(0, n)));
  const btn = "size-11 rounded-xl [&_svg:not([class*='size-'])]:size-5";

  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className={btn}
          aria-label={`Menos ${label.toLowerCase()}`}
          disabled={value <= 0}
          onClick={() => set(value - 1)}
        >
          <Minus strokeWidth={1.75} />
        </Button>
        <Input
          id={id}
          inputMode="numeric"
          pattern="[0-9]*"
          value={value}
          onChange={(e) => set(Number(e.target.value.replace(/\D/g, "")) || 0)}
          onFocus={(e) => e.target.select()}
          className="h-11 w-16 rounded-xl bg-white/70 text-center text-lg font-semibold tabular-nums"
        />
        <Button
          type="button"
          variant="outline"
          className={btn}
          aria-label={`Más ${label.toLowerCase()}`}
          onClick={() => set(value + 1)}
        >
          <Plus strokeWidth={1.75} />
        </Button>
      </div>
    </div>
  );
}
