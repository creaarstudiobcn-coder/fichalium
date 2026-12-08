// Reglas PURAS de centros, tareas e incidencias (sin BD ni NextAuth), para
// poder probarlas con vitest. Misma disciplina que `access.ts`.

import type { IncidentStatus, TaskFrequency } from "@prisma/client";
import { madridDayKey } from "@/lib/datetime";

/** Lo mínimo de la sesión que decide el acceso a centros. */
export type CentroViewer = {
  id: string;
  role: string;
  employeeId?: string | null;
  siteId?: string | null;
};

/** Gestiona centros, plantillas de tareas y accesos de cliente. */
export function isManager(role: string): boolean {
  return role === "OWNER" || role === "ADMIN";
}

export function isClient(role: string): boolean {
  return role === "CLIENT";
}

/** Rutas del panel que un CLIENT puede abrir (el resto le redirige). */
export function clientCanOpen(pathname: string): boolean {
  return (
    pathname === "/dashboard/tareas" ||
    pathname.startsWith("/dashboard/tareas/") ||
    pathname === "/dashboard/incidencias" ||
    pathname.startsWith("/dashboard/incidencias/") ||
    pathname === "/dashboard/horas-centro" ||
    pathname.startsWith("/dashboard/horas-centro/")
  );
}

/** ¿Quién marca tareas como hechas? Quien trabaja en el centro o la empresa. */
export function canCompleteTasks(role: string): boolean {
  return role === "EMPLOYEE" || isManager(role);
}

/** Abrir incidencias: el cliente, el personal del centro y la empresa. */
export function canCreateIncident(role: string): boolean {
  return role === "CLIENT" || role === "EMPLOYEE" || isManager(role);
}

/** Cambiar el estado: solo la empresa de servicios (no el cliente). */
export function canChangeIncidentStatus(role: string): boolean {
  return role === "EMPLOYEE" || isManager(role);
}

export const FREQUENCY_LABEL: Record<TaskFrequency, string> = {
  DAILY: "Diaria",
  TWICE_WEEKLY: "2 veces por semana",
  WEEKLY: "Semanal",
  FORTNIGHTLY: "Quincenal",
  MONTHLY: "Mensual",
  QUARTERLY: "Trimestral",
  BIANNUAL: "Semestral",
  ANNUAL: "Anual",
};

export const STATUS_LABEL: Record<IncidentStatus, string> = {
  OPEN: "Abierta",
  IN_PROGRESS: "En curso",
  RESOLVED: "Resuelta",
};

/**
 * Clave del periodo (en hora de España) al que pertenece un instante, según la
 * frecuencia. Una tarea está hecha "en este periodo" si tiene un registro con
 * la misma clave. Semanas ISO (lunes a domingo).
 */
export function periodKey(freq: TaskFrequency, date: Date): string {
  const day = madridDayKey(date); // YYYY-MM-DD
  const [y, m] = day.split("-").map(Number);
  switch (freq) {
    case "DAILY":
      return day;
    case "TWICE_WEEKLY":
      // Dos mitades por semana: lunes-miércoles y jueves-domingo.
      return `W${isoWeekMonday(day)}${isoWeekday(day) <= 3 ? "a" : "b"}`;
    case "WEEKLY":
      return `W${isoWeekMonday(day)}`;
    case "FORTNIGHTLY":
      return `F${fortnightIndex(day)}`;
    case "MONTHLY":
      return day.slice(0, 7);
    case "QUARTERLY":
      return `${y}-Q${Math.floor((m - 1) / 3) + 1}`;
    case "BIANNUAL":
      return `${y}-H${m <= 6 ? 1 : 2}`;
    case "ANNUAL":
      return `${y}`;
  }
}

/** Lunes (YYYY-MM-DD) de la semana ISO de un día natural. */
export function isoWeekMonday(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  const dow = d.getUTCDay() || 7; // 1 = lunes … 7 = domingo
  d.setUTCDate(d.getUTCDate() - (dow - 1));
  return d.toISOString().slice(0, 10);
}

/**
 * Número de quincena: semanas ISO emparejadas contando desde el lunes
 * 5/1/1970 (el primer lunes de la época Unix). Estable entre años.
 */
export function fortnightIndex(day: string): number {
  const monday = Date.parse(`${isoWeekMonday(day)}T12:00:00Z`);
  const base = Date.parse("1970-01-05T12:00:00Z");
  return Math.floor(Math.round((monday - base) / 86400000) / 14);
}

/** Primer día (YYYY-MM-DD, España) del periodo más largo que miramos: el año. */
export function startOfYearKey(date: Date): string {
  return `${madridDayKey(date).slice(0, 4)}-01-01`;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Valida "YYYY-MM"; si no vale, el mes actual en España. */
export function parseMonth(value: string | undefined, now: Date = new Date()): string {
  return value && MONTH.test(value) ? value : madridDayKey(now).slice(0, 7);
}

/** Todos los días (YYYY-MM-DD) de un mes "YYYY-MM". */
export function daysOfMonth(month: string): string[] {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: last }, (_, i) =>
    `${month}-${String(i + 1).padStart(2, "0")}`,
  );
}

/** Día de la semana ISO (1 = lunes … 7 = domingo) de un "YYYY-MM-DD". */
export function isoWeekday(day: string): number {
  return new Date(`${day}T12:00:00Z`).getUTCDay() || 7;
}

/** Normaliza los días laborables ("12345") a un conjunto de 1..7. */
export function parseWorkdays(workdays: string): Set<number> {
  const set = new Set<number>();
  for (const ch of workdays) {
    const n = Number(ch);
    if (n >= 1 && n <= 7) set.add(n);
  }
  return set;
}

/**
 * Días laborables de un mes según el patrón del centro. Si se pasa `upTo`
 * (YYYY-MM-DD), solo hasta ese día incluido (para comparar lo previsto con lo
 * hecho a mitad de mes). Los festivos no se descuentan: se ven como días con
 * jornada prevista y 0 h hechas.
 */
export function plannedDays(month: string, workdays: string, upTo?: string): string[] {
  return serviceDaysOf(periodoMes(month), { workdays }, upTo);
}

/**
 * Cuántas veces se espera una tarea en un mes (hasta `upTo` si se da), para el
 * resumen de cumplimiento. Para las de periodo mayor que el mes devolvemos 0
 * (se enseña la fecha de la última vez en lugar de un porcentaje).
 */
export function expectedInMonth(
  freq: TaskFrequency,
  month: string,
  workdays: string,
  upTo?: string,
): number {
  return expectedInPeriodo(freq, periodoMes(month), { workdays }, upTo);
}

/**
 * Veces previstas en un periodo. En una semana, las quincenales o más largas
 * dan 0: no toca hacerlas cada semana y no deben salir como pendientes.
 */
export function expectedInPeriodo(
  freq: TaskFrequency,
  periodo: Periodo,
  servicio: Servicio,
  upTo?: string,
): number {
  const days = serviceDaysOf(periodo, servicio, upTo);
  if (periodo.tipo === "semana") return expectedInWeeks(freq, days);
  if (freq === "FORTNIGHTLY") return new Set(days.map(fortnightIndex)).size;
  if (freq === "MONTHLY") return days.length > 0 ? 1 : 0;
  return expectedInWeeks(freq, days);
}

/** Veces previstas de las tareas de periodo semanal o menor en unos días con servicio. */
function expectedInWeeks(freq: TaskFrequency, days: string[]): number {
  if (freq === "DAILY") return days.length;
  if (freq === "WEEKLY") return new Set(days.map(isoWeekMonday)).size;
  if (freq === "TWICE_WEEKLY") {
    return new Set(days.map((d) => `${isoWeekMonday(d)}${isoWeekday(d) <= 3 ? "a" : "b"}`)).size;
  }
  return 0;
}

/** Periodo de un informe de centro: un mes natural o una semana ISO. */
export type Periodo =
  | { tipo: "mes"; mes: string; days: string[] }
  | { tipo: "semana"; lunes: string; days: string[] };

export function periodoMes(month: string): Periodo {
  return { tipo: "mes", mes: month, days: daysOfMonth(month) };
}

/** Semana ISO (lunes a domingo) que contiene ese día. */
export function periodoSemana(day: string): Periodo {
  const lunes = isoWeekMonday(day);
  const t = Date.parse(`${lunes}T12:00:00Z`);
  const days = Array.from({ length: 7 }, (_, i) =>
    new Date(t + i * 86400000).toISOString().slice(0, 10),
  );
  return { tipo: "semana", lunes, days };
}

/** ?semana=YYYY-MM-DD manda sobre ?mes=YYYY-MM; si no valen, el mes actual. */
export function parsePeriodo(
  q: { semana?: string | null; mes?: string | null },
  now: Date = new Date(),
): Periodo {
  if (q.semana && esFecha(q.semana)) return periodoSemana(q.semana);
  return periodoMes(parseMonth(q.mes ?? undefined, now));
}

/** Lunes de las semanas que tocan un mes y ya han empezado. */
export function semanasDelMes(month: string, today: string): string[] {
  return [...new Set(daysOfMonth(month).map(isoWeekMonday))].filter((l) => l <= today);
}

/** Patrón de servicio de un centro: días de la semana y primer día de servicio. */
export type Servicio = { workdays: string; startsOn?: string | null };

/** Días con servicio de un periodo; ninguno antes de que empiece el servicio. */
export function serviceDaysOf(periodo: Periodo, servicio: Servicio, upTo?: string): string[] {
  const set = parseWorkdays(servicio.workdays);
  return periodo.days.filter(
    (d) =>
      set.has(isoWeekday(d)) &&
      (!servicio.startsOn || d >= servicio.startsOn) &&
      (!upTo || d <= upTo),
  );
}

/** ¿Todo el periodo es anterior al inicio del servicio? */
export function antesDelInicio(periodo: Periodo, startsOn: string | null | undefined): boolean {
  return !!startsOn && periodo.days[periodo.days.length - 1] < startsOn;
}

/** ¿Queda algún día con servicio por acabar (hoy incluido)? */
export function periodoEnCurso(periodo: Periodo, servicio: Servicio, now: Date): boolean {
  const days = serviceDaysOf(periodo, servicio);
  const last = days[days.length - 1] ?? periodo.days[periodo.days.length - 1];
  return last >= madridDayKey(now);
}

/** "YYYY-MM-DD" que existe en el calendario. */
export function esFecha(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Datos de tiempos de una incidencia. */
export type IncidentTiming = {
  status: IncidentStatus;
  firstResponseAt: Date | null;
  resolvedAt: Date | null;
};

/**
 * Aplica un cambio de estado y devuelve los nuevos tiempos:
 * - la PRIMERA vez que deja de estar abierta (en curso o resuelta) fija el
 *   tiempo de respuesta, que ya no cambia;
 * - al resolverse fija `resolvedAt`; si se reabre, se borra y se volverá a
 *   fijar cuando se resuelva de nuevo.
 * Devuelve null si el cambio no es un cambio (mismo estado).
 */
export function applyStatusChange(
  current: IncidentTiming,
  to: IncidentStatus,
  now: Date,
): IncidentTiming | null {
  if (current.status === to) return null;
  const firstResponseAt =
    current.firstResponseAt ?? (to !== "OPEN" ? now : null);
  const resolvedAt = to === "RESOLVED" ? now : null;
  return { status: to, firstResponseAt, resolvedAt };
}

/** Minutos entre dos instantes (null si falta el final). */
export function minutesBetween(from: Date, to: Date | null): number | null {
  if (!to) return null;
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / 60000));
}

/** Tipos de imagen admitidos, comprobados por la firma del fichero. */
export function sniffImage(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length > 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    bytes.length > 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export const MAX_PHOTOS = 3;
export const MAX_PHOTO_BYTES = 1_500_000;
