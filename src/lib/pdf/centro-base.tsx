import type { ReactNode } from "react";
import { Document, Font, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { formatMadridTime, madridDayKey } from "@/lib/datetime";
import { fechaCa } from "@/lib/centros-pdf-textos";

// Sin partir palabras con guion (el patrón por defecto es inglés).
Font.registerHyphenationCallback((word) => [word]);

// Helvetica estándar: cubre el catalán (à, ç, l·l). No tiene ✓ ni el menos «−».
export const st = StyleSheet.create({
  page: { paddingTop: 36, paddingBottom: 50, paddingHorizontal: 36, fontSize: 8.5, fontFamily: "Helvetica", color: "#1e293b" },
  head: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 2, borderColor: "#12143a", paddingBottom: 8 },
  title: { fontSize: 16, fontFamily: "Helvetica-Bold", color: "#12143a" },
  sub: { fontSize: 10.5, marginTop: 4, color: "#334155" },
  right: { textAlign: "right", color: "#475569" },
  bold: { fontFamily: "Helvetica-Bold", color: "#12143a" },
  resumen: { flexDirection: "row", marginTop: 12, marginBottom: 12 },
  dato: { marginRight: 36 },
  datoLabel: { color: "#64748b" },
  datoValor: { fontSize: 13, fontFamily: "Helvetica-Bold", marginTop: 2, color: "#12143a" },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#cbd5e1", paddingVertical: 3.5 },
  headRow: { borderBottomWidth: 1, borderColor: "#12143a" },
  th: { fontFamily: "Helvetica-Bold", color: "#334155" },
  c: { paddingRight: 6 },
  num: { textAlign: "right" },
  gris: { color: "#64748b" },
  falta: { color: "#b45309", fontFamily: "Helvetica-Bold" },
  h2: { fontSize: 11, fontFamily: "Helvetica-Bold", marginTop: 16, marginBottom: 4, color: "#12143a" },
  nota: { marginTop: 8, color: "#64748b", fontSize: 7.5 },
  foot: { position: "absolute", bottom: 22, left: 36, right: 36, fontSize: 7.5, color: "#64748b", flexDirection: "row", justifyContent: "space-between" },
});

export type Cabecera = { companyName: string; siteName: string; titulo: string; periodo: string; generatedAt: Date };

export function PaginaCentro({ cab, horizontal, children }: { cab: Cabecera; horizontal?: boolean; children: ReactNode }) {
  return (
    <Document title={`${cab.titulo} - ${cab.siteName} - ${cab.periodo}`} author={cab.companyName} language="ca">
      <Page size="A4" orientation={horizontal ? "landscape" : "portrait"} style={st.page}>
        <View style={st.head}>
          <View>
            <Text style={st.title}>{cab.titulo}</Text>
            <Text style={st.sub}>{cab.periodo}</Text>
          </View>
          <View style={st.right}>
            <Text style={st.bold}>{cab.siteName}</Text>
            <Text style={{ marginTop: 3 }}>{cab.companyName}</Text>
          </View>
        </View>
        {children}
        <View style={st.foot} fixed>
          <Text>
            Generat amb Fichalium el {fechaCa(madridDayKey(cab.generatedAt))} a les {formatMadridTime(cab.generatedAt)}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `Pàgina ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export function Dato({ label, valor }: { label: string; valor: string }) {
  return (
    <View style={st.dato}>
      <Text style={st.datoLabel}>{label}</Text>
      <Text style={st.datoValor}>{valor}</Text>
    </View>
  );
}
