// SOLO BD de DESARROLLO (.env). Crea una empresa de limpieza con un centro de
// oficinas, su lista de tareas, 2 semanas de fichajes y tareas hechas, y tres
// incidencias, para las capturas de «Centros, tareas e incidencias».
// Uso: DEMO_PASS=… DEMO_FOTO=/ruta/foto.jpg npx tsx --env-file=.env scripts/demo/sembrar-centro.ts
import { readFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import type { TaskFrequency } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { withTenant } from "@/lib/tenant";
import { registerCompany } from "@/lib/auth/register";
import { createSite, createTasks, completeTask } from "@/lib/centros";
import { createIncident, updateIncident } from "@/lib/incidencias";
import { madridDayKey, madridWallTimeToUtc } from "@/lib/datetime";
import { isoWeekday } from "@/lib/centros-politica";

const TAREAS: [string, string, TaskFrequency][] = [
  ["Moqueta", "Retirada de sòlids del terra", "DAILY"],
  ["Moqueta", "Aspirat amb aspirador de filtre adequat", "TWICE_WEEKLY"],
  ["Moqueta i cadires", "Neteja en profunditat per injecció-extracció", "BIANNUAL"],
  ["Terres durs", "Escombrada humida i fregat amb detergent neutre", "DAILY"],
  ["Punts de contacte", "Neteja i desinfecció de poms, interruptors i botoneres", "DAILY"],
  ["Zona oberta", "Neteja de superfícies lliures de les taules", "DAILY"],
  ["Zona oberta", "Pols d'aparells de sobretaula i telèfons", "WEEKLY"],
  ["Llocs de treball", "Desinfecció de teclats, ratolins, telèfons i pantalles", "WEEKLY"],
  ["Cadires entapissades", "Aspirat de seients i respatllers", "FORTNIGHTLY"],
  ["Recepció", "Mopejat i fregat, buidatge de papereres", "DAILY"],
  ["Sales de reunions", "Taules, cadires, pantalles i comandaments", "DAILY"],
  ["Reprografia", "Fotocopiadores i contenidors de reciclatge", "DAILY"],
  ["Papereres", "Buidatge, bosses i segregació per fraccions", "DAILY"],
  ["Lavabos", "Desinfecció de sanitaris, fregat, aixetes i miralls", "DAILY"],
  ["Lavabos", "Reposició de paper, eixugamans, sabó i bosses", "DAILY"],
  ["Lavabos", "Desincrustat anticalç i neteja de l'enrajolat", "WEEKLY"],
  ["Contenidors higiènics", "Renovació completa del contenidor", "FORTNIGHTLY"],
  ["Office i lactància", "Fregat, mobiliari, electrodomèstics i papereres", "DAILY"],
  ["Office", "Interior de la nevera", "WEEKLY"],
  ["Vidres interiors", "Mampares i finestres per la cara interna", "MONTHLY"],
  ["Portes i vidres", "Empremtes fins a 1,5 m d'alçada", "WEEKLY"],
  ["Mampares", "Neteja d'ambdues cares", "QUARTERLY"],
  ["Bastiments i reixes", "Aspirat de bastiments, persianes, reixes i sòcols", "QUARTERLY"],
  ["Arxius i magatzems", "Terres i desempolsat", "MONTHLY"],
  ["Terrasses", "Escombrada, fulles i desguassos", "QUARTERLY"],
];

const at = (day: string, hhmm: string) => madridWallTimeToUtc(`${day}T${hhmm}:00`);
const addDays = (day: string, n: number) =>
  new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

async function main() {
  if ((process.env.DATABASE_URL ?? "").includes("lingering-glitter")) {
    throw new Error("¡Esto es PRODUCCIÓN! Abortado.");
  }
  const pass = process.env.DEMO_PASS;
  if (!pass) throw new Error("falta DEMO_PASS");
  const foto = readFileSync(process.env.DEMO_FOTO ?? "");
  const stamp = Date.now();

  const { company, user: owner } = await registerCompany({
    companyName: "Dependalium Global Services, S.L.",
    name: "Iván López",
    email: `demo.centro.${stamp}@example.com`,
    password: pass,
  });
  const companyId = company.id;
  const site = await createSite(companyId, {
    name: "Oficines planta 6a (demostració)",
    address: "Barcelona",
    plannedMinutesPerDay: 300,
    workdays: "12345",
  });
  await createTasks(
    companyId,
    site.id,
    TAREAS.map(([area, description, frequency]) => ({ area, description, frequency })),
  );

  const hash = await bcrypt.hash(pass, 12);
  const { worker, client, employeeId } = await withTenant(companyId, async (tx) => {
    const emp = await tx.employee.create({
      data: { companyId, name: "Marta Puig", email: `marta.${stamp}@example.com`, siteId: site.id },
    });
    const worker = await tx.user.create({
      data: { companyId, email: `marta.${stamp}@example.com`, name: "Marta Puig", passwordHash: hash, role: "EMPLOYEE", employeeId: emp.id },
    });
    const client = await tx.user.create({
      data: { companyId, email: `client.${stamp}@example.com`, name: "Responsable del contracte", passwordHash: hash, role: "CLIENT", siteId: site.id },
    });
    return { worker, client, employeeId: emp.id };
  });
  const wv = { id: worker.id, role: "EMPLOYEE", employeeId };
  const cv = { id: client.id, role: "CLIENT", siteId: site.id };
  const ov = { id: owner.id, role: "OWNER" };

  // 15 días naturales hacia atrás, solo laborables (lunes a viernes).
  const today = madridDayKey(new Date());
  const days: string[] = [];
  for (let i = 15; i >= 1; i--) {
    const d = addDays(today, -i);
    if (isoWeekday(d) <= 5) days.push(d);
  }

  // Fichajes 15:00-20:00 con unos minutos de variación.
  await withTenant(companyId, (tx) =>
    tx.timeEntry.createMany({
      data: days.flatMap((d, k) => [
        { companyId, employeeId, type: "CLOCK_IN" as const, timestamp: at(d, `14:5${k % 8}`), createdBy: worker.id },
        { companyId, employeeId, type: "CLOCK_OUT" as const, timestamp: at(d, `20:0${(k * 3) % 7}`), createdBy: worker.id },
      ]),
    }),
  );

  // Tareas hechas: cada día, en orden y repartidas por la tarde. completeTask
  // ya respeta los periodos (las semanales salen una vez por semana, etc.).
  const tasks = await withTenant(companyId, (tx) =>
    tx.taskTemplate.findMany({ where: { siteId: site.id }, orderBy: { sortOrder: "asc" } }),
  );
  // Las trimestrales y la semestral se hicieron en octubre.
  for (const t of tasks.filter((t) => ["QUARTERLY", "BIANNUAL"].includes(t.frequency))) {
    await completeTask(companyId, wv, t.id, null, at("2026-10-15", "16:30"));
  }
  for (const d of days) {
    let minute = 15 * 60 + 5;
    for (const t of tasks) {
      if (["QUARTERLY", "BIANNUAL"].includes(t.frequency)) continue;
      // Las periódicas, el día que toca: martes y jueves, miércoles, primer lunes…
      const wd = isoWeekday(d);
      if (t.frequency === "TWICE_WEEKLY" && wd !== 2 && wd !== 4) continue;
      if (t.frequency === "WEEKLY" && wd !== 3) continue;
      if (t.frequency === "FORTNIGHTLY" && wd !== 5) continue;
      minute += 9 + ((minute * 7) % 5);
      if (minute > 19 * 60 + 50) minute = 19 * 60 + 50;
      const hhmm = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
      try {
        await completeTask(companyId, wv, t.id, null, at(d, hhmm));
      } catch {
        // ya hecha en su periodo (p. ej. mensual): se salta
      }
    }
  }

  // Incidencias.
  const d1 = days[days.length - 3];
  const d2 = days[days.length - 1];
  const i1 = await createIncident(companyId, cv, {
    siteId: site.id,
    title: "Falta paper eixugamans al lavabo de dones",
    description: "El dispensador de la dreta està buit des del matí.",
    photos: [{ bytes: new Uint8Array(foto) }],
  }, at(d1, "11:05"));
  await updateIncident(companyId, ov, i1.id, { toStatus: "IN_PROGRESS", note: "Avisada la Marta; hi passa en començar el torn." }, at(d1, "11:14"));
  await updateIncident(companyId, wv, i1.id, { toStatus: "RESOLVED", note: "Dispensador reposat i revisat. Deixo una caixa de reserva a l'office." }, at(d1, "15:12"));

  const i2 = await createIncident(companyId, cv, {
    siteId: site.id,
    title: "Taca de cafè a la moqueta de la sala 3",
    description: "Al costat de la taula, uns 30 cm.",
    photos: [],
  }, at(d2, "10:40"));
  await updateIncident(companyId, wv, i2.id, { toStatus: "IN_PROGRESS", note: "Tractada amb desplaçador; queda una ombra. Programo injecció-extracció puntual." }, at(d2, "15:20"));

  const i3 = await createIncident(companyId, cv, {
    siteId: site.id,
    title: "Contenidor de paper ple a reprografia",
    description: "",
    photos: [],
  }, at(d2, "18:35"));

  // Hoy no se marca nada: la lista sale como al empezar el turno.
  console.log(
    JSON.stringify({
      companyId,
      siteId: site.id,
      owner: owner.email,
      worker: worker.email,
      client: client.email,
      incidencias: [i1.id, i2.id, i3.id],
    }),
  );
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
