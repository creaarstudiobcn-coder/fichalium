import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { withTenant } from "@/lib/tenant";
import { hasDb, seedTenant, purgeTenant } from "./helpers";
import {
  antesDelInicio,
  applyStatusChange,
  esFecha,
  expectedInMonth,
  expectedInPeriodo,
  parsePeriodo,
  periodoEnCurso,
  periodoMes,
  periodoSemana,
  semanasDelMes,
  isoWeekMonday,
  periodKey,
  plannedDays,
  sniffImage,
  type CentroViewer,
} from "@/lib/centros-politica";
import {
  canAccessSite,
  completeTask,
  createSite,
  createTasks,
  getChecklist,
  getSiteHours,
  getSiteHoursPeriodo,
  getTasksPeriodo,
  listSitesFor,
  updateSite,
  CentroError,
} from "@/lib/centros";
import {
  createIncident,
  getIncident,
  getIncidentPhoto,
  listIncidents,
  updateIncident,
  IncidenciaError,
} from "@/lib/incidencias";
import { scopeReportToViewer } from "@/lib/reports";
import { rangoCorto, tituloPeriodo } from "@/lib/centros-pdf-textos";

// ───────────────────────── reglas puras ─────────────────────────
describe("centros — reglas puras", () => {
  it("periodos: día, semana ISO, mes, trimestre, semestre, año (hora de España)", () => {
    // 31/12/2026 23:30 en Madrid = 22:30 UTC: sigue siendo 2026.
    const d = new Date("2026-12-31T22:30:00Z");
    expect(periodKey("DAILY", d)).toBe("2026-12-31");
    expect(periodKey("WEEKLY", d)).toBe("W2026-12-28");
    expect(periodKey("MONTHLY", d)).toBe("2026-12");
    expect(periodKey("QUARTERLY", d)).toBe("2026-Q4");
    expect(periodKey("BIANNUAL", d)).toBe("2026-H2");
    expect(periodKey("ANNUAL", d)).toBe("2026");
    // 23:30 UTC del 31/12 ya es 1/1/2027 en Madrid.
    expect(periodKey("ANNUAL", new Date("2026-12-31T23:30:00Z"))).toBe("2027");
    expect(isoWeekMonday("2026-12-06")).toBe("2026-11-30"); // domingo → lunes anterior
    // 2 por semana: lunes-miércoles / jueves-domingo.
    expect(periodKey("TWICE_WEEKLY", new Date("2026-12-09T12:00:00Z"))).toBe("W2026-12-07a");
    expect(periodKey("TWICE_WEEKLY", new Date("2026-12-10T12:00:00Z"))).toBe("W2026-12-07b");
    // Quincenal: dos semanas seguidas comparten clave; la tercera no.
    const f1 = periodKey("FORTNIGHTLY", new Date("2026-12-07T12:00:00Z"));
    const f2 = periodKey("FORTNIGHTLY", new Date("2026-12-14T12:00:00Z"));
    const f3 = periodKey("FORTNIGHTLY", new Date("2026-12-21T12:00:00Z"));
    expect([f1 === f2, f2 === f3].filter(Boolean)).toHaveLength(1);
  });

  it("días previstos y veces esperadas en un mes", () => {
    // Diciembre 2026: 23 días de lunes a viernes.
    expect(plannedDays("2026-12", "12345")).toHaveLength(23);
    expect(plannedDays("2026-12", "12345", "2026-12-04")).toHaveLength(4);
    expect(expectedInMonth("DAILY", "2026-12", "12345", "2026-12-04")).toBe(4);
    expect(expectedInMonth("WEEKLY", "2026-12", "12345")).toBe(5);
    expect(expectedInMonth("TWICE_WEEKLY", "2026-12", "12345")).toBe(10);
    expect(expectedInMonth("MONTHLY", "2026-12", "12345")).toBe(1);
    expect(expectedInMonth("QUARTERLY", "2026-12", "12345")).toBe(0);
  });

  it("tiempos de incidencia: respuesta fija al primer cambio, resolución se borra al reabrir", () => {
    const t0 = new Date("2026-12-07T15:00:00Z");
    const t1 = new Date("2026-12-07T15:20:00Z");
    const t2 = new Date("2026-12-07T16:00:00Z");
    const t3 = new Date("2026-12-08T09:00:00Z");
    const open = { status: "OPEN" as const, firstResponseAt: null, resolvedAt: null };
    const inProgress = applyStatusChange(open, "IN_PROGRESS", t1)!;
    expect(inProgress.firstResponseAt).toEqual(t1);
    const resolved = applyStatusChange(inProgress, "RESOLVED", t2)!;
    expect(resolved.firstResponseAt).toEqual(t1);
    expect(resolved.resolvedAt).toEqual(t2);
    const reopened = applyStatusChange(resolved, "OPEN", t3)!;
    expect(reopened.firstResponseAt).toEqual(t1);
    expect(reopened.resolvedAt).toBeNull();
    // Resuelta directamente: la respuesta es ese mismo instante.
    expect(applyStatusChange(open, "RESOLVED", t0)!.firstResponseAt).toEqual(t0);
    expect(applyStatusChange(open, "OPEN", t0)).toBeNull();
  });

  it("solo admite imágenes reales por su firma", () => {
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0]))).toBe("image/jpeg");
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe("image/png");
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
  });

  it("el CLIENT no ve informes de fichajes de la empresa (fail-closed)", () => {
    expect(scopeReportToViewer({}, { role: "CLIENT" })).toBeNull();
    expect(scopeReportToViewer({}, { role: "OWNER" })).toEqual({});
  });
});

// ───────────────────────── integración con BD ─────────────────────────
const d = hasDb ? describe : describe.skip;

// JPEG mínimo (solo la firma; el servidor comprueba la firma, no decodifica).
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

d("centros — acceso por centro, aislamiento y append-only", () => {
  let A: Awaited<ReturnType<typeof seedTenant>>;
  let B: Awaited<ReturnType<typeof seedTenant>>;
  let siteA1: string;
  let siteA2: string;
  let siteB: string;
  let owner: CentroViewer;
  let worker: CentroViewer;
  let clientA1: CentroViewer;
  let workerUserId: string;

  beforeAll(async () => {
    A = await seedTenant("CA");
    B = await seedTenant("CB");
    siteA1 = (await createSite(A.companyId, { name: "Oficina 1", address: null, plannedMinutesPerDay: 300, workdays: "12345" })).id;
    siteA2 = (await createSite(A.companyId, { name: "Oficina 2", address: null, plannedMinutesPerDay: 120, workdays: "12345" })).id;
    siteB = (await createSite(B.companyId, { name: "Oficina B", address: null, plannedMinutesPerDay: 60, workdays: "12345" })).id;

    // Empleado de A asignado a siteA1, con cuenta; cliente de siteA1.
    const { wu, cu } = await withTenant(A.companyId, async (tx) => {
      await tx.employee.update({ where: { id: A.employee.id }, data: { siteId: siteA1 } });
      const wu = await tx.user.create({
        data: { companyId: A.companyId, email: `w.${crypto.randomUUID()}@example.com`, name: "Limpiadora", passwordHash: "x", role: "EMPLOYEE", employeeId: A.employee.id },
      });
      const cu = await tx.user.create({
        data: { companyId: A.companyId, email: `c.${crypto.randomUUID()}@example.com`, name: "Cliente", passwordHash: "x", role: "CLIENT", siteId: siteA1 },
      });
      return { wu, cu };
    });
    workerUserId = wu.id;
    owner = { id: A.ownerId, role: "OWNER" };
    worker = { id: wu.id, role: "EMPLOYEE", employeeId: A.employee.id };
    clientA1 = { id: cu.id, role: "CLIENT", siteId: siteA1 };

    await createTasks(A.companyId, siteA1, [
      { area: "Lavabos", description: "Desinfección de sanitarios", frequency: "DAILY" },
      { area: "Office", description: "Nevera por dentro", frequency: "WEEKLY" },
    ]);
    await createTasks(A.companyId, siteA2, [
      { area: "Hall", description: "Fregar", frequency: "DAILY" },
    ]);
  });

  afterAll(async () => {
    if (A) await purgeTenant(A.companyId);
    if (B) await purgeTenant(B.companyId);
    await prisma.$disconnect();
  });

  it("cada rol ve solo sus centros", async () => {
    expect((await listSitesFor(A.companyId, owner)).map((s) => s.id).sort()).toEqual([siteA1, siteA2].sort());
    expect((await listSitesFor(A.companyId, worker)).map((s) => s.id)).toEqual([siteA1]);
    expect((await listSitesFor(A.companyId, clientA1)).map((s) => s.id)).toEqual([siteA1]);
    expect(await canAccessSite(A.companyId, clientA1, siteA2)).toBe(false);
    // Un CLIENT sin centro no ve nada (nunca "todos").
    expect(await listSitesFor(A.companyId, { id: "x", role: "CLIENT", siteId: null })).toHaveLength(0);
    // El OWNER de A no "ve" un centro de B (RLS).
    expect(await canAccessSite(A.companyId, owner, siteB)).toBe(false);
  });

  it("RLS: desde A no se leen tareas, centros ni incidencias de B", async () => {
    await createTasks(B.companyId, siteB, [{ area: "B", description: "B", frequency: "DAILY" }]);
    const leaked = await withTenant(A.companyId, async (tx) => ({
      sites: await tx.site.findMany({ where: { companyId: B.companyId } }),
      tasks: await tx.taskTemplate.findMany({ where: { siteId: siteB } }),
    }));
    expect(leaked.sites).toHaveLength(0);
    expect(leaked.tasks).toHaveLength(0);
  });

  it("la limpiadora marca una tarea con hora del servidor; no se duplica en el periodo", async () => {
    const [daily] = await getChecklist(A.companyId, siteA1);
    const now = new Date();
    const done = await completeTask(A.companyId, worker, daily.id, "ok", now);
    expect(done.doneById).toBe(workerUserId);
    const list = await getChecklist(A.companyId, siteA1, now);
    expect(list.find((i) => i.id === daily.id)?.doneAt).toEqual(now);
    await expect(completeTask(A.companyId, worker, daily.id, null, now)).rejects.toBeInstanceOf(CentroError);
  });

  it("el cliente no marca tareas, y nadie marca tareas de un centro ajeno", async () => {
    const [daily] = await getChecklist(A.companyId, siteA1);
    await expect(completeTask(A.companyId, clientA1, daily.id, null)).rejects.toBeInstanceOf(CentroError);
    const [hall] = await getChecklist(A.companyId, siteA2);
    await expect(completeTask(A.companyId, worker, hall.id, null)).rejects.toBeInstanceOf(CentroError);
  });

  it("task_completions es APPEND-ONLY (UPDATE y DELETE fallan)", async () => {
    const row = await withTenant(A.companyId, (tx) => tx.taskCompletion.findFirstOrThrow());
    await expect(
      withTenant(A.companyId, (tx) =>
        tx.taskCompletion.update({ where: { id: row.id }, data: { note: "cambiado" } }),
      ),
    ).rejects.toThrow(/APPEND-ONLY/);
    await expect(
      withTenant(A.companyId, (tx) => tx.taskCompletion.delete({ where: { id: row.id } })),
    ).rejects.toThrow(/APPEND-ONLY/);
  });

  it("incidencias: el cliente abre con foto en su centro, la empresa la resuelve, tiempos guardados", async () => {
    const inc = await createIncident(A.companyId, clientA1, {
      siteId: siteA1,
      title: "Falta papel",
      description: "Lavabo de mujeres",
      photos: [{ bytes: JPEG }],
    });
    // El cliente no puede abrir en un centro que no es el suyo.
    await expect(
      createIncident(A.companyId, clientA1, { siteId: siteA2, title: "Otra", description: "", photos: [] }),
    ).rejects.toBeInstanceOf(IncidenciaError);
    // Ni subir algo que no sea una imagen.
    await expect(
      createIncident(A.companyId, clientA1, {
        siteId: siteA1,
        title: "Mala",
        description: "",
        photos: [{ bytes: new TextEncoder().encode("<html>") }],
      }),
    ).rejects.toBeInstanceOf(IncidenciaError);

    // El cliente no cambia el estado, pero sí comenta.
    await expect(updateIncident(A.companyId, clientA1, inc.id, { toStatus: "RESOLVED" })).rejects.toBeInstanceOf(IncidenciaError);
    await updateIncident(A.companyId, clientA1, inc.id, { note: "Gracias" });

    const t1 = new Date(inc.createdAt.getTime() + 10 * 60000);
    const t2 = new Date(inc.createdAt.getTime() + 45 * 60000);
    await updateIncident(A.companyId, worker, inc.id, { toStatus: "IN_PROGRESS" }, t1);
    await updateIncident(A.companyId, owner, inc.id, { toStatus: "RESOLVED", note: "Repuesto" }, t2);

    const full = await getIncident(A.companyId, clientA1, inc.id);
    expect(full?.status).toBe("RESOLVED");
    expect(full?.firstResponseAt).toEqual(t1);
    expect(full?.resolvedAt).toEqual(t2);
    expect(full?.updates.map((u) => u.toStatus)).toEqual(["OPEN", null, "IN_PROGRESS", "RESOLVED"]);

    // La foto: la ve el cliente de ese centro; no un cliente de otro centro.
    const photoId = full!.photos[0].id;
    expect(await getIncidentPhoto(A.companyId, clientA1, photoId)).not.toBeNull();
    const otherClient: CentroViewer = { id: "y", role: "CLIENT", siteId: siteA2 };
    expect(await getIncidentPhoto(A.companyId, otherClient, photoId)).toBeNull();
    expect(await getIncident(A.companyId, otherClient, inc.id)).toBeNull();
    expect(await listIncidents(A.companyId, otherClient)).toHaveLength(0);

    // incident_updates es APPEND-ONLY.
    await expect(
      withTenant(A.companyId, (tx) =>
        tx.incidentUpdate.updateMany({ where: { incidentId: inc.id }, data: { note: "x" } }),
      ),
    ).rejects.toThrow(/APPEND-ONLY/);
  });

  it("horas del centro: solo cuenta al personal asignado", async () => {
    const month = new Date().toISOString().slice(0, 7);
    const data = await getSiteHours(A.companyId, siteA1, month);
    expect(data.byEmployee.map((e) => e.name)).toEqual([A.employee.name]);
    const other = await getSiteHours(A.companyId, siteA2, month);
    expect(other.byEmployee).toHaveLength(0);
    expect(other.totalWorked).toBe(0);
  });
});

// ───────────────────────── PDF por semana y mes ─────────────────────────
describe("informes de centro — periodos", () => {
  it("la semana va de lunes a domingo y cruza meses", () => {
    const p = periodoSemana("2026-12-02");
    expect(p.days[0]).toBe("2026-11-30");
    expect(p.days[6]).toBe("2026-12-06");
    expect(rangoCorto(p.days)).toBe("30/11 – 06/12");
    expect(tituloPeriodo(p)).toBe("Setmana del 30 de novembre al 6 de desembre de 2026");
    expect(tituloPeriodo(periodoSemana("2026-12-30"))).toBe("Setmana del 28 de desembre de 2026 al 3 de gener de 2027");
    expect(tituloPeriodo(periodoSemana("2027-03-01"))).toBe("Setmana de l'1 al 7 de març de 2027");
    expect(tituloPeriodo(periodoMes("2027-04"))).toBe("Abril de 2027");
  });

  it("parámetros malos caen en el mes actual", () => {
    const now = new Date("2027-01-12T12:00:00Z");
    expect(parsePeriodo({ semana: "2027-02-31" }, now)).toEqual(periodoMes("2027-01"));
    expect(parsePeriodo({ semana: "x", mes: "2026-12" }, now)).toEqual(periodoMes("2026-12"));
    expect(parsePeriodo({ semana: "2027-01-06" }, now)).toEqual(periodoSemana("2027-01-04"));
  });

  it("previstas en una semana: diarias 5, semanales 1, quincenales y más 0", () => {
    const p = periodoSemana("2027-01-11");
    expect(expectedInPeriodo("DAILY", p, { workdays: "12345" })).toBe(5);
    expect(expectedInPeriodo("TWICE_WEEKLY", p, { workdays: "12345" })).toBe(2);
    expect(expectedInPeriodo("WEEKLY", p, { workdays: "12345" })).toBe(1);
    expect(expectedInPeriodo("FORTNIGHTLY", p, { workdays: "12345" })).toBe(0);
    expect(expectedInPeriodo("MONTHLY", p, { workdays: "12345" })).toBe(0);
    expect(expectedInPeriodo("DAILY", p, { workdays: "12345" }, "2027-01-12")).toBe(2);
  });

  it("antes del inicio del servicio no hay nada previsto", () => {
    const servicio = { workdays: "12345", startsOn: "2027-01-01" };
    expect(expectedInPeriodo("DAILY", periodoMes("2026-12"), servicio)).toBe(0);
    expect(expectedInPeriodo("WEEKLY", periodoSemana("2026-12-07"), servicio)).toBe(0);
    expect(expectedInPeriodo("DAILY", periodoSemana("2026-12-28"), servicio)).toBe(1); // solo el viernes 1
    expect(expectedInPeriodo("DAILY", periodoMes("2027-01"), servicio)).toBe(21);
    expect(antesDelInicio(periodoMes("2026-12"), "2027-01-01")).toBe(true);
    expect(antesDelInicio(periodoSemana("2026-12-28"), "2027-01-01")).toBe(false);
    expect(antesDelInicio(periodoMes("2026-12"), null)).toBe(false);
    expect(esFecha("2027-02-31")).toBe(false);
  });

  it("una semana de lunes a viernes deja de estar en curso el sábado", () => {
    const p = periodoSemana("2027-01-11");
    expect(periodoEnCurso(p, { workdays: "12345" }, new Date("2027-01-15T12:00:00Z"))).toBe(true);
    expect(periodoEnCurso(p, { workdays: "12345" }, new Date("2027-01-16T12:00:00Z"))).toBe(false);
    expect(semanasDelMes("2027-01", "2027-01-12")).toEqual(["2026-12-28", "2027-01-04", "2027-01-11"]);
  });
});

describe.skipIf(!hasDb)("informes de centro — datos", () => {
  let companyId = "";
  afterAll(async () => {
    if (companyId) await purgeTenant(companyId);
  });

  it("una salida sin fichar no suma horas hasta hoy; el turno de hoy sí cuenta", async () => {
    const t = await seedTenant("pdf-centro");
    companyId = t.companyId;
    const site = await createSite(companyId, { name: "Centro", address: "", plannedMinutesPerDay: 300, workdays: "12345" });
    await createTasks(companyId, site.id, [{ area: "Aules", description: "Airejar", frequency: "DAILY" }]);
    await withTenant(companyId, async (tx) => {
      const user = await tx.user.findFirstOrThrow({ where: { companyId } });
      const emp = await tx.employee.create({ data: { companyId, name: "Ana", email: `ana.${Date.now()}@example.com`, siteId: site.id } });
      await tx.timeEntry.create({
        data: { companyId, employeeId: emp.id, type: "CLOCK_IN", timestamp: new Date("2027-01-12T14:00:00Z"), createdBy: user.id },
      });
      const task = await tx.taskTemplate.findFirstOrThrow({ where: { siteId: site.id } });
      await tx.taskCompletion.create({
        data: { companyId, siteId: site.id, templateId: task.id, doneById: user.id, doneAt: new Date("2027-01-12T15:00:00Z") },
      });
    });
    const semana = periodoSemana("2027-01-11");
    const mismoDia = await getSiteHoursPeriodo(companyId, site.id, semana, new Date("2027-01-12T16:00:00Z"));
    expect(mismoDia.totalWorked).toBe(120);
    const despues = await getSiteHoursPeriodo(companyId, site.id, semana, new Date("2027-01-20T16:00:00Z"));
    expect(despues.totalWorked).toBe(0);
    expect(despues.totalPlanned).toBe(1500);

    await updateSite(companyId, site.id, {
      name: "Centro", address: "", plannedMinutesPerDay: 300, workdays: "12345", startsOn: "2027-01-14", active: true,
    });
    const conInicio = await getSiteHoursPeriodo(companyId, site.id, semana, new Date("2027-01-20T16:00:00Z"));
    expect(conInicio.totalPlanned).toBe(600); // jueves y viernes
    await updateSite(companyId, site.id, {
      name: "Centro", address: "", plannedMinutesPerDay: 300, workdays: "12345", startsOn: null, active: true,
    });

    const tareas = await getTasksPeriodo(companyId, site.id, semana, new Date("2027-01-20T16:00:00Z"));
    expect(tareas.summary[0]).toMatchObject({ done: 1, expected: 5 });
    const otra = await getTasksPeriodo(companyId, site.id, periodoSemana("2027-01-18"), new Date("2027-01-30T16:00:00Z"));
    expect(otra.log).toHaveLength(0);
  });
});
