// Centros de trabajo, plantillas de tareas, registro de tareas hechas e informe
// de horas del centro. Todo pasa por withTenant (RLS por empresa); el acotado
// por CENTRO (un CLIENT solo ve el suyo, un EMPLOYEE el que tiene asignado) lo
// hace `siteIdsFor` / `assertSiteAccess`, que TODA página, acción y handler de
// centros debe llamar antes de leer o escribir.

import type { Prisma, TaskFrequency } from "@prisma/client";
import { withTenant } from "@/lib/tenant";
import { getReport } from "@/lib/reports";
import { madridDayKey, madridWallTimeToUtc } from "@/lib/datetime";
import {
  type CentroViewer,
  canCompleteTasks,
  type Periodo,
  expectedInPeriodo,
  isClient,
  isManager,
  periodKey,
  periodoMes,
  serviceDaysOf,
  startOfYearKey,
} from "@/lib/centros-politica";

export class CentroError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CentroError";
  }
}

const FREQUENCIES: TaskFrequency[] = [
  "DAILY",
  "TWICE_WEEKLY",
  "WEEKLY",
  "FORTNIGHTLY",
  "MONTHLY",
  "QUARTERLY",
  "BIANNUAL",
  "ANNUAL",
];

export function parseFrequency(value: unknown): TaskFrequency | null {
  return FREQUENCIES.includes(value as TaskFrequency)
    ? (value as TaskFrequency)
    : null;
}

// ───────────────────────── acceso por centro ─────────────────────────

/**
 * Centros que puede ver esta sesión: "ALL" para OWNER/ADMIN; el suyo para un
 * CLIENT; el asignado a su ficha para un EMPLOYEE (leído en vivo, no del JWT).
 * Cualquier otro caso → lista vacía (fail-closed, nunca "todos").
 */
export async function siteIdsFor(
  companyId: string,
  viewer: CentroViewer,
): Promise<"ALL" | string[]> {
  if (isManager(viewer.role)) return "ALL";
  if (isClient(viewer.role)) return viewer.siteId ? [viewer.siteId] : [];
  if (viewer.role === "EMPLOYEE" && viewer.employeeId) {
    const emp = await withTenant(companyId, (tx) =>
      tx.employee.findUnique({
        where: { id: viewer.employeeId! },
        select: { siteId: true, active: true },
      }),
    );
    return emp?.active && emp.siteId ? [emp.siteId] : [];
  }
  return [];
}

export async function canAccessSite(
  companyId: string,
  viewer: CentroViewer,
  siteId: string,
): Promise<boolean> {
  const ids = await siteIdsFor(companyId, viewer);
  if (ids === "ALL") {
    // Que exista en ESTA empresa (la RLS lo hace invisible si es de otra).
    const site = await withTenant(companyId, (tx) =>
      tx.site.findUnique({ where: { id: siteId }, select: { id: true } }),
    );
    return site !== null;
  }
  return ids.includes(siteId);
}

export async function assertSiteAccess(
  companyId: string,
  viewer: CentroViewer,
  siteId: string,
): Promise<void> {
  if (!(await canAccessSite(companyId, viewer, siteId))) {
    throw new CentroError("No tienes acceso a este centro.");
  }
}

// ───────────────────────── centros ─────────────────────────

/** Centros visibles para la sesión (activos primero). */
export async function listSitesFor(companyId: string, viewer: CentroViewer) {
  const ids = await siteIdsFor(companyId, viewer);
  if (ids !== "ALL" && ids.length === 0) return [];
  return withTenant(companyId, (tx) =>
    tx.site.findMany({
      where: ids === "ALL" ? {} : { id: { in: ids } },
      orderBy: [{ active: "desc" }, { name: "asc" }],
    }),
  );
}

export type SiteInput = {
  name: string;
  address: string | null;
  plannedMinutesPerDay: number;
  workdays: string;
  startsOn?: string | null;
};

export async function createSite(companyId: string, input: SiteInput) {
  return withTenant(companyId, (tx) =>
    tx.site.create({ data: { companyId, ...input } }),
  );
}

export async function updateSite(
  companyId: string,
  siteId: string,
  input: SiteInput & { active: boolean },
) {
  return withTenant(companyId, async (tx) => {
    const res = await tx.site.updateMany({ where: { id: siteId }, data: input });
    if (res.count === 0) throw new CentroError("Centro no encontrado.");
  });
}

/** Detalle de un centro para la gestión: empleados, accesos de cliente, tareas. */
export async function getSiteAdmin(companyId: string, siteId: string) {
  return withTenant(companyId, async (tx) => {
    const site = await tx.site.findUnique({ where: { id: siteId } });
    if (!site) return null;
    const [employees, clients, invitations, tasks] = await Promise.all([
      tx.employee.findMany({ orderBy: { name: "asc" } }),
      tx.user.findMany({
        where: { role: "CLIENT", siteId },
        select: { id: true, name: true, email: true, createdAt: true },
        orderBy: { name: "asc" },
      }),
      tx.invitation.findMany({
        where: { siteId, role: "CLIENT", acceptedAt: null, expiresAt: { gt: new Date() } },
        select: { id: true, name: true, email: true, expiresAt: true },
      }),
      tx.taskTemplate.findMany({
        where: { siteId },
        orderBy: [{ active: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
      }),
    ]);
    return { site, employees, clients, invitations, tasks };
  });
}

/** Asigna (o quita, con null) el centro de un empleado. */
export async function assignEmployeeToSite(
  companyId: string,
  employeeId: string,
  siteId: string | null,
) {
  return withTenant(companyId, async (tx) => {
    if (siteId) {
      const site = await tx.site.findUnique({ where: { id: siteId }, select: { id: true } });
      if (!site) throw new CentroError("Centro no encontrado.");
    }
    const res = await tx.employee.updateMany({
      where: { id: employeeId },
      data: { siteId },
    });
    if (res.count === 0) throw new CentroError("Empleado no encontrado.");
  });
}

// ───────────────────────── plantillas de tareas ─────────────────────────

export type TaskInput = {
  area: string;
  description: string;
  frequency: TaskFrequency;
};

export async function createTasks(
  companyId: string,
  siteId: string,
  tasks: TaskInput[],
) {
  return withTenant(companyId, async (tx) => {
    const site = await tx.site.findUnique({ where: { id: siteId }, select: { id: true } });
    if (!site) throw new CentroError("Centro no encontrado.");
    const last = await tx.taskTemplate.findFirst({
      where: { siteId },
      orderBy: { sortOrder: "desc" },
      select: { sortOrder: true },
    });
    let order = (last?.sortOrder ?? 0) + 1;
    await tx.taskTemplate.createMany({
      data: tasks.map((t) => ({ companyId, siteId, ...t, sortOrder: order++ })),
    });
  });
}

/** Activa o retira una tarea. No se borra: conserva su historial. */
export async function setTaskActive(companyId: string, taskId: string, active: boolean) {
  return withTenant(companyId, async (tx) => {
    const res = await tx.taskTemplate.updateMany({ where: { id: taskId }, data: { active } });
    if (res.count === 0) throw new CentroError("Tarea no encontrada.");
  });
}

// ───────────────────────── lista de control ─────────────────────────

export type ChecklistItem = {
  id: string;
  area: string;
  description: string;
  frequency: TaskFrequency;
  /** Hecha en el periodo actual (hoy / esta semana / este mes…). */
  doneAt: Date | null;
  doneBy: string | null;
  /** Última vez que se hizo, en cualquier periodo del año. */
  lastDoneAt: Date | null;
};

/**
 * Lista de control del centro en el instante `now`: cada tarea activa con si
 * está hecha en su periodo actual. Se leen los registros desde el 1 de enero
 * (el periodo más largo es el año).
 */
export async function getChecklist(
  companyId: string,
  siteId: string,
  now: Date = new Date(),
): Promise<ChecklistItem[]> {
  const since = madridWallTimeToUtc(`${startOfYearKey(now)}T00:00:00`);
  return withTenant(companyId, async (tx) => {
    const [tasks, done] = await Promise.all([
      tx.taskTemplate.findMany({
        where: { siteId, active: true },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      }),
      tx.taskCompletion.findMany({
        where: { siteId, doneAt: { gte: since } },
        orderBy: { doneAt: "desc" },
        select: { templateId: true, doneAt: true, doneBy: { select: { name: true } } },
      }),
    ]);
    return tasks.map((t) => {
      const mine = done.filter((d) => d.templateId === t.id);
      const current = periodKey(t.frequency, now);
      const inPeriod = mine.find((d) => periodKey(t.frequency, d.doneAt) === current);
      return {
        id: t.id,
        area: t.area,
        description: t.description,
        frequency: t.frequency,
        doneAt: inPeriod?.doneAt ?? null,
        doneBy: inPeriod?.doneBy.name ?? null,
        lastDoneAt: mine[0]?.doneAt ?? null,
      };
    });
  });
}

/**
 * Marca una tarea como hecha AHORA (la hora la pone el servidor, no el
 * navegador). Solo quien trabaja en ese centro o la empresa. Si ya está hecha
 * en su periodo, no se duplica.
 */
export async function completeTask(
  companyId: string,
  viewer: CentroViewer,
  templateId: string,
  note: string | null,
  now: Date = new Date(),
) {
  if (!canCompleteTasks(viewer.role)) {
    throw new CentroError("Tu cuenta no puede marcar tareas.");
  }
  const task = await withTenant(companyId, (tx) =>
    tx.taskTemplate.findUnique({ where: { id: templateId } }),
  );
  if (!task || !task.active) throw new CentroError("Tarea no encontrada.");
  await assertSiteAccess(companyId, viewer, task.siteId);

  return withTenant(companyId, async (tx) => {
    const last = await tx.taskCompletion.findFirst({
      where: { templateId },
      orderBy: { doneAt: "desc" },
      select: { doneAt: true },
    });
    if (last && periodKey(task.frequency, last.doneAt) === periodKey(task.frequency, now)) {
      throw new CentroError("Esta tarea ya está marcada en este periodo.");
    }
    return tx.taskCompletion.create({
      data: {
        companyId,
        siteId: task.siteId,
        templateId,
        doneById: viewer.id,
        doneAt: now,
        note: note?.trim() || null,
      },
    });
  });
}

function rangeOf(days: string[]): { gte: Date; lte: Date } {
  return {
    gte: madridWallTimeToUtc(`${days[0]}T00:00:00`),
    lte: madridWallTimeToUtc(`${days[days.length - 1]}T23:59:59.999`),
  };
}

export type TaskMonthSummary = {
  id: string;
  area: string;
  description: string;
  frequency: TaskFrequency;
  active: boolean;
  done: number;
  expected: number;
  lastDoneAt: Date | null;
};

/**
 * Registro del mes: cada tarea hecha con fecha, hora y quién, y el resumen de
 * cumplimiento por tarea (hechas / previstas hasta hoy).
 */
export async function getTasksMonth(
  companyId: string,
  siteId: string,
  month: string,
  now: Date = new Date(),
) {
  return getTasksPeriodo(companyId, siteId, periodoMes(month), now);
}

/** Lo mismo para un mes o una semana (PDF). */
export async function getTasksPeriodo(
  companyId: string,
  siteId: string,
  periodo: Periodo,
  now: Date = new Date(),
) {
  const range = rangeOf(periodo.days);
  const today = madridDayKey(now);
  return withTenant(companyId, async (tx) => {
    const site = await tx.site.findUnique({ where: { id: siteId } });
    if (!site) throw new CentroError("Centro no encontrado.");
    const [tasks, completions, lastAll] = await Promise.all([
      tx.taskTemplate.findMany({
        where: { siteId },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      }),
      tx.taskCompletion.findMany({
        where: { siteId, doneAt: range },
        orderBy: { doneAt: "desc" },
        select: {
          id: true,
          templateId: true,
          doneAt: true,
          note: true,
          doneBy: { select: { name: true } },
        },
      }),
      tx.taskCompletion.groupBy({
        by: ["templateId"],
        where: { siteId, doneAt: { lte: range.lte } },
        _max: { doneAt: true },
      }),
    ]);
    const lastBy = new Map(lastAll.map((l) => [l.templateId, l._max.doneAt]));
    const byTask = new Map(tasks.map((t) => [t.id, t]));
    const upTo = periodo.days[periodo.days.length - 1] < today ? undefined : today;
    const serviceDays = new Set(serviceDaysOf(periodo, site));

    // Hechas = periodos distintos con registro (una diaria hecha dos veces el
    // mismo día cuenta una); las diarias, solo en días con servicio. Así nunca
    // sale «5 de 4» por un registro en un día sin servicio.
    const doneCount = (templateId: string, freq: TaskFrequency) =>
      new Set(
        completions
          .filter((c) => c.templateId === templateId)
          .filter((c) => freq !== "DAILY" || serviceDays.has(madridDayKey(c.doneAt)))
          .map((c) => periodKey(freq, c.doneAt)),
      ).size;

    const summary: TaskMonthSummary[] = tasks
      .filter((t) => t.active || completions.some((c) => c.templateId === t.id))
      .map((t) => ({
        id: t.id,
        area: t.area,
        description: t.description,
        frequency: t.frequency,
        active: t.active,
        done: doneCount(t.id, t.frequency),
        expected: t.active ? expectedInPeriodo(t.frequency, periodo, site, upTo) : 0,
        lastDoneAt: lastBy.get(t.id) ?? null,
      }));

    const log = completions.map((c) => ({
      id: c.id,
      templateId: c.templateId,
      doneAt: c.doneAt,
      note: c.note,
      by: c.doneBy.name,
      area: byTask.get(c.templateId)?.area ?? "",
      description: byTask.get(c.templateId)?.description ?? "",
      frequency: byTask.get(c.templateId)?.frequency ?? "DAILY",
    }));

    return { site, summary, log };
  });
}

// ───────────────────────── horas del centro ─────────────────────────

/**
 * Horas previstas frente a horas hechas en el centro durante un mes, a partir
 * de los fichajes del personal asignado al centro. Previstas = jornada del
 * centro × días laborables del mes (hasta hoy si es el mes en curso).
 *
 * Segundo camino permitido a `getReport` (el primero es scopeReportToViewer):
 * solo tras `assertSiteAccess`, y solo devuelve horas y nombres del personal
 * del centro, nunca ubicaciones.
 */
export async function getSiteHours(
  companyId: string,
  siteId: string,
  month: string,
  now: Date = new Date(),
) {
  return getSiteHoursPeriodo(companyId, siteId, periodoMes(month), now);
}

/** Lo mismo para un mes o una semana (PDF). Mismas condiciones de acceso. */
export async function getSiteHoursPeriodo(
  companyId: string,
  siteId: string,
  periodo: Periodo,
  now: Date = new Date(),
) {
  const today = madridDayKey(now);
  const days = periodo.days;
  const { site, employees } = await withTenant(companyId, async (tx) => {
    const site = await tx.site.findUnique({ where: { id: siteId } });
    if (!site) throw new CentroError("Centro no encontrado.");
    const employees = await tx.employee.findMany({
      where: { siteId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
    return { site, employees };
  });

  const ids = new Set(employees.map((e) => e.id));
  const report = await getReport(companyId, { from: days[0], to: days[days.length - 1] });
  // Turno abierto: si es de hoy, cuenta hasta ahora. Si es de un día anterior,
  // faltó fichar la salida: cuenta 0 hasta que se corrija (nunca «hasta ahora»,
  // que sumaría días enteros).
  const daily = report.dailyHours
    .filter((d) => ids.has(d.employeeId))
    .map((d) => {
      const open = d.day === today ? d.pairs.find((p) => p.ongoing) : undefined;
      const extra = open ? Math.max(0, (now.getTime() - open.in.getTime()) / 60000) : 0;
      return { ...d, minutes: d.minutes + extra };
    });

  const planned = new Set(serviceDaysOf(periodo, site));
  const upTo = days[days.length - 1] < today ? days[days.length - 1] : today;

  const rows = days
    .filter((d) => d <= upTo)
    .map((day) => {
      const worked = daily.filter((d) => d.day === day);
      return {
        day,
        plannedMinutes: planned.has(day) ? site.plannedMinutesPerDay : 0,
        workedMinutes: worked.reduce((s, d) => s + d.minutes, 0),
        people: worked.map((d) => ({
          name: d.employeeName,
          minutes: d.minutes,
          pairs: d.pairs,
        })),
      };
    })
    .filter((r) => r.plannedMinutes > 0 || r.workedMinutes > 0);

  const byEmployee = employees.map((e) => ({
    name: e.name,
    minutes: daily
      .filter((d) => d.employeeId === e.id && d.day <= upTo)
      .reduce((s, d) => s + d.minutes, 0),
  }));

  return {
    site,
    rows,
    byEmployee,
    totalPlanned: rows.reduce((s, r) => s + r.plannedMinutes, 0),
    totalWorked: rows.reduce((s, r) => s + r.workedMinutes, 0),
  };
}

export type SiteWithCounts = Prisma.SiteGetPayload<object>;
