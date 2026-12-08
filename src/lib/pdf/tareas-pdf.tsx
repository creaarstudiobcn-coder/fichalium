import { Text, View } from "@react-pdf/renderer";
import type { getTasksPeriodo } from "@/lib/centros";
import { antesDelInicio, periodoEnCurso, serviceDaysOf, type Periodo } from "@/lib/centros-politica";
import { FRECUENCIA_CA, diaCorto, fechaCa, tituloPeriodo } from "@/lib/centros-pdf-textos";
import { formatMadridTime, madridDayKey } from "@/lib/datetime";
import { Dato, PaginaCentro, st } from "./centro-base";

type Props = {
  companyName: string;
  periodo: Periodo;
  data: Awaited<ReturnType<typeof getTasksPeriodo>>;
  generatedAt: Date;
};

/**
 * Registro de tareas en catalán. Semana: una columna por día con la hora a la
 * que se hizo cada tarea. Mes: hechas / previstas y última vez.
 */
export function buildTareasPdf({ companyName, periodo, data, generatedAt }: Props) {
  const { site, log } = data;
  const semana = periodo.tipo === "semana";
  // En la semana, solo lo que tocaba o se hizo (no las anuales pendientes).
  const summary = semana ? data.summary.filter((t) => t.expected > 0 || t.done > 0) : data.summary;
  // Con el periodo a medias no se da porcentaje ni se marcan faltas: el turno
  // de hoy o las semanales pueden estar aún por hacer.
  const enCurso = periodoEnCurso(periodo, site, generatedAt);
  const sinEmpezar = antesDelInicio(periodo, site.startsOn);
  const conPrevision = summary.filter((t) => t.expected > 0);
  const previstas = conPrevision.reduce((s, t) => s + t.expected, 0);
  const hechas = conPrevision.reduce((s, t) => s + Math.min(t.done, t.expected), 0);
  const personas = [...new Set(log.map((l) => l.by))].sort((a, b) => a.localeCompare(b, "ca"));
  const notas = log.filter((l) => l.note).reverse();

  // Días con servicio y, si se registró algo en otro día, también ese.
  const conServicio = new Set(serviceDaysOf(periodo, site));
  const conRegistro = new Set(log.map((l) => madridDayKey(l.doneAt)));
  const dias = semana ? periodo.days.filter((d) => conServicio.has(d) || conRegistro.has(d)) : [];
  const horas = new Map<string, string>();
  // log va del más reciente al más antiguo: queda la primera hora del día.
  for (const l of log) horas.set(`${l.templateId}|${madridDayKey(l.doneAt)}`, formatMadridTime(l.doneAt));

  const w = semana
    ? { zona: "15%", tarea: "33%", frec: "12%", hechas: "8%", ultima: "0%" }
    : { zona: "20%", tarea: "42%", frec: "15%", hechas: "10%", ultima: "13%" };
  const wDia = `${32 / Math.max(1, dias.length)}%`;

  return (
    <PaginaCentro
      horizontal={semana}
      cab={{ companyName, siteName: site.name, titulo: "Registre de tasques de neteja", periodo: tituloPeriodo(periodo), generatedAt }}
    >
      <View style={st.resumen}>
        <Dato label="Tasques fetes / previstes" valor={`${hechas} / ${previstas}`} />
        <Dato label="Compliment" valor={sinEmpezar ? "-" : enCurso ? "Període en curs" : previstas > 0 ? `${Math.floor((hechas / previstas) * 100)} %` : "-"} />
        <Dato label="Registrades per" valor={personas.join(", ") || "-"} />
      </View>

      <View style={[st.row, st.headRow]} fixed>
        <Text style={[st.c, st.th, { width: w.zona }]}>Zona</Text>
        <Text style={[st.c, st.th, { width: w.tarea }]}>Tasca</Text>
        <Text style={[st.c, st.th, { width: w.frec }]}>Freqüència</Text>
        {dias.map((d) => (
          <Text key={d} style={[st.th, { width: wDia, textAlign: "center" }]}>{diaCorto(d)}</Text>
        ))}
        <Text style={[st.th, st.num, { width: w.hechas }]}>Fetes</Text>
        {!semana && <Text style={[st.th, st.num, { width: w.ultima }]}>Última vegada</Text>}
      </View>
      {summary.map((t) => (
        <View key={t.id} style={st.row} wrap={false}>
          <Text style={[st.c, st.bold, { width: w.zona }]}>{t.area}</Text>
          <Text style={[st.c, { width: w.tarea }]}>{t.description}</Text>
          <Text style={[st.c, st.gris, { width: w.frec }]}>{FRECUENCIA_CA[t.frequency]}</Text>
          {dias.map((d) => (
            <Text key={d} style={{ width: wDia, textAlign: "center" }}>{horas.get(`${t.id}|${d}`) ?? ""}</Text>
          ))}
          <Text style={[st.num, { width: w.hechas }, !enCurso && t.expected > 0 && t.done < t.expected ? st.falta : {}]}>
            {t.expected > 0 ? `${t.done} / ${t.expected}` : t.done > 0 ? `${t.done}` : "-"}
          </Text>
          {!semana && (
            <Text style={[st.num, st.gris, { width: w.ultima }]}>
              {t.lastDoneAt ? fechaCa(madridDayKey(t.lastDoneAt)) : "-"}
            </Text>
          )}
        </View>
      ))}
      {summary.length === 0 && <Text style={st.nota}>No hi ha tasques en aquest període.</Text>}
      {sinEmpezar && <Text style={st.nota}>El servei comença el {fechaCa(site.startsOn!)}.</Text>}

      <Text style={st.nota}>
        {semana
          ? "A cada dia hi consta l'hora en què es va registrar la tasca. Les tasques quinzenals o de període més llarg només surten la setmana que es fan."
          : "De les tasques trimestrals, semestrals i anuals s'indica l'última vegada que es van fer."}
        {" Les previstes es calculen segons els dies de servei del centre, fins avui si el període no s'ha acabat."}
      </Text>

      {notas.length > 0 && (
        <View>
          <Text style={st.h2} minPresenceAhead={30}>Observacions</Text>
          {notas.map((l) => (
            <View key={l.id} style={st.row} wrap={false}>
              <Text style={[st.c, st.gris, { width: "14%" }]}>{diaCorto(madridDayKey(l.doneAt))} {formatMadridTime(l.doneAt)}</Text>
              <Text style={[st.c, { width: "66%" }]}>{l.area}: {l.description}. {l.note}</Text>
              <Text style={[st.num, st.gris, { width: "20%" }]}>{l.by}</Text>
            </View>
          ))}
        </View>
      )}
    </PaginaCentro>
  );
}
