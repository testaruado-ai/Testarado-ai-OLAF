import type { ReactNode } from "react";
import { Banknote, BadgeMinus, CircleAlert, CircleCheck, GlassWater, History, ListChecks, PackageX, UserCheck, Wine, type LucideIcon } from "lucide-react";
import { areaNombre } from "@/lib/actividad";
import { money } from "@/lib/format";
import { porRevisar, sinDatos, type Resumen } from "@/lib/resumen-reglas";

function Tarjeta({ icono: Icono, titulo, children }: { icono: LucideIcon; titulo: string; children: ReactNode }) {
  return (
    <section className="surface grid gap-2 p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><Icono className="size-5 text-muted-foreground" strokeWidth={1.75} aria-hidden />{titulo}</h3>
      <div className="grid gap-1 text-sm">{children}</div>
    </section>
  );
}

const Fila = ({ children }: { children: ReactNode }) => <p>{children}</p>;
const Tenue = ({ children }: { children: ReactNode }) => <p className="text-muted-foreground">{children}</p>;

export function ResumenDia({ r }: { r: Resumen }) {
  if (sinDatos(r)) {
    return <section className="surface px-4 py-6 text-sm text-muted-foreground">Día cerrado.</section>;
  }
  const revisar = porRevisar(r);
  const { venta, corte } = r;
  return (
    <div className="grid gap-3">
      <h2 className="text-base font-semibold">Resumen del día</h2>

      {revisar.length ? (
        <section className="surface grid gap-2 border-l-4 border-ref p-4" aria-label="Lo que hay que revisar">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ref"><CircleAlert className="size-5" strokeWidth={1.75} aria-hidden />Lo que hay que revisar</h3>
          <ul className="grid gap-1 text-sm">{revisar.map((t) => <li key={t}>{t}</li>)}</ul>
        </section>
      ) : (
        <section className="surface flex items-center gap-2 p-4 text-sm font-semibold text-ok">
          <CircleCheck className="size-5" strokeWidth={1.75} aria-hidden />Todo en orden
        </section>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <Tarjeta icono={Banknote} titulo="Venta y caja">
          {venta ? <Fila>Venta: <b>{money(venta.total)}</b></Fila> : <Tenue>Sin venta registrada.</Tenue>}
          {venta?.pasada != null && <Tenue>Mismo día de la semana pasada: {money(venta.pasada)}</Tenue>}
          {corte
            ? <Fila>Corte {corte.estado}: {money(corte.total)}{corte.por ? ` · subido por ${corte.por}` : ""}{corte.hora ? ` a las ${corte.hora}` : ""}</Fila>
            : <Tenue>Sin corte.</Tenue>}
          <Fila>Gastos: {r.gastos.n} · {money(r.gastos.total)}</Fila>
        </Tarjeta>

        <Tarjeta icono={UserCheck} titulo="Llegadas">
          {r.llegadas.length ? r.llegadas.map((l) => (
            <Fila key={l.nombre}>
              {l.nombre}: {l.entrada ? `entró ${l.entrada}${l.tarde ? " (tarde)" : ""}` : l.sinEntrada ? "no marcó entrada" : "aún sin entrada"}
              {l.entrada && ` · ${l.salida ? `salió ${l.salida}` : "sin salida"}`}
            </Fila>
          )) : <Tenue>Nadie con turno.</Tenue>}
        </Tarjeta>

        <Tarjeta icono={ListChecks} titulo="Tareas">
          {r.tareas.length ? r.tareas.map((t) => (
            <div key={t.area}>
              <Fila>{areaNombre(t.area)}: {t.hechas} de {t.total}</Fila>
              {t.faltan.length > 0 && <Tenue>Faltan: {t.faltan.join(", ")}</Tenue>}
            </div>
          )) : <Tenue>No hay tareas activas.</Tenue>}
        </Tarjeta>

        <Tarjeta icono={PackageX} titulo="Faltantes">
          <Fila>Reportados: {r.faltantes.reportados} · Aprobados: {r.faltantes.aprobados} · Resueltos: {r.faltantes.resueltos}</Fila>
          <Fila>Por aprobar: {r.faltantes.porAprobar}</Fila>
        </Tarjeta>

        <Tarjeta icono={GlassWater} titulo="Barra">
          <Fila>Productos contados: {r.barra.contados}</Fila>
        </Tarjeta>

        <Tarjeta icono={Wine} titulo="Vinos">
          <Fila>Botellas recibidas: {r.vinos.recibidas}</Fila>
          <Fila>Nuevos: {r.vinos.nuevos} · Quitados: {r.vinos.quitados}</Fila>
          <Fila>Pedidos con botellas sin llegar: {r.vinos.pedidosConFaltantes}</Fila>
        </Tarjeta>

        <Tarjeta icono={History} titulo="Cambios">
          {r.cambios.length
            ? r.cambios.map((c, i) => <Fila key={i}><span className="text-muted-foreground">{c.hora}</span> {c.quien} {c.frase}</Fila>)
            : <Tenue>Sin cambios delicados.</Tenue>}
        </Tarjeta>

        <Tarjeta icono={BadgeMinus} titulo="Descuentos a la propina">
          {r.descuentos.length
            ? r.descuentos.map((d, i) => <Fila key={i}>{d.nota}: {money(d.monto)}</Fila>)
            : <Tenue>Sin descuentos.</Tenue>}
        </Tarjeta>
      </div>
    </div>
  );
}
