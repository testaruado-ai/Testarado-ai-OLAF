import { Circle, Document, G, Image as PdfImage, Page, Path, StyleSheet, Svg, Text, View, pdf } from "@react-pdf/renderer";
import { money, num } from "@/lib/format";
import { registerPdfFonts } from "@/lib/pdf-fonts";
import { conLetra } from "@/lib/reglas/letra";
import type { Brand } from "@/lib/tenant";
import { weekWhen } from "../horarios/horario";
import { weekDays } from "@/lib/reglas/semana";
import { nominaFileName } from "./cierre";
import { desglose, firmadoTexto, recibiTexto, type Estado, type Fiscal, type ReciboData } from "./recibo";

export type RecibosPdfProps = { restaurant: string; brand: Brand; recibos: ReciboData[]; fiscal?: Fiscal };

const INK = "#1F1D18";
const MUTED = "#6B6860";
const HAIR = "#DDD9CF";
// Carta vertical: 736 pt utiles entre margenes, dos recibos de media hoja cada uno.
const HALF = 368;

const s = StyleSheet.create({
  // tnum: cifras tabulares; ademas Inter ya no mete el punto bajo el 7 ("$4,477.37" se leia "$4,47737").
  page: { paddingVertical: 28, paddingHorizontal: 40, fontFamily: "Inter", fontSize: 9, color: INK, fontFeatureSettings: ["tnum"] },
  recibo: { height: HALF, paddingVertical: 12 },
  cut: { borderTopWidth: 0.75, borderTopColor: MUTED, borderStyle: "dashed" },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  brandBox: { flexShrink: 1, paddingRight: 16 },
  logo: { width: 110, height: 22, objectFit: "contain", objectPosition: "left" },
  wordmark: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 18, lineHeight: 1.15 },
  letterhead: { marginTop: 5, fontSize: 7, color: MUTED },
  docBox: { width: 230, alignItems: "flex-end" },
  kicker: { fontSize: 7.5, fontWeight: 600, letterSpacing: 1.4 },
  when: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 10.5, marginTop: 3, width: 230, textAlign: "right" },
  fiscal: { marginTop: 3, width: 230, textAlign: "right", fontSize: 7, color: MUTED }, // a la derecha: casi no agrega alto al encabezado
  rule: { height: 1.25, marginTop: 8, marginBottom: 8 },
  data: { flexDirection: "row", flexWrap: "wrap" },
  field: { width: "33.3%", marginBottom: 7 },
  label: { fontSize: 6.5, fontWeight: 600, letterSpacing: 1, color: MUTED },
  value: { fontSize: 10, marginTop: 2 },
  // Tu semana: 7 columnas en el tercer campo de datos.
  weekRow: { flexDirection: "row", marginTop: 3 },
  weekCol: { width: 24, alignItems: "center" },
  weekDay: { fontSize: 6.5, color: MUTED },
  weekNum: { fontSize: 7.5, marginTop: 1 },
  semanaRow: { flexDirection: "row", alignItems: "flex-end", marginTop: 3, marginBottom: 8 },
  legend: { flexDirection: "row", flexWrap: "wrap", alignItems: "center" },
  detalle: { fontSize: 7.5, color: MUTED, marginTop: 3 },
  blocks: { flexDirection: "row" },
  block: { flexGrow: 1, flexBasis: 0, borderWidth: 0.5, borderColor: HAIR, borderRadius: 4, padding: 7 },
  blockHead: { flexDirection: "row", justifyContent: "space-between", fontWeight: 600, fontSize: 9.5, marginBottom: 3 },
  blockLine: { fontSize: 7.5, color: MUTED, lineHeight: 1.35 },
  total: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", marginTop: 8, paddingVertical: 7, paddingHorizontal: 9, borderRadius: 4 },
  suma: { fontSize: 8, color: MUTED, marginTop: 2 },
  totalAmount: { fontWeight: 600, fontSize: 15, textAlign: "right" },
  letter: { marginTop: 2, fontSize: 7, color: MUTED, textAlign: "right" },
  text: { marginTop: 7, fontSize: 8.5, lineHeight: 1.4 },
  // Las dos lineas a la misma altura: los bloques se alinean por arriba.
  signs: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginTop: 12 },
  signsOpen: { marginTop: 30 }, // sin firmar: espacio para firmar a mano
  dateLine: { width: 150, borderTopWidth: 0.75, borderTopColor: INK, paddingTop: 3, alignItems: "center", fontSize: 7.5, color: MUTED },
  signed: { marginLeft: "auto" },
  // maxWidth = ancho de la linea: un nombre largo se corta en renglones y no se sale del bloque.
  firma: { fontFamily: "Firma", fontWeight: 600, fontSize: 20, textAlign: "center", marginBottom: 1, maxWidth: 220 },
  // PNG dibujado con el dedo, ya recortado al trazo; pisa un poco la línea, como una firma en papel.
  firmaImg: { width: 220, height: 40, objectFit: "contain", marginBottom: -6 },
  signsDibujo: { marginTop: 0 },
  signLine: { width: 220, borderTopWidth: 0.75, borderTopColor: INK, paddingTop: 3, alignItems: "center" },
});

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const wd = new Intl.DateTimeFormat("es-MX", { weekday: "short", timeZone: "UTC" });
const weekday = (d: string) => wd.format(new Date(`${d}T00:00:00Z`)).replace(".", "");

const LEYENDA: [Estado, string][] = [["completo", "Asistió completo"], ["medio", "Medio turno"], ["descanso", "Descanso (se paga)"], ["falta", "Faltó"]];

/** Lleno = completo, medio = medio turno, aro = descanso pagado, cruz = falta (el glifo ◐ no viene en Inter). */
function Dot({ estado, color }: { estado: Estado; color: string }) {
  return (
    <Svg width={8} height={8} viewBox="0 0 8 8" style={{ marginTop: 2 }}>
      {estado === "completo" ? (
        <Circle cx={4} cy={4} r={3.5} fill={color} />
      ) : estado === "medio" ? (
        <G>
          <Circle cx={4} cy={4} r={3.2} stroke={color} strokeWidth={0.75} fill="none" />
          <Path d="M4 0.5 A3.5 3.5 0 0 0 4 7.5 Z" fill={color} />
        </G>
      ) : estado === "descanso" ? (
        <Circle cx={4} cy={4} r={3.2} stroke={color} strokeWidth={0.75} fill="none" />
      ) : (
        <Path d="M1.5 1.5 L6.5 6.5 M6.5 1.5 L1.5 6.5" stroke="#C0493A" strokeWidth={1.1} />
      )}
    </Svg>
  );
}

function Recibo({ r, restaurant, brand, cut, fiscal }: { r: ReciboData; restaurant: string; brand: Brand; cut: boolean; fiscal?: Fiscal }) {
  const letterhead = [brand.address, brand.phone, brand.email].filter(Boolean).join(" · ");
  const when = weekWhen(weekDays(r.week));
  const d = desglose(r);
  const bloques: [string, number, string[]][] = [["Sueldo de la semana", r.nomina, d.sueldo]];
  if (d.propina) bloques.push(["Propina de la semana", r.propina, d.propina]);

  return (
    <View style={[s.recibo, cut ? s.cut : {}]} wrap={false}>
      <View style={s.head}>
        <View style={s.brandBox}>
          {brand.logo_url ? <PdfImage src={brand.logo_url} style={s.logo} /> : <Text style={[s.wordmark, { color: brand.primary }]}>{restaurant}</Text>}
          {letterhead ? <Text style={s.letterhead}>{letterhead}</Text> : null}
        </View>
        <View style={s.docBox}>
          <Text style={[s.kicker, { color: brand.primary }]}>RECIBO DE NÓMINA Y PROPINAS</Text>
          <Text style={s.when}>{cap(when)}</Text>
          {fiscal?.razon_social ? <Text style={s.fiscal}>{fiscal.razon_social}</Text> : null}
          {fiscal?.rfc ? <Text style={[s.fiscal, { marginTop: 1 }]}>{`RFC ${fiscal.rfc}`}</Text> : null}
        </View>
      </View>
      <View style={[s.rule, { backgroundColor: brand.primary }]} />
      <View style={s.data}>
        {(
          [
            ["NOMBRE", r.nombre],
            ["ÁREA", r.area ? cap(r.area) : "—"],
            [r.pagoFijo ? "DÍAS TRABAJADOS" : "ASISTENCIAS", num(r.dias)],
          ] as const
        ).map(([k, v]) => (
          <View key={k} style={s.field}>
            <Text style={s.label}>{k}</Text>
            <Text style={[s.value, k === "ÁREA" ? {} : { fontWeight: 600 }]}>{v}</Text>
          </View>
        ))}
      </View>
      {d.semana ? (
        <View>
          <Text style={s.label}>TU SEMANA</Text>
          <View style={s.semanaRow}>
            <View style={{ flexDirection: "row" }}>
              {d.semana.map(({ day, estado }) => (
                <View key={day} style={s.weekCol}>
                  <Text style={s.weekDay}>{weekday(day)}</Text>
                  <Text style={s.weekNum}>{Number(day.slice(8))}</Text>
                  <Dot estado={estado} color={brand.primary} />
                </View>
              ))}
            </View>
            <View style={{ flexGrow: 1, flexShrink: 1, marginLeft: 16 }}>
              <View style={s.legend}>
                {LEYENDA.map(([e, texto]) => (
                  <View key={e} style={[s.legend, { marginRight: 9 }]}>
                    <View style={{ marginTop: -2 }}><Dot estado={e} color={brand.primary} /></View>
                    <Text style={[s.weekDay, { marginLeft: 3 }]}>{texto}</Text>
                  </View>
                ))}
              </View>
              {d.detalle ? <Text style={s.detalle}>{d.detalle}</Text> : null}
            </View>
          </View>
        </View>
      ) : null}
      <View style={s.blocks}>
        {bloques.map(([titulo, monto, lineas], i) => (
          <View key={titulo} style={[s.block, i > 0 ? { marginLeft: 8 } : {}]}>
            <View style={s.blockHead}>
              <Text>{titulo}</Text>
              <Text>{money(monto)}</Text>
            </View>
            {lineas.map((l) => (
              <Text key={l} style={s.blockLine}>{l}</Text>
            ))}
          </View>
        ))}
      </View>
      <View style={[s.total, { backgroundColor: brand.cream }]}>
        <View>
          <Text style={[s.kicker, { color: brand.primary }]}>TOTAL A RECIBIR ESTA SEMANA</Text>
          {d.suma ? <Text style={s.suma}>{d.suma}</Text> : null}
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={s.totalAmount}>{money(r.total)}</Text>
          <Text style={s.letter}>{`(${conLetra(r.total)})`}</Text>
        </View>
      </View>
      <Text style={s.text}>{recibiTexto(r, restaurant, when, fiscal)}</Text>
      <View style={!r.firma ? [s.signs, s.signsOpen] : r.firma.url ? [s.signs, s.signsDibujo] : s.signs}>
        {r.firma ? (
          <View style={s.signed}>
            {r.firma.url ? <PdfImage src={r.firma.url} style={s.firmaImg} /> : <Text style={s.firma}>{r.firma.nombre}</Text>}
            <View style={s.signLine}>
              {r.firma.url ? <Text style={{ fontWeight: 600 }}>{r.firma.nombre}</Text> : null}
              <Text style={{ fontSize: 7.5, color: MUTED }}>{firmadoTexto(r.firma.fecha)}</Text>
              <Text style={{ fontSize: 7.5, color: MUTED }}>Firma de recibido</Text>
            </View>
          </View>
        ) : (
          <>
            <View style={s.dateLine}>
              <Text>Fecha</Text>
            </View>
            <View style={s.signLine}>
              <Text style={{ fontWeight: 600 }}>{r.nombre}</Text>
              <Text style={{ fontSize: 7.5, color: MUTED }}>Firma de recibido</Text>
            </View>
          </>
        )}
      </View>
    </View>
  );
}

export function RecibosPdf({ restaurant, brand, recibos, fiscal }: RecibosPdfProps) {
  const when = weekWhen(weekDays(recibos[0].week));
  return (
    <Document title={`Recibos de nómina y propinas – ${restaurant} – ${when}`} author={restaurant}>
      <Page size="LETTER" style={s.page}>
        {recibos.map((r, i) => (
          <Recibo key={r.id} r={r} restaurant={restaurant} brand={brand} cut={i % 2 === 1} fiscal={fiscal} />
        ))}
      </Page>
    </Document>
  );
}

/** El File se arma antes del tap en "Compartir" (iOS exige gesto reciente). */
export async function recibosPdfFile(props: RecibosPdfProps): Promise<File> {
  registerPdfFonts("/fonts");
  const blob = await pdf(<RecibosPdf {...props} />).toBlob();
  const [one] = props.recibos;
  // Un solo recibo es de la persona: lleva su nombre; varios, el del restaurante.
  const name = props.recibos.length === 1 ? nominaFileName(one.nombre, one.week, "Recibo") : nominaFileName(props.restaurant, one.week, "Recibos");
  return new File([blob], name, { type: "application/pdf" });
}
