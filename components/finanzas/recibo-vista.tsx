import { money } from "@/lib/format";
import { conLetra } from "@/lib/reglas/letra";
import { weekDays } from "@/lib/reglas/semana";
import type { Brand } from "@/lib/tenant";
import { weekWhen } from "../horarios/horario";
import { desglose, firmadoTexto, recibiTexto, type Estado, type Fiscal, type ReciboData } from "./recibo";

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const wd = new Intl.DateTimeFormat("es-MX", { weekday: "short", timeZone: "UTC" });
const weekday = (d: string) => wd.format(new Date(`${d}T00:00:00Z`)).replace(".", "");
export const LEYENDA: [Estado, string][] = [["completo", "Asistió completo"], ["medio", "Medio turno"], ["descanso", "Descanso (se paga)"], ["falta", "Faltó"]];
const ESTADO = Object.fromEntries(LEYENDA) as Record<Estado, string>;

/** Lleno = completo, medio = medio turno, aro = descanso pagado, cruz = falta. */
export function Dot({ estado, color }: { estado: Estado; color: string }) {
  if (estado === "completo") return <span className="size-3.5 rounded-full" style={{ backgroundColor: color }} aria-hidden />;
  if (estado === "medio")
    return <span className="size-3.5 rounded-full border-[1.5px]" style={{ borderColor: color, background: `linear-gradient(90deg, ${color} 50%, transparent 50%)` }} aria-hidden />;
  if (estado === "descanso") return <span className="size-3.5 rounded-full border-[1.5px]" style={{ borderColor: color }} aria-hidden />;
  return <span className="text-sm leading-none font-semibold text-down" aria-hidden>×</span>;
}

/** Mismo contenido que el PDF. La forma de firmar la agrega quien lo usa, junto a este bloque. */
export function ReciboVista({ recibo: r, restaurant, brand, fiscal }: { recibo: ReciboData; restaurant: string; brand: Brand; fiscal?: Fiscal }) {
  const when = weekWhen(weekDays(r.week));
  const d = desglose(r);
  const bloques: [string, number, string[]][] = [["Sueldo de la semana", r.nomina, d.sueldo]];
  if (d.propina) bloques.push(["Propina de la semana", r.propina, d.propina]);
  const kicker = "text-xs font-semibold tracking-wider";
  return (
    <article className="surface grid gap-4 p-4 tabular-nums">
      <header className="grid gap-1">
        <p className={kicker} style={{ color: brand.primary }}>RECIBO DE NÓMINA Y PROPINAS</p>
        <p className="font-semibold">{restaurant}</p>
        {fiscal?.razon_social && <p className="text-xs text-muted-foreground">{fiscal.razon_social}</p>}
        {fiscal?.rfc && <p className="text-xs text-muted-foreground">RFC {fiscal.rfc}</p>}
        <p className="text-sm text-muted-foreground">{cap(when)}</p>
      </header>
      <dl className="grid grid-cols-2 gap-2 border-t border-border pt-3 text-sm">
        <div><dt className="text-xs text-muted-foreground">Nombre</dt><dd className="font-semibold">{r.nombre}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Área</dt><dd>{r.area ? cap(r.area) : "—"}</dd></div>
      </dl>

      <section className="grid gap-2" aria-label="Tu semana">
        <p className={`${kicker} text-muted-foreground`}>TU SEMANA</p>
        {d.semana && (
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {LEYENDA.map(([e, texto]) => (
              <span key={e} className="inline-flex items-center gap-1.5"><span className="flex size-3.5 items-center justify-center"><Dot estado={e} color={brand.primary} /></span>{texto}</span>
            ))}
          </p>
        )}
        {d.semana && (
          <ul className="grid max-w-md grid-cols-7 gap-1 text-center text-xs">
            {d.semana.map(({ day, estado }) => (
              <li key={day} className="grid justify-items-center gap-1">
                <span className="text-muted-foreground">{weekday(day)}</span>
                <span>{Number(day.slice(8))}</span>
                <span className="flex size-3.5 items-center justify-center"><Dot estado={estado} color={brand.primary} /></span>
                <span className="sr-only">{ESTADO[estado]}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-sm font-medium">{d.asistencias}</p>
        {d.detalle && <p className="-mt-1 text-sm text-muted-foreground">{d.detalle}</p>}
      </section>

      {!r.propinaPagada && <p className="rounded-lg border border-border p-3 text-sm text-muted-foreground">Tu propina se muestra el martes, cuando se paga.</p>}
      <div className={`grid gap-3 ${bloques.length > 1 ? "sm:grid-cols-2" : ""}`}>
        {bloques.map(([titulo, monto, lineas]) => (
          <section key={titulo} className="grid content-start gap-1 rounded-lg border border-border p-3">
            <p className="flex justify-between gap-3 font-semibold"><span>{titulo}</span><span>{money(monto)}</span></p>
            {lineas.map((l) => <p key={l} className="text-sm text-muted-foreground">{l}</p>)}
          </section>
        ))}
      </div>

      {r.propinaPagada && (
      <div className="grid gap-1 rounded-lg px-4 py-3" style={{ backgroundColor: brand.cream }}>
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div>
            <p className={kicker} style={{ color: brand.primary }}>TOTAL A RECIBIR ESTA SEMANA</p>
            {d.suma && <p className="text-sm text-muted-foreground">{d.suma}</p>}
          </div>
          <p className="text-3xl font-bold">{money(r.total)}</p>
        </div>
        <p className="text-right text-xs text-muted-foreground">{`(${conLetra(r.total)})`}</p>
      </div>
      )}

      {r.propinaPagada ? <p className="text-sm">{recibiTexto(r, restaurant, when, fiscal)}</p> : <p className="text-sm">Podrás firmar cuando se pague tu propina.</p>}
      {r.firma ? (
        <div className="grid justify-items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- liga firmada temporal del bucket privado */}
          {r.firma.url && <img src={r.firma.url} alt={`Firma de ${r.firma.nombre}`} className="h-20 max-w-full object-contain" />}
          {/* Con firma dibujada, el nombre va en letra normal bajo la línea; sin ella (recibos viejos), en cursiva como antes. */}
          <div className="w-full border-t border-foreground pt-2">
            <p className={r.firma.url ? "font-semibold" : "font-firma text-[28px] leading-tight"}>{r.firma.nombre}</p>
            <p className="text-xs text-muted-foreground">{firmadoTexto(r.firma.fecha)}</p>
          </div>
        </div>
      ) : (
        <div className="mt-6 border-t border-foreground pt-1 text-center text-xs text-muted-foreground">Firma</div>
      )}
    </article>
  );
}
