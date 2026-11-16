import { Document, Image as PdfImage, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import { money } from "@/lib/format";
import { registerPdfFonts } from "@/lib/pdf-fonts";
import type { Brand } from "@/lib/tenant";
import { longDateEs, orderSections, pdfFileName, type DocLine, type DocSection } from "./order-doc";

export type OrderPdfProps = {
  restaurant: string;
  brand: Brand;
  supplier: { name: string; email: string | null; phone: string | null };
  iso: string;
  lines: DocLine[];
};

const MUTED = "#6B6860";
const HAIR = "#DDD9CF";
// Anchos de columna compartidos por encabezado y filas.
const COL = { wine: "38%", winery: "25%", price: "13%", qty: "8%", sub: "16%" };

const s = StyleSheet.create({
  page: { paddingTop: 40, paddingHorizontal: 40, paddingBottom: 56, fontFamily: "Inter", fontSize: 9, color: "#1F1D18" },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  brandBox: { flexShrink: 1, paddingRight: 24 },
  logo: { width: 150, height: 30, objectFit: "contain", objectPosition: "left" }, // misma altura que el nombre en texto
  wordmark: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 24, lineHeight: 1.15 },
  letterhead: { marginTop: 8, fontSize: 8, color: MUTED },
  docBox: { width: 200, alignItems: "flex-end" },
  kicker: { fontSize: 8, fontWeight: 600, letterSpacing: 1.6 },
  date: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 13, marginTop: 4, width: 200, textAlign: "right" },
  rule: { height: 1.5, marginTop: 16 },
  supplier: { flexDirection: "row", alignItems: "baseline", marginTop: 14, marginBottom: 22 },
  label: { fontSize: 7.5, fontWeight: 600, letterSpacing: 1.4, width: 64 },
  supplierName: { fontWeight: 600, fontSize: 11 },
  supplierContact: { color: MUTED, marginLeft: 10 },
  // Espacio arriba y no abajo: un margen inferior cuenta al decidir si la seccion cabe y la mandaba entera a la hoja 2.
  gap: { marginTop: 22 },
  band: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingVertical: 7, paddingHorizontal: 8 },
  bandTitle: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 12 },
  bandCount: { fontSize: 8, color: MUTED },
  cols: { flexDirection: "row", paddingVertical: 5, paddingHorizontal: 8, borderBottomWidth: 0.5, borderBottomColor: HAIR },
  colLabel: { fontSize: 7, fontWeight: 600, letterSpacing: 1, color: MUTED },
  row: { flexDirection: "row", paddingVertical: 7, paddingHorizontal: 8, borderBottomWidth: 0.5, borderBottomColor: HAIR },
  num: { textAlign: "right" },
  wineName: { fontWeight: 600 },
  detail: { fontSize: 7.5, color: MUTED, marginTop: 2 },
  subtotal: { flexDirection: "row", justifyContent: "flex-end", alignItems: "baseline", paddingVertical: 7, paddingHorizontal: 8 },
  subtotalLabel: { fontSize: 7.5, fontWeight: 600, letterSpacing: 1.2, marginRight: 14 },
  subtotalValue: { fontFamily: "Fraunces", fontWeight: 600, fontSize: 11, width: COL.sub, textAlign: "right" },
  pageNo: { position: "absolute", right: 40, bottom: 28, width: 90, height: 14, textAlign: "right", fontSize: 7.5, color: MUTED },
  footer: { position: "absolute", left: 40, right: 40, bottom: 28, height: 22, flexDirection: "row", justifyContent: "space-between", borderTopWidth: 0.5, borderTopColor: HAIR, paddingTop: 8, fontSize: 7.5, color: MUTED },
});

function Section({ sec, brand, first }: { sec: DocSection; brand: Brand; first: boolean }) {
  const split = first || sec.rows.length > 10; // <=10 filas siempre caben en una hoja; la primera seccion nunca deja la hoja 1 vacia
  const n = sec.rows.length;
  return (
    <View style={first ? undefined : s.gap} wrap={split}>
      <View style={[s.band, { backgroundColor: brand.cream }]} minPresenceAhead={split ? 90 : undefined}>
        <Text style={[s.bandTitle, { color: brand.primary }]}>{sec.label}</Text>
        <Text style={s.bandCount}>{`${n} ${n === 1 ? "etiqueta" : "etiquetas"} · ${sec.bottles} ${sec.bottles === 1 ? "botella" : "botellas"}`}</Text>
      </View>
      <View style={s.cols} wrap={false}>
        <Text style={[s.colLabel, { width: COL.wine }]}>VINO</Text>
        <Text style={[s.colLabel, { width: COL.winery }]}>BODEGA</Text>
        <Text style={[s.colLabel, s.num, { width: COL.price }]}>P. UNIT.</Text>
        <Text style={[s.colLabel, s.num, { width: COL.qty }]}>CANT.</Text>
        <Text style={[s.colLabel, s.num, { width: COL.sub }]}>SUBTOTAL</Text>
      </View>
      {sec.rows.map((l, i) => (
        <View key={i} style={s.row} wrap={false}>
          <View style={{ width: COL.wine, paddingRight: 8 }}>
            <Text style={s.wineName}>{l.name}</Text>
            {l.detail ? <Text style={s.detail}>{l.detail}</Text> : null}
          </View>
          <Text style={{ width: COL.winery, paddingRight: 8 }}>{l.winery ?? "—"}</Text>
          <Text style={[s.num, { width: COL.price }]}>{money(l.cost)}</Text>
          <Text style={[s.num, { width: COL.qty }]}>{l.qty}</Text>
          <Text style={[s.num, { width: COL.sub }]}>{money(l.qty * l.cost)}</Text>
        </View>
      ))}
      <View style={[s.subtotal, { backgroundColor: brand.cream }]} wrap={false}>
        <Text style={[s.subtotalLabel, { color: brand.primary }]}>{`SUBTOTAL ${sec.label.toUpperCase()}`}</Text>
        <Text style={[s.subtotalValue, { color: brand.primary }]}>{money(sec.subtotal)}</Text>
      </View>
    </View>
  );
}

export function OrderPdf({ restaurant, brand, supplier, iso, lines }: OrderPdfProps) {
  const date = longDateEs(iso);
  const contact = [supplier.email, supplier.phone].filter(Boolean).join(" · ");
  const letterhead = [brand.address, brand.phone, brand.email].filter(Boolean).join(" · ");
  return (
    <Document title={`Pedido de vinos – ${supplier.name} – ${date}`} author={restaurant}>
      <Page size="LETTER" style={s.page}>
        <View style={s.footer} fixed>
          <Text>{`${restaurant} · Pedido de vinos · ${supplier.name} · ${date}`}</Text>
        </View>
        {/* el render de paginas solo funciona en un Text fixed directo de la Page */}
        <Text style={s.pageNo} fixed render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        <View style={s.head}>
          <View style={s.brandBox}>
            {brand.logo_url ? <PdfImage src={brand.logo_url} style={s.logo} /> : <Text style={[s.wordmark, { color: brand.primary }]}>{restaurant}</Text>}
            {letterhead ? <Text style={s.letterhead}>{letterhead}</Text> : null}
          </View>
          <View style={s.docBox}>
            <Text style={[s.kicker, { color: brand.primary }]}>PEDIDO DE VINOS</Text>
            <Text style={s.date}>{date}</Text>
          </View>
        </View>
        <View style={[s.rule, { backgroundColor: brand.primary }]} />
        <View style={s.supplier}>
          <Text style={[s.label, { color: brand.primary }]}>PROVEEDOR</Text>
          <Text style={s.supplierName}>{supplier.name}</Text>
          {contact ? <Text style={s.supplierContact}>{contact}</Text> : null}
        </View>
        {orderSections(lines).map((sec, i) => (
          <Section key={sec.key} sec={sec} brand={brand} first={i === 0} />
        ))}
      </Page>
    </Document>
  );
}

/** Lista para compartir: el File se arma antes del tap en "Compartir" (iOS exige gesto reciente). */
export async function orderPdfFile(props: OrderPdfProps): Promise<File> {
  registerPdfFonts("/fonts");
  const blob = await pdf(<OrderPdf {...props} />).toBlob();
  return new File([blob], pdfFileName(props.supplier.name, props.iso), { type: "application/pdf" });
}
