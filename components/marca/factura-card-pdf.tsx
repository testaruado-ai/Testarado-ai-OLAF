import { Document, Image as PdfImage, Page, Path, Rect, StyleSheet, Svg, Text, View, pdf } from "@react-pdf/renderer";
import { registerPdfFonts } from "@/lib/pdf-fonts";
import type { Brand } from "@/lib/tenant";
import { facturaFileName, facturaMailto } from "./factura-card";

export type FacturaCardProps = { restaurant: string; brand: Brand; qr: string };

const W = 283.46; // 10 cm en pt
const H = 425.2; // 15 cm: se cambia aqui si la imprenta pide otro tamano
const DOCS = ["Constancia de situación fiscal", "Ticket de consumo", "Forma de pago", "Correo de contacto"];

/** Mezcla dos #rrggbb: t=0 da `a`, t=1 da `b`. Evita opacidad (react-pdf la aplica distinto a texto y lineas). */
function mix(a: string, b: string, t: number) {
  const c = (x: string, i: number) => parseInt(x.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(c(a, i) * (1 - t) + c(b, i) * t).toString(16).padStart(2, "0")).join("")}`;
}

const s = StyleSheet.create({
  page: { alignItems: "center", justifyContent: "center", paddingHorizontal: 30, paddingVertical: 14, fontFamily: "Inter" },
  logo: { width: 110, height: 26, objectFit: "contain" },
  wordmark: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 20 },
  rule: { alignSelf: "stretch", height: 0.75 },
  question: { fontSize: 11, fontWeight: 600, marginTop: 10 },
  hint: { fontSize: 8.5, textAlign: "center", lineHeight: 1.45, marginTop: 4 },
  qr: { width: 128, height: 128, marginTop: 8 },
  pill: { flexDirection: "row", alignItems: "center", borderRadius: 6, paddingVertical: 6, paddingHorizontal: 16, marginTop: 8, marginBottom: 10 },
  email: { fontSize: 10, fontWeight: 600, letterSpacing: 0.4, marginLeft: 6 },
  kicker: { fontSize: 7, fontWeight: 600, letterSpacing: 1.4, marginTop: 10 },
  item: { flexDirection: "row", alignItems: "center", marginTop: 4 },
  dot: { width: 3.5, height: 3.5, borderRadius: 2, marginRight: 8 },
  itemText: { fontSize: 8.5 },
  iso: { width: 28, height: 26, objectFit: "contain", marginTop: 10 },
  foot: { fontSize: 6.5, letterSpacing: 0.5, marginTop: 5 },
});

export function FacturaCardPdf({ restaurant, brand, qr }: FacturaCardProps) {
  const email = brand.billing_email ?? "";
  const p = brand.primary;
  const soft = mix(p, brand.cream, 0.3);
  const tint = mix(p, brand.cream, 0.82);
  return (
    <Document title={`Tarjeta de factura – ${restaurant}`} author={restaurant}>
      <Page size={[W, H]} style={[s.page, { backgroundColor: brand.cream, color: p }]}>
        {brand.logo_url ? <PdfImage src={brand.logo_url} style={s.logo} /> : <Text style={[s.wordmark, { color: p }]}>{restaurant}</Text>}
        <View style={[s.rule, { backgroundColor: tint, marginTop: 10 }]} />
        <Text style={s.question}>¿Necesitas factura?</Text>
        <Text style={[s.hint, { color: soft }]}>{"Escanea el QR para abrir tu correo\ny enviarnos tu información."}</Text>
        <PdfImage src={qr} style={s.qr} />
        <View style={[s.pill, { backgroundColor: mix(brand.cream, "#000000", 0.08) }]}>
          <Svg width={11} height={11} viewBox="0 0 24 24">
            <Rect x={2} y={4} width={20} height={16} rx={2} stroke={p} strokeWidth={1.75} fill="none" />
            <Path d="m22 7-10 6L2 7" stroke={p} strokeWidth={1.75} fill="none" />
          </Svg>
          <Text style={s.email}>{email}</Text>
        </View>
        <View style={[s.rule, { backgroundColor: tint }]} />
        <Text style={s.kicker}>INCLUYE EN TU CORREO</Text>
        <View>
          {DOCS.map((d) => (
            <View key={d} style={s.item}>
              <View style={[s.dot, { backgroundColor: soft }]} />
              <Text style={s.itemText}>{d}</Text>
            </View>
          ))}
        </View>
        {brand.isotype_url ? <PdfImage src={brand.isotype_url} style={s.iso} /> : null}
        <Text style={[s.foot, { color: soft }]}>{`${restaurant.toUpperCase()} · ${email}`}</Text>
      </Page>
    </Document>
  );
}

/** QR en olivo sobre crema, de 600 px y con 2 modulos de margen; `qrcode` solo se baja al tocar el boton. */
export async function facturaCardFile(restaurant: string, brand: Brand): Promise<File> {
  const { toDataURL } = await import("qrcode");
  const qr = await toDataURL(facturaMailto(brand.billing_email ?? "", restaurant), {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 600,
    color: { dark: brand.primary, light: brand.cream },
  });
  registerPdfFonts("/fonts");
  const blob = await pdf(<FacturaCardPdf restaurant={restaurant} brand={brand} qr={qr} />).toBlob();
  return new File([blob], facturaFileName(restaurant), { type: "application/pdf" });
}
