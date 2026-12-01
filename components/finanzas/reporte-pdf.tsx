import { Document, Image as PdfImage, Page, pdf, StyleSheet, Text, View } from "@react-pdf/renderer";
import { money, pct } from "@/lib/format";
import type { Brand } from "@/lib/tenant";
import { diaCorto } from "@/components/caja/foto-caja";
import { cambioTxt, costos, faltanBebidasTxt, resumenLinea, SEMANA_EN_CURSO, valorDia, type Reporte } from "./reporte";

const MUTED = "#6B6860";
const HAIR = "#DDD9CF";
const DOWN = "#C0493A"; // --down de globals.css

const s = StyleSheet.create({
  page: { paddingTop: 28, paddingHorizontal: 40, paddingBottom: 40, fontFamily: "Inter", fontSize: 9, color: "#1F1D18", fontFeatureSettings: ["tnum"] },
  logo: { width: 150, height: 30, objectFit: "contain", objectPosition: "left" },
  wordmark: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 24, lineHeight: 1.15 },
  title: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 14, marginTop: 14 },
  rule: { height: 1.5, marginTop: 10, marginBottom: 8 },
  name: { fontWeight: 600, fontSize: 10, paddingVertical: 4, marginTop: 10 },
  row: { flexDirection: "row", paddingVertical: 5, paddingHorizontal: 4, borderBottomWidth: 0.5, borderBottomColor: HAIR },
  label: { flex: 1 },
  amount: { width: 90, textAlign: "right" },
  muted: { color: MUTED },
  bold: { fontWeight: 600 },
  nota: { paddingHorizontal: 4, paddingVertical: 2 },
});

export const reporteTitulo = (rango: string) => `Reporte de la semana del ${rango}`;

function Fila({ label, valor, extra, fuerte }: { label: string; valor: string; extra?: string; fuerte?: boolean }) {
  return (
    <View style={s.row} wrap={false}>
      <Text style={[s.label, fuerte ? s.bold : {}]}>{label}</Text>
      {extra !== undefined && <Text style={[s.amount, s.muted]}>{extra}</Text>}
      <Text style={[s.amount, fuerte ? s.bold : {}]}>{valor}</Text>
    </View>
  );
}

export function ReportePdf({ restaurant, brand, rango, reporte: r, enCurso }: { restaurant: string; brand: Brand; rango: string; reporte: Reporte; enCurso?: boolean }) {
  const t = reporteTitulo(rango);
  const i = r.indicadores;
  const faltan = r.venta.faltan === 1 ? "Falta 1 día de venta" : `Faltan ${r.venta.faltan} días de venta`;
  return (
    <Document title={`${t} – ${restaurant}`} author={restaurant}>
      <Page size="LETTER" style={s.page}>
        {brand.logo_url ? <PdfImage src={brand.logo_url} style={s.logo} /> : <Text style={[s.wordmark, { color: brand.primary }]}>{restaurant}</Text>}
        <Text style={s.title}>{t}</Text>
        <Text style={{ marginTop: 6 }}>{resumenLinea(r)}</Text>
        {enCurso && <Text style={[s.muted, { marginTop: 4 }]}>{SEMANA_EN_CURSO}</Text>}
        <View style={[s.rule, { backgroundColor: brand.primary }]} />
        <Text style={[s.name, { color: brand.primary }]}>Venta</Text>
        <Fila label="Venta de la semana" valor={money(r.venta.total)} fuerte />
        {r.venta.cambioPct !== null && <Text style={[s.muted, { paddingVertical: 2 }]}>{`${cambioTxt(r.venta.cambioPct)} vs semana anterior`}</Text>}
        {r.venta.faltan > 0 && <Text style={[s.muted, { paddingVertical: 4 }]}>{faltan}</Text>}
        {r.venta.porDia.map((d) => <Fila key={d.day} label={diaCorto(d.day)} valor={valorDia(d)} />)}
        <Text style={[s.name, { color: brand.primary }]}>Gastos</Text>
        {r.gastos.categorias.map((c) => <Fila key={c.categoria} label={c.categoria} valor={money(c.total)} />)}
        {r.gastos.vales.gastos.length > 0 && <Fila label="Vales de tarjeta" valor={money(r.gastos.vales.total)} />}
        <Fila label="Total gastos" valor={money(r.gastos.total)} fuerte />
        <Text style={[s.name, { color: brand.primary }]}>Nómina</Text>
        <Fila label="Sueldos" valor={money(r.nomina.sueldos)} />
        <Fila label="Propinas repartidas" valor={money(r.nomina.propinas)} />
        <Text style={[s.name, { color: brand.primary }]}>Indicadores</Text>
        {i.faltanBebidas > 0 && <Text style={[s.muted, { paddingVertical: 4 }]}>{faltanBebidasTxt(i.faltanBebidas)}</Text>}
        {costos(i).map((c) => (
          <View key={c.label} wrap={false}>
            <Fila label={c.label} valor={pct(c.valor)} fuerte={!!c.pasa} />
            {c.meta && <Text style={[s.muted, s.nota]}>{c.meta}</Text>}
            {c.pasa && <Text style={[s.bold, s.nota, { color: DOWN }]}>{c.pasa}</Text>}
          </View>
        ))}
        <Fila label="Nómina" valor={pct(i.nomina)} />
        <Fila label="Utilidad estimada" valor={money(i.utilidad)} extra={pct(i.utilidadPct)} fuerte />
      </Page>
    </Document>
  );
}

export async function reportePdfFile(p: { restaurant: string; brand: Brand; rango: string; reporte: Reporte; enCurso?: boolean }): Promise<File> {
  const blob = await pdf(<ReportePdf {...p} />).toBlob();
  return new File([blob], `reporte-${p.rango.replace(/\s+/g, "-")}.pdf`, { type: "application/pdf" });
}
