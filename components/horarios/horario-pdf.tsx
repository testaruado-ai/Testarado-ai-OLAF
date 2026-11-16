import { Document, Image as PdfImage, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import { registerPdfFonts } from "@/lib/pdf-fonts";
import type { Brand } from "@/lib/tenant";
import { longDateEs } from "../vinos/order-doc";
import { CIERRE, areaGroups, fmtTime, horarioFileName, weekdayEs, type Person, type Shift } from "./horario";

export type HorarioPdfProps = {
  restaurant: string;
  brand: Brand;
  kind: "dia" | "semana" | "mes";
  days: string[]; // 1, 7 o 28 (mes = 4 semanas, una hoja por semana)
  closed: boolean[];
  people: Person[];
  shifts: Shift[];
};

const MUTED = "#6B6860";
const HAIR = "#DDD9CF";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const s = StyleSheet.create({
  page: { paddingTop: 28, paddingHorizontal: 40, paddingBottom: 52, fontFamily: "Inter", fontSize: 9, color: "#1F1D18" },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  brandBox: { flexShrink: 1, paddingRight: 24 },
  logo: { width: 150, height: 30, objectFit: "contain", objectPosition: "left" },
  wordmark: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 24, lineHeight: 1.15 },
  letterhead: { marginTop: 8, fontSize: 8, color: MUTED },
  docBox: { width: 300, alignItems: "flex-end" },
  kicker: { fontSize: 8, fontWeight: 600, letterSpacing: 1.6 },
  date: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 13, marginTop: 4, width: 300, textAlign: "right" },
  rule: { height: 1.5, marginTop: 14, marginBottom: 8 },
  // Espacio arriba y no abajo: un margen inferior cuenta al decidir si la seccion cabe y la mandaba entera a la hoja 2.
  gap: { marginTop: 8 },
  band: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingVertical: 4, paddingHorizontal: 8 },
  bandTitle: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 12 },
  bandCount: { fontSize: 8, color: MUTED },
  cols: { flexDirection: "row", alignItems: "flex-end", paddingVertical: 4, paddingHorizontal: 8, borderBottomWidth: 0.5, borderBottomColor: HAIR },
  colLabel: { fontSize: 7.5, fontWeight: 600, letterSpacing: 1, color: MUTED },
  colSub: { fontSize: 6.5, letterSpacing: 0.8, color: MUTED, marginTop: 1 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 2, paddingHorizontal: 8, borderBottomWidth: 0.5, borderBottomColor: HAIR },
  name: { fontWeight: 600, fontSize: 10 },
  cell: { alignItems: "center", fontSize: 9.5, lineHeight: 1.1 },
  rest: { color: MUTED, textAlign: "center", fontSize: 14, fontWeight: 600 },
  center: { textAlign: "center" },
  closedBody: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 18, textAlign: "center", marginTop: 60, color: MUTED },
  resting: { marginTop: 14, fontSize: 10, color: MUTED },
  pageNo: { position: "absolute", right: 40, bottom: 26, width: 90, height: 14, textAlign: "right", fontSize: 7.5, color: MUTED },
  footer: { position: "absolute", left: 40, right: 40, bottom: 26, height: 22, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 0.5, borderTopColor: HAIR, paddingTop: 8, fontSize: 7.5, color: MUTED },
});

// Anchos compartidos por encabezado y filas (semana: nombre + 7 dias + dias; dia: nombre + entrada + salida).
const W = { name: "15%", day: "11.7%", total: "3.1%" };
const WD = { name: "50%", time: "25%" };

function Out({ end, brand, style }: { end: string | null; brand: Brand; style?: { fontSize: number } }) {
  return end === null ? <Text style={{ color: brand.primary, fontWeight: 600, ...style }}>{CIERRE}</Text> : <Text style={style}>{fmtTime(end)}</Text>;
}

// "/" = el dia todavia no tiene ningun turno; "·" = ese dia descansa.
function WeekCell({ shift, brand, closed, planned }: { shift?: Shift; brand: Brand; closed: boolean; planned: boolean }) {
  if (closed || !shift) return <Text style={[s.rest, { width: W.day }]}>{closed ? "—" : planned ? "·" : "/"}</Text>;
  return (
    <View style={[s.cell, { width: W.day }]}>
      <Text>{fmtTime(shift.starts_at)}</Text>
      <Out end={shift.ends_at} brand={brand} />
    </View>
  );
}

function Group({ g, first, brand, children }: { g: ReturnType<typeof areaGroups>[number]; first: boolean; brand: Brand; children: React.ReactNode }) {
  const split = first || g.people.length > 10; // <=10 filas siempre caben en una hoja; el primer grupo nunca deja la hoja 1 vacia
  const n = g.people.length;
  return (
    <View style={first ? undefined : s.gap} wrap={split}>
      <View style={[s.band, { backgroundColor: brand.cream }]} minPresenceAhead={split ? 90 : undefined}>
        <Text style={[s.bandTitle, { color: brand.primary }]}>{g.label}</Text>
        <Text style={s.bandCount}>{`${n} ${n === 1 ? "persona" : "personas"}`}</Text>
      </View>
      {children}
    </View>
  );
}

function rangeText(week: boolean, first: string, last: string) {
  return week
    ? (first.slice(5, 7) === last.slice(5, 7) ? `${Number(first.slice(8))}` : longDateEs(first).replace(/ de \d{4}$/, "")) + " al " + longDateEs(last)
    : `${cap(weekdayEs(first))} ${longDateEs(first)}`;
}

function HorarioPage({ restaurant, brand, kind, days, closed, people, shifts }: HorarioPdfProps) {
  const week = kind !== "dia";
  const first = days[0];
  const last = days[days.length - 1];
  const dateText = rangeText(week, first, last);
  const letterhead = [brand.address, brand.phone, brand.email].filter(Boolean).join(" · ");
  const at = new Map(shifts.map((x) => [`${x.staff_id}|${x.day}`, x]));
  // El horario del dia lista solo a quien trabaja; los demas van en "Descansan".
  const groups = areaGroups(week ? people : people.filter((p) => at.has(`${p.id}|${first}`)));
  const dayClosed = !week && closed[0];
  const planned = new Set(shifts.map((x) => x.day));
  const dayEmpty = !week && !dayClosed && !planned.has(first);

  const weekHeader = (
    <View style={s.cols} wrap={false} fixed>
      <Text style={[s.colLabel, { width: W.name }]}>NOMBRE</Text>
      {days.map((d, i) => (
        <View key={d} style={{ width: W.day, alignItems: "center" }}>
          <Text style={s.colLabel}>{`${weekdayEs(d).slice(0, 3).toUpperCase()} ${Number(d.slice(8))}`}</Text>
          {closed[i] ? <Text style={s.colSub}>CERRADO</Text> : null}
        </View>
      ))}
      <Text style={[s.colLabel, s.center, { width: W.total }]}>DÍAS</Text>
    </View>
  );
  const dayHeader = (
    <View style={s.cols} wrap={false} fixed>
      <Text style={[s.colLabel, { width: WD.name }]}>NOMBRE</Text>
      <Text style={[s.colLabel, { width: WD.time }]}>ENTRADA</Text>
      <Text style={[s.colLabel, { width: WD.time }]}>SALIDA</Text>
    </View>
  );

  const resting = !week && !dayClosed && !dayEmpty ? people.filter((p) => !at.has(`${p.id}|${first}`)).map((p) => p.name) : [];

  return (
      <Page size="LETTER" orientation={week ? "landscape" : "portrait"} style={s.page}>
        <View style={s.footer} fixed>
          <Text>{`${restaurant} · Horario · ${dateText}`}</Text>
        </View>
        {/* el render de paginas solo funciona en un Text fixed directo de la Page */}
        <Text style={s.pageNo} fixed render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        <View style={s.head}>
          <View style={s.brandBox}>
            {brand.logo_url ? <PdfImage src={brand.logo_url} style={s.logo} /> : <Text style={[s.wordmark, { color: brand.primary }]}>{restaurant}</Text>}
            {letterhead ? <Text style={s.letterhead}>{letterhead}</Text> : null}
          </View>
          <View style={s.docBox}>
            <Text style={[s.kicker, { color: brand.primary }]}>{week ? "HORARIO SEMANAL" : "HORARIO DEL DÍA"}</Text>
            <Text style={s.date}>{dateText}</Text>
          </View>
        </View>
        <View style={[s.rule, { backgroundColor: brand.primary }]} />
        {dayClosed || dayEmpty ? null : week ? weekHeader : dayHeader}
        {dayClosed || dayEmpty ? (
          <Text style={s.closedBody}>{dayClosed ? "Cerrado" : "Sin horario todavía"}</Text>
        ) : (
          groups.map((g, i) => (
            <Group key={g.area} g={g} first={i === 0} brand={brand}>
              {g.people.map((p) => (
                <View key={p.id} style={[s.row, week ? {} : { paddingVertical: 7 }]} wrap={false}>
                  <Text style={[s.name, { width: week ? W.name : WD.name, paddingRight: 6 }]}>{p.name}</Text>
                  {week ? (
                    <>
                      {days.map((d, k) => (
                        <WeekCell key={d} shift={at.get(`${p.id}|${d}`)} brand={brand} closed={closed[k]} planned={planned.has(d)} />
                      ))}
                      <Text style={[s.center, { width: W.total }]}>{days.filter((d, k) => !closed[k] && at.has(`${p.id}|${d}`)).length}</Text>
                    </>
                  ) : (
                    <>
                      <Text style={{ width: WD.time, fontSize: 12 }}>{fmtTime(at.get(`${p.id}|${first}`)!.starts_at)}</Text>
                      <View style={{ width: WD.time }}>
                        <Out end={at.get(`${p.id}|${first}`)!.ends_at} brand={brand} style={{ fontSize: 12 }} />
                      </View>
                    </>
                  )}
                </View>
              ))}
            </Group>
          ))
        )}
        {resting.length ? <Text style={s.resting}>{`Descansan: ${resting.join(", ")}`}</Text> : null}
      </Page>
  );
}

export function HorarioPdf(props: HorarioPdfProps) {
  const { restaurant, kind, days, closed } = props;
  const n = kind === "mes" ? 4 : 1;
  const size = days.length / n;
  return (
    <Document title={`Horario – ${restaurant} – ${rangeText(kind !== "dia", days[0], days[days.length - 1])}`} author={restaurant}>
      {Array.from({ length: n }, (_, k) => (
        <HorarioPage key={k} {...props} days={days.slice(k * size, (k + 1) * size)} closed={closed.slice(k * size, (k + 1) * size)} />
      ))}
    </Document>
  );
}

/** Lista para compartir: el File se arma antes del tap en "Compartir" (iOS exige gesto reciente). */
export async function horarioPdfFile(props: HorarioPdfProps): Promise<File> {
  registerPdfFonts("/fonts");
  const blob = await pdf(<HorarioPdf {...props} />).toBlob();
  return new File([blob], horarioFileName(props.restaurant, props.days[0], props.kind), { type: "application/pdf" });
}
