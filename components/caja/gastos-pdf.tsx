import { Document, Image as PdfImage, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { resumenGastos, type Gasto } from "@/lib/caja";
import { money } from "@/lib/format";
import { weekDays } from "@/lib/reglas/semana";
import type { Brand } from "@/lib/tenant";
import { weekWhen } from "../horarios/horario";

export type GastosPdfProps = { restaurant: { name: string; brand: Brand }; semana: string; gastos: Gasto[] };

const MUTED = "#6B6860";
const HAIR = "#DDD9CF";

const s = StyleSheet.create({
  page: { paddingTop: 28, paddingHorizontal: 40, paddingBottom: 52, fontFamily: "Inter", fontSize: 9, color: "#1F1D18", fontFeatureSettings: ["tnum"] },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  logo: { width: 150, height: 30, objectFit: "contain", objectPosition: "left" },
  wordmark: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 24, lineHeight: 1.15 },
  title: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 14, marginTop: 14 },
  rule: { height: 1.5, marginTop: 10, marginBottom: 8 },
  section: { marginTop: 10 },
  sectionName: { fontWeight: 600, fontSize: 10, paddingVertical: 4 },
  row: { flexDirection: "row", paddingVertical: 5, paddingHorizontal: 4, borderBottomWidth: 0.5, borderBottomColor: HAIR },
  day: { width: 70, color: MUTED },
  concept: { flex: 1, paddingRight: 8 },
  amount: { width: 90, textAlign: "right" },
  sub: { flexDirection: "row", justifyContent: "flex-end", paddingVertical: 4, paddingHorizontal: 4, fontWeight: 600 },
  total: { flexDirection: "row", justifyContent: "flex-end", marginTop: 16, fontSize: 11, fontWeight: 600 },
  empty: { marginTop: 20, color: MUTED },
  footer: { position: "absolute", left: 40, right: 40, bottom: 26, borderTopWidth: 0.5, borderTopColor: HAIR, paddingTop: 8, fontSize: 7.5, color: MUTED },
});

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const diaCorto = (iso: string) => `${DIAS[new Date(`${iso}T00:00:00Z`).getUTCDay()]} ${Number(iso.slice(8))}`;

/** Secciones del PDF (categorias y luego vales) y titulo; aparte del render para poder probarlas. */
export function gastosPdfDatos(semana: string, gastos: Gasto[]) {
  const r = resumenGastos(gastos);
  const secciones = [
    ...r.categorias.map((c) => ({ nombre: c.categoria, total: c.total, gastos: c.gastos })),
    ...(r.vales.gastos.length ? [{ nombre: "Vales de tarjeta", total: r.vales.total, gastos: r.vales.gastos }] : []),
  ];
  return { titulo: `Gastos de la ${weekWhen(weekDays(semana))}`, secciones, total: r.total };
}

export function GastosPdf({ restaurant, semana, gastos }: GastosPdfProps) {
  const { name, brand } = restaurant;
  const d = gastosPdfDatos(semana, gastos);
  return (
    <Document title={`${d.titulo} – ${name}`} author={name}>
      <Page size="LETTER" style={s.page}>
        <View style={s.footer} fixed>
          <Text>{`${name} · Gastos · ${weekWhen(weekDays(semana))}`}</Text>
        </View>
        <View style={s.head}>
          {brand.logo_url ? <PdfImage src={brand.logo_url} style={s.logo} /> : <Text style={[s.wordmark, { color: brand.primary }]}>{name}</Text>}
        </View>
        <Text style={s.title}>{d.titulo}</Text>
        <View style={[s.rule, { backgroundColor: brand.primary }]} />
        {d.secciones.length === 0 && <Text style={s.empty}>Sin gastos esta semana.</Text>}
        {d.secciones.map((c) => (
          <View key={c.nombre} style={s.section}>
            <Text style={[s.sectionName, { color: brand.primary }]}>{c.nombre}</Text>
            {c.gastos.map((g) => (
              <View key={g.id} style={s.row} wrap={false}>
                <Text style={s.day}>{cap(diaCorto(g.day))}</Text>
                <Text style={s.concept}>{g.concepto}</Text>
                <Text style={s.amount}>{money(g.monto)}</Text>
              </View>
            ))}
            <View style={s.sub} wrap={false}>
              <Text style={{ marginRight: 12, color: MUTED }}>Subtotal</Text>
              <Text style={s.amount}>{money(c.total)}</Text>
            </View>
          </View>
        ))}
        {d.secciones.length > 0 && (
          <View style={s.total} wrap={false}>
            <Text style={{ marginRight: 12 }}>Total</Text>
            <Text style={s.amount}>{money(d.total)}</Text>
          </View>
        )}
      </Page>
    </Document>
  );
}
