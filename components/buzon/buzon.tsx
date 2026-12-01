"use client";

import { useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { Fiscal, ReciboData } from "@/components/finanzas/recibo";
import { ReciboVista } from "@/components/finanzas/recibo-vista";
import { PdfReady } from "@/components/vinos/pdf-ready";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { money } from "@/lib/format";
import { weekDays } from "@/lib/reglas/semana";
import { createClient } from "@/lib/supabase/client";
import type { Brand } from "@/lib/tenant";
import { firmaValida } from "@/lib/usuarios";
import { cn } from "@/lib/utils";
import { FirmaDedo } from "./firma-dedo";

const dm = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });
const d = (iso: string) => dm.format(new Date(`${iso}T00:00:00Z`)).replace(".", "");

/** "Semana del 9 al 15 nov" (o "30 oct al 5 nov" si cruza de mes). */
const semana = (week: string) => {
  const days = weekDays(week);
  const [from, to] = [d(days[0]), d(days[6])];
  return `Semana del ${from.split(" ")[1] === to.split(" ")[1] ? from.split(" ")[0] : from} al ${to}`;
};

const nowText = (timezone: string) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: timezone })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  return `${p.day} ${p.month.replace(".", "")} ${p.year}, ${p.hour}:${p.minute}`;
};

export function Buzon({ recibos: initial, restaurantId, userId, restaurantName, brand, fiscal, timezone }: {
  recibos: ReciboData[];
  restaurantId: string;
  userId: string;
  restaurantName: string;
  brand: Brand;
  fiscal: Fiscal;
  timezone: string;
}) {
  const [recibos, setRecibos] = useState(initial);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = recibos.find((r) => r.id === openId);

  if (open) {
    return (
      <Detalle
        key={open.id}
        recibo={open}
        restaurantId={restaurantId}
        userId={userId}
        restaurantName={restaurantName}
        brand={brand}
        fiscal={fiscal}
        timezone={timezone}
        onBack={() => setOpenId(null)}
        onSigned={(firma) => setRecibos((rs) => rs.map((r) => (r.id === open.id ? { ...r, firma } : r)))}
      />
    );
  }

  if (recibos.length === 0) return <p className="surface p-6 text-center text-muted-foreground">Todavía no tienes recibos</p>;

  return (
    <ul className="grid gap-3">
      {recibos.map((r) => (
        <li key={r.id}>
          <button
            type="button"
            onClick={() => setOpenId(r.id)}
            className="surface tocable flex min-h-14 w-full items-center justify-between gap-3 p-4 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="min-w-0">
              <span className="block font-medium">{semana(r.week)}</span>
              <span className="block text-sm text-muted-foreground tabular-nums">{money(r.total)}</span>
            </span>
            <span
              className={cn(
                "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium",
                r.firma ? "bg-ok/15 text-[color-mix(in_oklab,var(--ok)_60%,black)]" : r.propinaPagada ? "bg-ref/20 text-[color-mix(in_oklab,var(--ref)_60%,black)]" : "bg-muted text-muted-foreground",
              )}
            >
              {r.firma ? "Firmado" : r.propinaPagada ? "Por firmar" : "Propina el martes"}
            </span>
            <ChevronRight className="size-4 shrink-0 text-brand" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

function Detalle({ recibo, restaurantId, userId, restaurantName, brand, fiscal, timezone, onBack, onSigned }: {
  recibo: ReciboData;
  restaurantId: string;
  userId: string;
  restaurantName: string;
  brand: Brand;
  fiscal: Fiscal;
  timezone: string;
  onBack: () => void;
  onSigned: (firma: NonNullable<ReciboData["firma"]>) => void;
}) {
  const router = useRouter();
  const { restaurante } = useParams<{ restaurante: string }>();
  const [typed, setTyped] = useState("");
  const [png, setPng] = useState<Blob | null>(null);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false); // el estado llega tarde: el ref frena el doble toque
  const [fallidos, setFallidos] = useState(0); // al tercer intento la ruta firma igual y lo deja para Andrés
  const [lienzo, setLienzo] = useState(0); // cambia la key de FirmaDedo para limpiarlo
  const [aviso, setAviso] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [making, setMaking] = useState(false);
  const nombre = typed.trim().replace(/\s+/g, " "); // lo mismo que normaliza la RPC: vista previa y texto guardado iguales
  const valid = firmaValida(nombre, recibo.nombre);
  const mal = nombre.split(" ").length >= 2 && !valid;

  // La ruta compara la firma con su INE antes de firmar (firmar_recibo de siempre).
  async function firmar() {
    // El nombre se valida antes de subir: el PNG ya no se puede borrar del bucket.
    if (sendingRef.current || !valid || !png) return;
    sendingRef.current = true;
    setSending(true);
    setAviso(null);
    const ruta = `${restaurantId}/${userId}/${crypto.randomUUID()}.png`;
    const up = await createClient().storage.from("firmas").upload(ruta, png, { contentType: "image/png" });
    const j = up.error
      ? null
      : await fetch("/api/firmas/firmar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: restaurante, recibo: recibo.id, nombre, firma: ruta, intento: fallidos + 1 }),
        })
          .then((r) => r.json())
          .catch(() => ({ error: null }));
    sendingRef.current = false;
    setSending(false);
    if (!j) return void toast.error("No se pudo subir tu firma. Intenta de nuevo.");
    if (j.ok === false) {
      setFallidos((n) => n + 1);
      setAviso(j.mensaje);
      setPng(null);
      setLienzo((k) => k + 1);
      return;
    }
    if (!j.ok) return void toast.error(j.error || "No se pudo firmar. Intenta de nuevo.");
    toast(j.mensaje);
    onSigned({ nombre: j.signed_name, fecha: j.signed_at, ruta, url: URL.createObjectURL(png) });
    router.refresh();
  }

  async function prepararPdf() {
    if (making) return;
    setMaking(true);
    try {
      const { recibosPdfFile } = await import("@/components/finanzas/recibos-pdf");
      setFile(await recibosPdfFile({ restaurant: restaurantName, brand, recibos: [recibo], fiscal }));
    } catch {
      toast.error("No se pudo preparar el PDF. Intenta de nuevo.");
    } finally {
      setMaking(false);
    }
  }

  return (
    <div className="grid gap-4">
      <Button variant="ghost" className="min-h-11 justify-self-start" onClick={onBack}>
        <ChevronLeft strokeWidth={1.75} aria-hidden />
        Mis recibos
      </Button>
      <ReciboVista recibo={recibo} restaurant={restaurantName} brand={brand} fiscal={fiscal} />
      {!recibo.firma && recibo.propinaPagada && (
        <form
          className="surface grid gap-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void firmar();
          }}
        >
          <h2 className="font-medium">Firmar aquí</h2>
          <label className="grid gap-1.5 text-sm">
            <span className="text-muted-foreground">Escribe tu nombre completo</span>
            <Input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="name"
              maxLength={80}
              className="h-11"
              aria-invalid={mal || undefined}
              aria-describedby={mal ? "firma-error" : undefined}
            />
            {mal && (
              <span id="firma-error" role="alert" className="text-destructive">
                Escribe tu nombre completo, como aparece en tu identificación. Debe incluir «{recibo.nombre.trim().split(/\s+/)[0]}».
              </span>
            )}
          </label>
          <div className="min-h-20 border-b border-foreground px-1 pb-1">
            <p className="font-firma break-words text-[28px] leading-tight" aria-hidden={!nombre}>
              {nombre || "\u00a0"}
            </p>
            {nombre && <p className="text-xs text-muted-foreground tabular-nums">{nowText(timezone)}</p>}
          </div>
          <FirmaDedo key={lienzo} onChange={setPng} />
          <Button type="submit" className="min-h-11" disabled={!valid || !png || sending}>
            {sending && <Loader2 className="animate-spin" strokeWidth={1.75} aria-hidden />}
            Enviar firma
          </Button>
          <p role="status" className={cn("text-sm", aviso && "font-medium text-destructive")}>
            {sending ? "Revisando tu firma…" : aviso}
          </p>
        </form>
      )}
      {recibo.propinaPagada && (
        <Button variant="outline" className="min-h-11" onClick={prepararPdf} disabled={making}>
          {making ? <Loader2 className="animate-spin" strokeWidth={1.75} aria-hidden /> : <FileText strokeWidth={1.75} aria-hidden />}
          Mi recibo en PDF
        </Button>
      )}
      {file && <PdfReady file={file} title="Recibo listo" whatsapp={`Mi recibo de nómina – ${semana(recibo.week)}`} onClose={() => setFile(null)} />}
    </div>
  );
}
