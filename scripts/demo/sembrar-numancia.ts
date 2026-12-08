// SOLO BD de DESARROLLO (.env). Centro de ejemplo con las tareas de un fichero
// «zona | tarea | frecuencia», dos personas inventadas y dos semanas de datos,
// para enseñar los PDF de centro.
// Uso: DEMO_PASS=… DEMO_TAREAS=/ruta/tasques.txt npx tsx --env-file=.env scripts/demo/sembrar-numancia.ts
import { readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import type { TaskFrequency } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withTenant } from "@/lib/tenant";
import { registerCompany } from "@/lib/auth/register";
import { createSite, createTasks } from "@/lib/centros";
import { madridDayKey, madridWallTimeToUtc } from "@/lib/datetime";
import { isoWeekday } from "@/lib/centros-politica";

const FREC: Record<string, TaskFrequency> = {
  diaria: "DAILY", semanal: "WEEKLY", quincenal: "FORTNIGHTLY", mensual: "MONTHLY",
  trimestral: "QUARTERLY", semestral: "BIANNUAL", anual: "ANNUAL",
};
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const at = (day: string, m: number) => madridWallTimeToUtc(`${day}T${hhmm(m)}:00`);

async function main() {
  if ((process.env.DATABASE_URL ?? "").includes("lingering-glitter")) throw new Error("¡Esto es PRODUCCIÓN! Abortado.");
  const pass = process.env.DEMO_PASS;
  if (!pass) throw new Error("falta DEMO_PASS");
  const tareas = readFileSync(process.env.DEMO_TAREAS ?? "", "utf8").trim().split("\n").map((l) => {
    const [area, description, f] = l.split("|").map((x) => x.trim());
    if (!FREC[f]) throw new Error(`frecuencia desconocida: ${l}`);
    return { area, description, frequency: FREC[f] };
  });
  const stamp = Date.now();
  const mail = (n: string) => `demo.${n}.${stamp}@example.com`;
  const { company } = await registerCompany({
    companyName: "Dependalium Global Services, S.L.", name: "Empresa", email: mail("empresa"), password: pass,
  });
  const companyId = company.id;
  const nuevo = (name: string) => createSite(companyId, { name, address: "", plannedMinutesPerDay: 540, workdays: "12345" });
  const site = await nuevo("Institut Numància (exemple)");
  const otro = await nuevo("Altre centre");
  await createTasks(companyId, site.id, tareas);
  const hash = await bcrypt.hash(pass, 12);

  const days: string[] = [];
  for (let i = 15; i >= 1; i--) {
    const d = madridDayKey(new Date(Date.now() - i * 86400000));
    if (isoWeekday(d) <= 5) days.push(d);
  }
  await withTenant(companyId, async (tx) => {
    await tx.user.create({ data: { companyId, email: mail("client"), name: "Responsable", passwordHash: hash, role: "CLIENT", siteId: site.id } });
    const users: { id: string; employeeId: string }[] = [];
    for (const [k, name] of ["Laura Exemple", "Marta Exemple"].entries()) {
      const e = await tx.employee.create({ data: { companyId, name, email: mail(`emp${k}`), siteId: site.id } });
      const u = await tx.user.create({ data: { companyId, email: mail(`emp${k}`), name, passwordHash: hash, role: "EMPLOYEE", employeeId: e.id } });
      users.push({ id: u.id, employeeId: e.id });
    }
    // Turnos de 14:30 a 19:00 con unos minutos de diferencia.
    await tx.timeEntry.createMany({
      data: days.flatMap((d, i) => users.flatMap((u, k) => [
        { companyId, employeeId: u.employeeId, type: "CLOCK_IN" as const, timestamp: at(d, 14 * 60 + 26 + ((i + k * 2) % 5)), createdBy: u.id },
        { companyId, employeeId: u.employeeId, type: "CLOCK_OUT" as const, timestamp: at(d, 19 * 60 + ((i * 2 + k) % 6) - (i === days.length - 3 && k === 1 ? 35 : 0)), createdBy: u.id },
      ])),
    });
    const tasks = await tx.taskTemplate.findMany({ where: { siteId: site.id }, orderBy: { sortOrder: "asc" } });
    const diarias = tasks.filter((t) => t.frequency === "DAILY");
    await tx.taskCompletion.createMany({
      data: days.flatMap((d, i) => tasks.flatMap((t, n) => {
        const wd = isoWeekday(d);
        if (t.frequency === "WEEKLY" && wd !== 1 + (n % 5)) return [];
        if (t.frequency === "FORTNIGHTLY" && !(wd === 5 && i >= 5 && i < 10)) return [];
        if (t.frequency === "MONTHLY" && !(wd === 3 && i >= 5 && i < 10)) return [];
        if (["QUARTERLY", "BIANNUAL", "ANNUAL"].includes(t.frequency)) return [];
        const sinHacer = t.id === diarias[10]?.id && i === days.length - 3;
        if (sinHacer) return [];
        const nota = t.id === diarias[4]?.id && i === days.length - 4 ? "Queda poc paper eixugamans al magatzem." : null;
        return [{ companyId, siteId: site.id, templateId: t.id, doneById: users[n % 2].id, doneAt: at(d, 14 * 60 + 40 + Math.floor((n * 250) / tasks.length) + (i % 4)), note: nota }];
      })),
    });
  }, );
  console.log(JSON.stringify({ companyId, siteId: site.id, otro: otro.id, stamp }));
}
main().finally(() => prisma.$disconnect());
