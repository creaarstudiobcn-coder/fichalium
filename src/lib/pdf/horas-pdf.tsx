import { Text, View } from "@react-pdf/renderer";
import type { getSiteHoursPeriodo } from "@/lib/centros";
import { antesDelInicio, periodoEnCurso, type Periodo } from "@/lib/centros-politica";
import { diaCorto, fechaCa, tituloPeriodo } from "@/lib/centros-pdf-textos";
import { formatDuration, formatMadridTime, madridDayKey } from "@/lib/datetime";
import { Dato, PaginaCentro, st } from "./centro-base";

type Props = {
  companyName: string;
  periodo: Periodo;
  data: Awaited<ReturnType<typeof getSiteHoursPeriodo>>;
  generatedAt: Date;
};

const W = { dia: "13%", prev: "13%", fetes: "13%", persona: "28%", tramos: "33%" };

/** Horas del centro en catalán: previstas y fichadas por día y persona. Sin ubicaciones. */
export function buildHorasPdf({ companyName, periodo, data, generatedAt }: Props) {
  const { site, rows, byEmployee, totalPlanned, totalWorked } = data;
  const diff = Math.round(totalWorked) - Math.round(totalPlanned);
  const today = madridDayKey(generatedAt);
  const enCurso = periodoEnCurso(periodo, site, generatedAt);
  const sinEmpezar = antesDelInicio(periodo, site.startsOn);
  return (
    <PaginaCentro
      cab={{ companyName, siteName: site.name, titulo: "Informe d'hores del servei", periodo: tituloPeriodo(periodo), generatedAt }}
    >
      <View style={st.resumen}>
        <Dato label={enCurso ? "Hores previstes fins avui" : "Hores previstes"} valor={formatDuration(totalPlanned)} />
        <Dato label="Hores fitxades" valor={formatDuration(totalWorked)} />
        <Dato label="Diferència" valor={sinEmpezar ? "-" : enCurso ? "Període en curs" : `${diff < 0 ? "-" : diff > 0 ? "+" : ""}${formatDuration(Math.abs(diff))}`} />
      </View>

      <View style={[st.row, st.headRow]} fixed>
        <Text style={[st.c, st.th, { width: W.dia }]}>Dia</Text>
        <Text style={[st.c, st.th, st.num, { width: W.prev }]}>Previstes</Text>
        <Text style={[st.c, st.th, st.num, { width: W.fetes }]}>Fitxades</Text>
        <Text style={[st.c, st.th, { width: W.persona, paddingLeft: 14 }]}>Persona</Text>
        <Text style={[st.th, { width: W.tramos }]}>Entrada i sortida</Text>
      </View>
      {rows.map((r) => (
        <View key={r.day} style={st.row} wrap={false}>
          <Text style={[st.c, st.bold, { width: W.dia }]}>{diaCorto(r.day)}</Text>
          <Text style={[st.c, st.num, st.gris, { width: W.prev }]}>{formatDuration(r.plannedMinutes)}</Text>
          <Text style={[st.c, st.num, { width: W.fetes }, r.day < today && r.workedMinutes < r.plannedMinutes ? st.falta : {}]}>
            {formatDuration(r.workedMinutes)}
          </Text>
          <View style={{ width: "61%" }}>
            {r.people.map((p, i) => (
              <View key={i} style={{ flexDirection: "row" }}>
                <Text style={{ width: "45.9%", paddingLeft: 14, paddingRight: 6 }}>{p.name}</Text>
                <Text style={{ width: "54.1%" }}>
                  {p.pairs
                    .map((x) => `${formatMadridTime(x.in)} - ${x.out ? formatMadridTime(x.out) : r.day === today ? "en curs" : "sense sortida"}`)
                    .join(", ")}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ))}
      {rows.length === 0 && (
        <Text style={st.nota}>
          {sinEmpezar ? `El servei comença el ${fechaCa(site.startsOn!)}.` : "No hi ha dies de servei en aquest període."}
        </Text>
      )}

      {byEmployee.length > 0 && (
        <View wrap={false}>
          <Text style={st.h2}>Total per persona</Text>
          {byEmployee.map((e, i) => (
            <View key={i} style={[st.row, { width: "50%" }]}>
              <Text style={[st.c, { width: "65%" }]}>{e.name}</Text>
              <Text style={[st.num, { width: "35%" }]}>{formatDuration(e.minutes)}</Text>
            </View>
          ))}
        </View>
      )}

      <Text style={st.nota}>
        Hores fitxades pel personal del centre. Si el període no s&apos;ha acabat, es compta fins avui. Els festius surten
        com a dies previstos sense hores fitxades.
      </Text>
    </PaginaCentro>
  );
}
