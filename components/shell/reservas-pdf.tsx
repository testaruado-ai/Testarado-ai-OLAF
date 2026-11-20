import { Document, Image as PdfImage, Page, pdf, StyleSheet, Text, View } from "@react-pdf/renderer";
import { dateEs } from "@/lib/format";
import { registerPdfFonts } from "@/lib/pdf-fonts";
import type { Brand } from "@/lib/tenant";
import { personasTxt, reservacionesTxt, SERVICIOS, type ResumenReservas } from "./reservas";

export type ReservasPdfProps = {
  restaurant: string;
  brand: Brand;
  /** YYYY-MM-DD */
  dia: string;
  resumen: ResumenReservas;
  /** Zona del restaurante para el "Actualizado"; por omision la de toda la app. */
  timezone?: string;
};

const MUTED = "#6B6860";
const HAIR = "#DDD9CF";
const NOMBRE = { desayuno: "Desayuno", comida: "Comida", cena: "Cena" };

const s = StyleSheet.create({
  page: { paddingTop: 28, paddingHorizontal: 40, paddingBottom: 52, fontFamily: "Inter", fontSize: 9, color: "#1F1D18", fontFeatureSettings: ["tnum"] },
  logo: { width: 150, height: 30, objectFit: "contain", objectPosition: "left" },
  wordmark: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 24, lineHeight: 1.15 },
  title: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 14, marginTop: 14 },
  rule: { height: 1.5, marginTop: 10, marginBottom: 8 },
  totals: { marginTop: 4, fontWeight: 600, fontSize: 11 },
  sectionName: { fontWeight: 600, fontSize: 10, paddingVertical: 4, marginTop: 10 },
  row: { flexDirection: "row", paddingVertical: 5, paddingHorizontal: 4, borderBottomWidth: 0.5, borderBottomColor: HAIR },
  hora: { width: 50, color: MUTED },
  nombre: { flex: 1, paddingRight: 8 },
  personas: { width: 50, textAlign: "right" },
  sub: { flexDirection: "row", justifyContent: "flex-end", paddingVertical: 4, paddingHorizontal: 4, fontWeight: 600 },
  footer: { position: "absolute", left: 40, right: 40, bottom: 26, borderTopWidth: 0.5, borderTopColor: HAIR, paddingTop: 8, fontSize: 7.5, color: MUTED },
});

/** Textos del PDF aparte del render, para poder probarlos (react-pdf guarda el texto en glifos). */
export function reservasPdfDatos(dia: string, r: ResumenReservas, ahora = new Date(), timezone = "America/Mexico_City") {
  const hora = new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: timezone }).format(ahora);
  return {
    titulo: `Reservaciones del ${dateEs(dia)}`,
    reservaciones: SERVICIOS.reduce((n, k) => n + r[k].reservaciones, 0),
    personas: SERVICIOS.reduce((n, k) => n + r[k].personas, 0),
    pie: `Actualizado: ${hora}`,
  };
}

export function ReservasPdf({ restaurant, brand, dia, resumen: r, timezone }: ReservasPdfProps) {
  const d = reservasPdfDatos(dia, r, new Date(), timezone);
  return (
    <Document title={`${d.titulo} – ${restaurant}`} author={restaurant}>
      <Page size="LETTER" style={s.page}>
        <View style={s.footer} fixed>
          <Text>{`${restaurant} · ${d.pie}`}</Text>
        </View>
        {brand.logo_url ? <PdfImage src={brand.logo_url} style={s.logo} /> : <Text style={[s.wordmark, { color: brand.primary }]}>{restaurant}</Text>}
        <Text style={s.title}>{d.titulo}</Text>
        <View style={[s.rule, { backgroundColor: brand.primary }]} />
        <Text style={s.totals}>{`${reservacionesTxt(d.reservaciones)} · ${personasTxt(d.personas)}`}</Text>
        {SERVICIOS.filter((k) => r[k].reservaciones > 0).map((k) => (
          <View key={k}>
            <Text style={[s.sectionName, { color: brand.primary }]}>{NOMBRE[k]}</Text>
            <View style={[s.row, { paddingVertical: 3 }]} wrap={false}>
              <Text style={[s.hora, { fontWeight: 600 }]}>Hora</Text>
              <Text style={[s.nombre, { fontWeight: 600 }]}>Nombre</Text>
              <Text style={[s.personas, { fontWeight: 600 }]}>Personas</Text>
            </View>
            {r[k].lista.map((x, i) => (
              <View key={i} style={s.row} wrap={false}>
                <Text style={s.hora}>{x.hora}</Text>
                <Text style={s.nombre}>{x.nombre}</Text>
                <Text style={s.personas}>{x.personas}</Text>
              </View>
            ))}
            <View style={s.sub} wrap={false}>
              <Text style={{ marginRight: 12, color: MUTED }}>{reservacionesTxt(r[k].reservaciones)}</Text>
              <Text style={s.personas}>{r[k].personas}</Text>
            </View>
          </View>
        ))}
      </Page>
    </Document>
  );
}

/** Lista para compartir: el File se arma antes del toque en "Compartir" (iOS exige gesto reciente). */
export async function reservasPdfFile(p: ReservasPdfProps): Promise<File> {
  registerPdfFonts("/fonts");
  const blob = await pdf(<ReservasPdf {...p} />).toBlob();
  return new File([blob], `reservaciones-${p.dia}.pdf`, { type: "application/pdf" });
}
