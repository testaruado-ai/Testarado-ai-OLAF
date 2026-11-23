"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, UserMinus, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createClient } from "@/lib/supabase/client";
import { parseDecimal } from "@/lib/format";
import { defaultSalary } from "./cierre";
import type { Person } from "./types";

const AREAS = [
  { value: "cocina", label: "Cocina" },
  { value: "sala", label: "Sala" },
  { value: "barra", label: "Barra" },
  { value: "loza", label: "Loza" },
];
const BAD_AMOUNT = "Escribe un monto válido, por ejemplo 1250.50";
const SAVE_ERROR = "No se pudo guardar. Intenta de nuevo.";
const field = "h-11 bg-white text-base";

/** "" -> null; monto valido -> numero; otro texto -> undefined (invalido). */
function parseAmount(text: string): number | null | undefined {
  const raw = text.trim().replace(/[$,\s]/g, "");
  if (raw === "") return null;
  return /^\d+(\.\d{1,2})?$/.test(raw) ? Number(raw) : undefined;
}

function AreaSelect({ value, onChange, labelId }: { value: string; onChange: (v: string) => void; labelId: string }) {
  return (
    <Select items={AREAS} value={value} onValueChange={(v) => v && onChange(v)}>
      {/* data-[size=default]: la variante trae h-8 y le gana a h-11 */}
      <SelectTrigger className="w-full bg-white text-base data-[size=default]:h-11" aria-labelledby={labelId}>
        <SelectValue placeholder="Sin área" />
      </SelectTrigger>
      <SelectContent>
        {AREAS.map((o) => <SelectItem key={o.value} value={o.value} className="min-h-11 text-base">{o.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input type="checkbox" className="size-5 accent-primary" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

function PersonRow({ person, restaurantId }: { person: Person; restaurantId: string }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = `eq-${person.id}`;

  async function patch(values: Partial<Pick<Person, "area" | "monthly_salary" | "fixed_weekly" | "gets_tips" | "tip_offset" | "active">>) {
    setBusy(true);
    try {
      const { error } = await createClient().from("staff").update(values).eq("id", person.id).eq("restaurant_id", restaurantId);
      if (error) return void toast.error(SAVE_ERROR);
      router.refresh();
    } catch {
      toast.error(SAVE_ERROR);
    } finally {
      setBusy(false);
    }
  }

  // key = valor guardado: si router.refresh() trae otro, el input se remonta con el nuevo.
  const amount = (value: number | null, label: string, onCommit: (n: number | null) => void, placeholder: string) => (
    <Input
      key={value ?? "null"}
      className={field}
      inputMode="decimal"
      placeholder={placeholder}
      aria-label={label}
      defaultValue={value === null ? "" : String(value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => {
        const n = parseAmount(e.currentTarget.value);
        if (n === undefined) {
          toast.error(BAD_AMOUNT);
          e.currentTarget.focus();
          return;
        }
        if (n !== value) onCommit(n);
      }}
    />
  );

  return (
    <li className="surface grid gap-3 p-3">
      <p className="font-medium [overflow-wrap:anywhere]">{person.name}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1 text-sm">
          <span id={`${id}-area`}>Área</span>
          <AreaSelect value={person.area ?? ""} labelId={`${id}-area`} onChange={(v) => v !== person.area && patch({ area: v })} />
        </div>
        <label className="grid gap-1 text-sm">
          Sueldo mensual
          {amount(person.monthly_salary, `Sueldo mensual de ${person.name}`, (n) => patch({ monthly_salary: n ?? 0 }), "0")}
        </label>
        <label className="grid gap-1 text-sm">
          Pago fijo semanal
          {amount(person.fixed_weekly, `Pago fijo semanal de ${person.name}`, (n) => patch({ fixed_weekly: n }), "No tiene")}
        </label>
      </div>
      {person.gets_tips && (
        <label className="grid gap-1 text-sm">
          Puntos fijos de propina
          <Input
            key={person.tip_offset}
            className={field}
            placeholder="0"
            aria-label={`Puntos fijos de propina de ${person.name}`}
            defaultValue={person.tip_offset === 0 ? "" : String(person.tip_offset)}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => {
              const raw = e.currentTarget.value;
              const n = raw.trim() === "" ? 0 : parseDecimal(raw);
              if (n === null || n < -7 || n > 7) {
                toast.error("Escribe un número entre −7 y 7, por ejemplo −1 o 2.");
                e.currentTarget.value = person.tip_offset === 0 ? "" : String(person.tip_offset);
                return;
              }
              if (n !== person.tip_offset) patch({ tip_offset: n });
            }}
          />
          <span className="text-xs text-muted-foreground">Se suman a sus asistencias cada semana. Ejemplo: −1 o 2.</span>
        </label>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Check checked={person.gets_tips} onChange={(v) => patch({ gets_tips: v })}>Recibe propina</Check>
        {!confirm && (
          <Button variant="destructive" className="min-h-11" disabled={busy} onClick={() => setConfirm(true)}>
            <UserMinus strokeWidth={1.75} aria-hidden />
            Dar de baja
          </Button>
        )}
      </div>
      {confirm && (
        <div className="grid gap-2 rounded-xl bg-muted p-3 text-sm">
          <p>¿Dar de baja a {person.name}? Su historial y sus pagos se quedan. Si tiene cuenta, quítala en Ajustes › Usuarios.</p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="ghost" className="min-h-11" disabled={busy} onClick={() => setConfirm(false)}>Cancelar</Button>
            <Button variant="destructive" className="min-h-11" disabled={busy} onClick={() => patch({ active: false })}>
              {busy && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
              Dar de baja
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

function AddPerson({ restaurantId, staff, onDone }: { restaurantId: string; staff: Person[]; onDone: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [area, setArea] = useState("sala");
  const [salary, setSalary] = useState(() => String(defaultSalary(staff, "sala") ?? ""));
  const [tips, setTips] = useState(true);
  const [fixed, setFixed] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    const trimmed = name.trim();
    if (!trimmed) return void toast.error("Escribe el nombre");
    const sal = parseAmount(salary);
    const fix = parseAmount(fixed);
    if (sal === undefined || fix === undefined) return void toast.error(BAD_AMOUNT);
    setSaving(true);
    try {
      const { error } = await createClient()
        .from("staff")
        .insert({ restaurant_id: restaurantId, name: trimmed, area, monthly_salary: sal ?? 0, fixed_weekly: fix, gets_tips: tips });
      if (error) return void toast.error(SAVE_ERROR);
      toast(`Se agregó a ${trimmed}`);
      router.refresh();
      onDone();
    } catch {
      toast.error(SAVE_ERROR);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="surface grid gap-3 p-3">
      <label className="grid gap-1 text-sm">
        Nombre
        <Input className={field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      </label>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1 text-sm">
          <span id="eq-new-area">Área</span>
          <AreaSelect
            value={area}
            labelId="eq-new-area"
            onChange={(v) => {
              setArea(v);
              setSalary(String(defaultSalary(staff, v) ?? ""));
            }}
          />
        </div>
        <label className="grid gap-1 text-sm">
          Sueldo mensual
          <Input className={field} inputMode="decimal" placeholder="0" value={salary} onChange={(e) => setSalary(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm">
          Pago fijo semanal
          <Input className={field} inputMode="decimal" placeholder="No tiene" value={fixed} onChange={(e) => setFixed(e.target.value)} />
        </label>
      </div>
      <Check checked={tips} onChange={setTips}>Recibe propina</Check>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" className="min-h-11" disabled={saving} onClick={onDone}>Cancelar</Button>
        <Button type="submit" className="min-h-11" disabled={saving}>
          {saving && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
          Agregar
        </Button>
      </div>
    </form>
  );
}

/** Botón + diálogo para ver, editar, agregar y dar de baja personas. Solo dueño (RLS de staff). */
export function EquipoDialog({ restaurantId, staff }: { restaurantId: string; staff: Person[] }) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const active = staff.filter((p) => p.active).sort((a, b) => a.name.localeCompare(b.name, "es"));

  return (
    <>
      <Button variant="outline" className="h-auto min-h-11 whitespace-normal" onClick={() => setOpen(true)}>
        <Users strokeWidth={1.75} aria-hidden />
        Equipo
      </Button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setAdding(false); }}>
        <DialogContent className="glass max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Equipo</DialogTitle>
            <DialogDescription>Los cambios se guardan al salir de cada campo.</DialogDescription>
          </DialogHeader>
          {adding ? (
            <AddPerson restaurantId={restaurantId} staff={staff} onDone={() => setAdding(false)} />
          ) : (
            <Button variant="outline" className="min-h-11" onClick={() => setAdding(true)}>
              <UserPlus strokeWidth={1.75} aria-hidden />
              Agregar persona
            </Button>
          )}
          <ul className="grid gap-3">
            {active.map((p) => <PersonRow key={p.id} person={p} restaurantId={restaurantId} />)}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
