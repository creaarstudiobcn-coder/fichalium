// Textos y fechas en catalán de los PDF de centro (registro de tareas y horas).
import type { TaskFrequency } from "@prisma/client";
import type { Periodo } from "@/lib/centros-politica";

export const FRECUENCIA_CA: Record<TaskFrequency, string> = {
  DAILY: "Diària",
  TWICE_WEEKLY: "2 cops per setmana",
  WEEKLY: "Setmanal",
  FORTNIGHTLY: "Quinzenal",
  MONTHLY: "Mensual",
  QUARTERLY: "Trimestral",
  BIANNUAL: "Semestral",
  ANNUAL: "Anual",
};

const MESES = ["gener", "febrer", "març", "abril", "maig", "juny", "juliol", "agost", "setembre", "octubre", "novembre", "desembre"];
const DIAS = ["dl.", "dt.", "dc.", "dj.", "dv.", "ds.", "dg."];

const partes = (day: string) => day.split("-").map(Number) as [number, number, number];
/** «d'abril», «de març». */
const deMes = (m: number) => (/^[aeiou]/.test(MESES[m - 1]) ? `d'${MESES[m - 1]}` : `de ${MESES[m - 1]}`);

/** "07/12/2026" */
export function fechaCa(day: string): string {
  return day.split("-").reverse().join("/");
}

/** "dl. 07/12" */
export function diaCorto(day: string): string {
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay() || 7;
  return `${DIAS[dow - 1]} ${fechaCa(day).slice(0, 5)}`;
}

/** "30/11 – 06/12" */
export function rangoCorto(days: string[]): string {
  return `${fechaCa(days[0]).slice(0, 5)} – ${fechaCa(days[days.length - 1]).slice(0, 5)}`;
}

/** "Desembre de 2026" o "Setmana del 30 de novembre al 6 de desembre de 2026". */
export function tituloPeriodo(p: Periodo): string {
  if (p.tipo === "mes") {
    const [y, m] = p.mes.split("-").map(Number);
    const n = MESES[m - 1];
    return `${n[0].toUpperCase()}${n.slice(1)} de ${y}`;
  }
  const [y1, m1, d1] = partes(p.days[0]);
  const [y2, m2, d2] = partes(p.days[6]);
  const inicio = m1 === m2 ? `${d1}` : `${d1} ${deMes(m1)}${y1 === y2 ? "" : ` de ${y1}`}`;
  const del = d1 === 1 ? "de l'" : "del ";
  const al = d2 === 1 ? "a l'" : "al ";
  return `Setmana ${del}${inicio} ${al}${d2} ${deMes(m2)} de ${y2}`;
}
