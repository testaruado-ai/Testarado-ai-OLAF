"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, LoaderCircle, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { reducirFoto } from "@/components/tareas/foto";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PdfReady } from "@/components/vinos/pdf-ready";
import { MAX_ARCHIVO } from "@/app/api/packs/leer-captura/reglas";
import { fotoDirecta } from "@/lib/archivos";
import { dateEs } from "@/lib/format";
import type { Reserva } from "@/lib/ia/tipos";
import { todayIso } from "@/lib/reglas/semana";
import { createClient } from "@/lib/supabase/client";
import type { Tables } from "@/lib/supabase/types";
import type { Brand } from "@/lib/tenant";
import { juntarReservas, normalizarHora, personasTxt, reservacionesTxt, resumen, SERVICIOS, servicioDeHora } from "./reservas";

const NOMBRE = { desayuno: "Desayuno", comida: "Comida", cena: "Cena" };
const COLUMNS = "service, people, reservations, updated_at, lista";

/** Lee una captura de OpenTable con IA, deja revisarla y llena los packs de hoy. Solo quien puede editar los packs. */
export function SubirCaptura({
  restaurantId,
  userId,
  slug,
  day,
  restaurant,
  timezone,
  conBoton,
  onGuardado,
}: {
  restaurantId: string;
  userId: string;
  slug: string;
  day: string;
  restaurant: { name: string; brand: Brand };
  timezone: string;
  /** El botón sale solo en Inicio; el diálogo sigue vivo en las demás pantallas para no perder una lectura en curso. */
  conBoton: boolean;
  onGuardado: (rows: Pick<Tables<"packs">, "service" | "people" | "reservations" | "updated_at" | "lista">[]) => void;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [filas, setFilas] = useState<Reserva[] | null>(null);
  const [dia, setDia] = useState(day); // el día al leer la captura: es el que enseña el diálogo
  const [leyendo, setLeyendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  // Una captura: sus reservaciones, o el mensaje de error para Andrés.
  async function leerUna(f: File): Promise<Reserva[] | string> {
    // Las capturas largas se vuelven ilegibles al reducirlas: solo se reduce si pesa de más.
    // Otra foto (HEIC, HEIF) también pasa por aquí: sale en JPEG, que es lo que lee el servidor.
    const directa = fotoDirecta(f) && f.size <= MAX_ARCHIVO;
    const archivo: Blob | null = directa ? f : await reducirFoto(f, 2000).catch(() => null);
    if (!archivo) return "No se pudo abrir esa imagen. Tómala de nuevo o envíala como JPG.";
    if (archivo.size > MAX_ARCHIVO) return "Sube imágenes de 4 MB o menos.";
    const body = new FormData();
    body.set("slug", slug);
    body.set("archivo", archivo, directa ? f.name : "captura.jpg");
    const res = await fetch("/api/packs/leer-captura", { method: "POST", body });
    if (res.redirected) return "Tu sesión se cerró. Vuelve a entrar.";
    const json = await res.json().catch(() => null);
    return res.ok && Array.isArray(json?.reservas) ? json.reservas : (json?.error ?? "No se pudo leer el archivo. Intenta de nuevo.");
  }

  // Un día de OpenTable no cabe en una pantalla: se pueden elegir varias capturas y se juntan sin repetir.
  async function leer(fs: File[]) {
    setLeyendo(true);
    try {
      const leidas = await Promise.all(fs.map(leerUna));
      const error = leidas.find((x) => typeof x === "string");
      if (error) return void toast.error(error);
      const todas = juntarReservas(leidas as Reserva[][]);
      if (!todas.length) return void toast(fs.length > 1 ? "No encontré reservaciones en esas capturas." : "No encontré reservaciones en esa captura.");
      setDia(todayIso(new Date(), timezone));
      setFilas(todas);
    } catch {
      toast.error("No se pudo leer el archivo. Intenta de nuevo.");
    } finally {
      setLeyendo(false);
    }
  }

  const cambia = (i: number, c: Partial<Reserva>) => setFilas((f) => f && f.map((r, j) => (j === i ? { ...r, ...c } : r)));
  const r = resumen(filas ?? []);
  const malas = (filas ?? []).some((x) => !normalizarHora(x.hora) || !Number.isInteger(x.personas) || x.personas! < 1);
  const activos = SERVICIOS.filter((s) => r[s].reservaciones > 0);

  async function guardar() {
    if (guardando || malas || !activos.length) return; // candado
    // La app pudo quedar abierta desde ayer: se guarda en el día de hoy, no en el que tenía la pantalla al cargar.
    const hoy = todayIso(new Date(), timezone);
    setGuardando(true);
    try {
      const { data, error } = await createClient()
        .from("packs")
        .upsert(
          activos.map((service) => ({
            restaurant_id: restaurantId, day: hoy, service, people: r[service].personas, reservations: r[service].reservaciones, updated_by: userId,
            // La lista con horas que se ve al tocar el servicio (Lu, 4 dic). Ya viene con la hora en HH:MM y ordenada.
            lista: r[service].lista.map((x) => ({ hora: x.hora, nombre: x.nombre.trim().slice(0, 80), personas: x.personas })),
          })),
          { onConflict: "restaurant_id,day,service" },
        )
        .select(COLUMNS);
      if (error || !data) throw error;
      onGuardado(data);
      toast("Packs de hoy actualizados.");
      setFilas(null);
      if (hoy !== day) router.refresh(); // la pantalla venía de ayer: la franja se arma otra vez con el día de hoy
    } catch {
      toast.error("No se pudo guardar. Intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  }

  async function pdf() {
    setPdfBusy(true);
    try {
      // react-pdf se carga solo aqui para no entrar al bundle inicial.
      const { reservasPdfFile } = await import("./reservas-pdf");
      setFile(await reservasPdfFile({ restaurant: restaurant.name, brand: restaurant.brand, dia, resumen: r, timezone }));
    } catch {
      toast.error("No se pudo crear el PDF. Intenta de nuevo.");
    }
    setPdfBusy(false);
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={async (e) => {
          const fs = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (fs.length) await leer(fs);
        }}
      />
      {conBoton && (
        <Button type="button" variant="outline" className="min-h-11" disabled={leyendo} onClick={() => input.current?.click()}>
          {leyendo ? <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden /> : <Upload strokeWidth={1.75} aria-hidden />}
          {leyendo ? "Leyendo…" : "Subir captura de reservaciones"}
        </Button>
      )}
      <Dialog open={!!filas} onOpenChange={(o) => !o && !guardando && setFilas(null)}>
        <DialogContent className="glass max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Captura de reservaciones</DialogTitle>
            <DialogDescription>Lo leyó la IA: revisa antes de guardar. Reservaciones del {dateEs(dia)}.</DialogDescription>
          </DialogHeader>
          {SERVICIOS.map((s) => {
            const idx = (filas ?? []).flatMap((x, i) => {
              const h = normalizarHora(x.hora);
              return h && servicioDeHora(h) === s ? [i] : [];
            });
            return (
              <Grupo key={s} titulo={`${NOMBRE[s]} · ${reservacionesTxt(r[s].reservaciones)} · ${personasTxt(r[s].personas)}`} idx={idx} filas={filas ?? []} cambia={cambia} quita={(i) => setFilas((f) => f && f.filter((_, j) => j !== i))} />
            );
          })}
          <Grupo
            titulo="Sin hora válida: corrígelas"
            idx={(filas ?? []).flatMap((x, i) => (normalizarHora(x.hora) ? [] : [i]))}
            filas={filas ?? []}
            cambia={cambia}
            quita={(i) => setFilas((f) => f && f.filter((_, j) => j !== i))}
          />
          {malas && <p role="alert" className="text-sm text-destructive">Corrige los renglones marcados para guardar.</p>}
          <p className="text-xs text-muted-foreground">Solo cambia los servicios que salen en la captura.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="outline" className="min-h-11" disabled={pdfBusy} onClick={pdf}>
              {pdfBusy ? <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden /> : <FileText strokeWidth={1.75} aria-hidden />}
              PDF de reservaciones
            </Button>
            <Button className="min-h-11" disabled={guardando || malas || !activos.length} onClick={guardar}>
              {guardando && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
              Guardar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {file && <PdfReady file={file} title="Reservaciones listas" whatsapp={`Reservaciones del ${dateEs(dia)}`} onClose={() => setFile(null)} />}
    </>
  );
}

function Grupo({ titulo, idx, filas, cambia, quita }: { titulo: string; idx: number[]; filas: Reserva[]; cambia: (i: number, c: Partial<Reserva>) => void; quita: (i: number) => void }) {
  if (!idx.length) return null;
  return (
    <div className="grid gap-2">
      <h3 className="text-sm font-medium">{titulo}</h3>
      {idx.map((i) => {
        const x = filas[i];
        const malaHora = !normalizarHora(x.hora);
        return (
          <div key={i} className="surface flex items-center gap-2 p-2">
            <Input
              className="min-h-11 w-20 shrink-0"
              aria-label={`Hora, renglón ${i + 1}`}
              aria-invalid={malaHora}
              key={`${i}-${x.hora}`}
              defaultValue={x.hora ?? ""}
              onBlur={(e) => cambia(i, { hora: normalizarHora(e.target.value) ?? (e.target.value || null) })}
            />
            <Input className="min-h-11 min-w-0 flex-1" aria-label={`Nombre, renglón ${i + 1}`} value={x.nombre} onChange={(e) => cambia(i, { nombre: e.target.value })} />
            <Input
              className="min-h-11 w-16 shrink-0"
              aria-label={`Personas, renglón ${i + 1}`}
              aria-invalid={!x.personas}
              inputMode="numeric"
              value={x.personas ?? ""}
              onChange={(e) => cambia(i, { personas: Number(e.target.value.replace(/\D/g, "")) || null })}
            />
            <Button type="button" variant="destructive" size="icon" className="size-11 shrink-0" aria-label={`Quitar ${x.nombre}`} onClick={() => quita(i)}>
              <X strokeWidth={1.75} aria-hidden />
            </Button>
          </div>
        );
      })}
    </div>
  );
}
