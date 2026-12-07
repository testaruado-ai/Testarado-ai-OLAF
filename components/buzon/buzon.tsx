"use client";

import { useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { LiveRefresh } from "@/components/inicio/live-refresh";
import { ChevronLeft, ChevronRight, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { claveRecibo, conFirmasLocales, type Fiscal, type ReciboData } from "@/components/finanzas/recibo";
import { ReciboVista } from "@/components/finanzas/recibo-vista";
import { PdfReady } from "@/components/vinos/pdf-ready";
import { Button } from "@/components/ui/button";
import { money } from "@/lib/format";
import { weekDays } from "@/lib/reglas/semana";
import { createClient } from "@/lib/supabase/client";
import type { Brand } from "@/lib/tenant";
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

export function Buzon({ recibos: delServidor, restaurantId, userId, restaurantName, brand, fiscal }: {
  recibos: ReciboData[];
  restaurantId: string;
  userId: string;
  restaurantName: string;
  brand: Brand;
  fiscal: Fiscal;
}) {
  // Siempre lo que trae la página; aquí solo las firmas hechas en este aparato en esta visita (con su liga local).
  const [locales, setLocales] = useState<Record<string, NonNullable<ReciboData["firma"]>>>({});
  const recibos = conFirmasLocales(delServidor, locales);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = recibos.find((r) => claveRecibo(r) === openId);
  const router = useRouter();
  // En vivo (cuando te pagan, te marcan la propina o corrigen tu recibo) solo con la lista a la vista:
  // con un recibo abierto no se refresca, para no borrar una firma a medio dibujar. Al regresar a la lista se vuelve a leer.
  const vivo = <LiveRefresh restaurantId={restaurantId} tablas={["pulsos"]} temas={["nomina"]} />;

  if (open) {
    return (
      <Detalle
        key={claveRecibo(open)}
        recibo={open}
        restaurantId={restaurantId}
        userId={userId}
        restaurantName={restaurantName}
        brand={brand}
        fiscal={fiscal}
        onBack={() => {
          setOpenId(null);
          router.refresh();
        }}
        onSigned={(firma) => setLocales((l) => ({ ...l, [claveRecibo(open)]: firma }))}
      />
    );
  }

  if (recibos.length === 0) return <>{vivo}<p className="surface p-6 text-center text-muted-foreground">Todavía no tienes recibos</p></>;

  return (
    <>
    {vivo}
    <ul className="grid gap-3">
      {recibos.map((r) => (
        <li key={claveRecibo(r)}>
          <button
            type="button"
            onClick={() => setOpenId(claveRecibo(r))}
            className="surface tocable flex min-h-14 w-full items-center justify-between gap-3 p-4 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="min-w-0">
              <span className="block font-medium">{r.tipo === "propina" ? "Propina" : "Nómina"} · {semana(r.week)}</span>
              <span className="block text-sm text-muted-foreground tabular-nums">{money(r.monto)}</span>
            </span>
            <span
              className={cn(
                "shrink-0 rounded-full px-2.5 py-1 text-xs font-medium",
                r.firma ? "bg-ok/15 text-[color-mix(in_oklab,var(--ok)_60%,black)]" : "bg-ref/20 text-[color-mix(in_oklab,var(--ref)_60%,black)]",
              )}
            >
              {r.firma ? "Firmado" : "Por firmar"}
            </span>
            <ChevronRight className="size-4 shrink-0 text-brand" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
    </>
  );
}

function Detalle({ recibo, restaurantId, userId, restaurantName, brand, fiscal, onBack, onSigned }: {
  recibo: ReciboData;
  restaurantId: string;
  userId: string;
  restaurantName: string;
  brand: Brand;
  fiscal: Fiscal;
  onBack: () => void;
  onSigned: (firma: NonNullable<ReciboData["firma"]>) => void;
}) {
  const router = useRouter();
  const { restaurante } = useParams<{ restaurante: string }>();
  const [png, setPng] = useState<Blob | null>(null);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false); // el estado llega tarde: el ref frena el doble toque
  const [fallidos, setFallidos] = useState(0); // al tercer intento la ruta firma igual y lo deja para Andrés
  const [lienzo, setLienzo] = useState(0); // cambia la key de FirmaDedo para limpiarlo
  const [aviso, setAviso] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [making, setMaking] = useState(false);

  // Solo la firma dibujada (el recibo ya trae su nombre). La ruta la compara con su INE antes de firmar.
  async function firmar() {
    if (sendingRef.current || !png) return;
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
          body: JSON.stringify({ slug: restaurante, recibo: recibo.id, tipo: recibo.tipo, monto: recibo.monto, firma: ruta, intento: fallidos + 1 }),
        })
          .then(async (r) => ({ ...(await r.json()), status: r.status }))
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
    if (!j.ok) {
      toast.error(j.error || "No se pudo firmar. Intenta de nuevo.");
      if (j.status === 409) router.refresh(); // el monto cambió: la página lo trae nuevo y remonta la lista
      return;
    }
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
      {!recibo.firma && (
        <form
          className="surface grid gap-3 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void firmar();
          }}
        >
          <h2 className="font-medium">Firmar aquí</h2>
          <FirmaDedo key={lienzo} onChange={setPng} />
          <Button type="submit" className="min-h-11" disabled={!png || sending}>
            {sending && <Loader2 className="animate-spin" strokeWidth={1.75} aria-hidden />}
            Enviar firma
          </Button>
          <p role="status" className={cn("text-sm", aviso && "font-medium text-destructive")}>
            {sending ? "Revisando tu firma…" : aviso}
          </p>
        </form>
      )}
      <Button variant="outline" className="min-h-11" onClick={prepararPdf} disabled={making}>
        {making ? <Loader2 className="animate-spin" strokeWidth={1.75} aria-hidden /> : <FileText strokeWidth={1.75} aria-hidden />}
        Mi recibo en PDF
      </Button>
      {file && <PdfReady file={file} title="Recibo listo" whatsapp={`Mi recibo de ${recibo.tipo === "propina" ? "propina" : "nómina"} – ${semana(recibo.week)}`} onClose={() => setFile(null)} />}
    </div>
  );
}
