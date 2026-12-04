import { Document, Image as PdfImage, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import { money } from "@/lib/format";
import { registerPdfFonts } from "@/lib/pdf-fonts";
import type { Brand } from "@/lib/tenant";
import { weekWhen } from "../horarios/horario";
import { bolsaLine, nominaFileName, type payTotals, type PayRow } from "./cierre";

export type NominaPdfProps = {
  restaurant: string;
  brand: Brand;
  days: string[];
  rows: PayRow[];
  totals: ReturnType<typeof payTotals>;
  pool: number; // neta, ya con descuentos
  grossPool?: number; // bolsa antes de descuentos
  deductions?: number;
  tipPct: number;
  pointValue: number;
  totalPoints: number;
  /** Venta y propinas de la semana: la base de la bolsa. */
  ingreso: number;
  fee?: number;
};

const MUTED = "#6B6860";
const HAIR = "#DDD9CF";

const s = StyleSheet.create({
  // tnum: cifras tabulares; ademas Inter ya no mete el punto bajo el 7 ("$4,477.37" se leia "$4,47737").
  page: { paddingTop: 28, paddingHorizontal: 40, paddingBottom: 52, fontFamily: "Inter", fontSize: 9, color: "#1F1D18", fontFeatureSettings: ["tnum"] },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  brandBox: { flexShrink: 1, paddingRight: 16 },
  logo: { width: 150, height: 30, objectFit: "contain", objectPosition: "left" },
  wordmark: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 24, lineHeight: 1.15 },
  letterhead: { marginTop: 8, fontSize: 8, color: MUTED },
  docBox: { width: 260, alignItems: "flex-end" },
  kicker: { fontSize: 8, fontWeight: 600, letterSpacing: 1.6 },
  date: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 12, marginTop: 4, width: 260, textAlign: "right" },
  rule: { height: 1.5, marginTop: 14, marginBottom: 8 },
  cols: { flexDirection: "row", alignItems: "flex-end", paddingVertical: 4, paddingHorizontal: 4, borderBottomWidth: 0.5, borderBottomColor: HAIR },
  colLabel: { fontSize: 7.5, fontWeight: 600, letterSpacing: 1, color: MUTED },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 8, paddingHorizontal: 4, borderBottomWidth: 0.5, borderBottomColor: HAIR },
  name: { fontWeight: 600, fontSize: 9.5 },
  right: { textAlign: "right" },
  totals: { marginTop: 14, alignItems: "flex-end" },
  totalLine: { flexDirection: "row", justifyContent: "flex-end", paddingVertical: 2 },
  totalLabel: { width: 110, textAlign: "right", color: MUTED },
  totalValue: { width: 90, textAlign: "right", fontWeight: 600 },
  bolsa: { marginTop: 10, fontSize: 8, color: MUTED, textAlign: "right" },
  pageNo: { position: "absolute", right: 40, bottom: 26, width: 90, height: 14, textAlign: "right", fontSize: 7.5, color: MUTED },
  footer: { position: "absolute", left: 40, right: 40, bottom: 26, height: 22, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 0.5, borderTopColor: HAIR, paddingTop: 8, fontSize: 7.5, color: MUTED },
});

// Resumen para el dueno o la contadora: sin firma (las firmas van en los recibos por persona).
const W = { name: 160, area: 80, days: 42, money: 80 }; // 522 pt + 8 de relleno caben en 532
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

export function NominaPdf({ restaurant, brand, days, rows, totals, pool, grossPool = pool, deductions = 0, tipPct, pointValue, totalPoints, ingreso, fee }: NominaPdfProps) {
  const when = weekWhen(days);
  const letterhead = [brand.address, brand.phone, brand.email].filter(Boolean).join(" · ");
  const tot: [string, number][] = [["Total nómina", totals.nomina], ["Total propinas", totals.propina], ["Total a pagar", totals.total]];
  return (
    <Document title={`Nómina y propinas – ${restaurant} – ${when}`} author={restaurant}>
      <Page size="LETTER" style={s.page}>
        <View style={s.footer} fixed>
          <Text>{`${restaurant} · Resumen de nómina y propinas · ${when}`}</Text>
        </View>
        {/* el render de paginas solo funciona en un Text fixed directo de la Page */}
        <Text style={s.pageNo} fixed render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        <View style={s.head}>
          <View style={s.brandBox}>
            {brand.logo_url ? <PdfImage src={brand.logo_url} style={s.logo} /> : <Text style={[s.wordmark, { color: brand.primary }]}>{restaurant}</Text>}
            {letterhead ? <Text style={s.letterhead}>{letterhead}</Text> : null}
          </View>
          <View style={s.docBox}>
            <Text style={[s.kicker, { color: brand.primary }]}>RESUMEN DE NÓMINA Y PROPINAS</Text>
            <Text style={s.date}>{cap(when)}</Text>
          </View>
        </View>
        <View style={[s.rule, { backgroundColor: brand.primary }]} />
        <View style={s.cols} wrap={false} fixed>
          <Text style={[s.colLabel, { width: W.name }]}>NOMBRE</Text>
          <Text style={[s.colLabel, { width: W.area }]}>ÁREA</Text>
          <Text style={[s.colLabel, s.right, { width: W.days }]}>ASIST.</Text>
          <Text style={[s.colLabel, s.right, { width: W.money }]}>NÓMINA</Text>
          <Text style={[s.colLabel, s.right, { width: W.money }]}>PROPINA</Text>
          <Text style={[s.colLabel, s.right, { width: W.money }]}>TOTAL</Text>
        </View>
        {rows.map((r) => (
          <View key={r.person.id} style={s.row} wrap={false}>
            <Text style={[s.name, { width: W.name, paddingRight: 6 }]}>{r.person.name}</Text>
            <Text style={{ width: W.area }}>{r.person.area ? cap(r.person.area) : "—"}</Text>
            <Text style={[s.right, { width: W.days }]}>{r.paid?.dias ?? r.days}</Text>
            <Text style={[s.right, { width: W.money }]}>{money(r.nomina)}</Text>
            <Text style={[s.right, { width: W.money }]}>{r.propina > 0 ? money(r.propina) : "—"}</Text>
            <Text style={[s.right, { width: W.money, fontWeight: 600 }]}>{money(r.total)}</Text>
          </View>
        ))}
        <View style={s.totals} wrap={false}>
          {tot.map(([label, v]) => (
            <View key={label} style={s.totalLine}>
              <Text style={s.totalLabel}>{label}</Text>
              <Text style={s.totalValue}>{money(v)}</Text>
            </View>
          ))}
          <Text style={s.bolsa}>{bolsaLine({ tipPct, fee, ingreso, gross: grossPool, deductions, net: pool, totalPoints, pointValue })}</Text>
        </View>
      </Page>
    </Document>
  );
}

/** Lista para compartir: el File se arma antes del tap en "Compartir" (iOS exige gesto reciente). */
export async function nominaPdfFile(props: NominaPdfProps): Promise<File> {
  registerPdfFonts("/fonts");
  const blob = await pdf(<NominaPdf {...props} />).toBlob();
  return new File([blob], nominaFileName(props.restaurant, props.days[0]), { type: "application/pdf" });
}
