import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { FREQUENCY_LABEL, parseMonth } from "@/lib/centros-politica";
import { getTasksMonth, listSitesFor } from "@/lib/centros";
import { viewerFrom } from "@/lib/sesion-centro";
import { pickSite } from "@/lib/elegir-centro";
import { DescargasPdf } from "@/components/DescargasPdf";
import { formatMadridDate, formatMadridTime, madridDayKey } from "@/lib/datetime";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

function monthLabel(month: string): string {
  return new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-15T12:00:00Z`),
  );
}

export default async function RegistroTareasPage({ searchParams }: { searchParams: Promise<SP> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { companyId } = session.user;
  const sp = await searchParams;

  // Solo centros visibles para la sesión (CLIENT: el suyo; EMPLOYEE: el asignado).
  const sites = await listSitesFor(companyId, viewerFrom(session.user));
  const site = pickSite(sites, sp.centro);
  if (!site) redirect("/dashboard/tareas");

  const month = parseMonth(Array.isArray(sp.mes) ? sp.mes[0] : sp.mes);
  const { summary, log } = await getTasksMonth(companyId, site.id, month);
  const thisMonth = madridDayKey(new Date()).slice(0, 7);

  const days = [...new Set(log.map((l) => madridDayKey(l.doneAt)))];

  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <Link href={`/dashboard/tareas?centro=${site.id}`} className="text-sm text-navy/50 hover:text-navy">← Lista de hoy</Link>
      <h1 className="mt-2 text-2xl text-navy">Registro de tareas</h1>
      <p className="text-sm text-navy/60">{site.name}</p>

      <nav className="mt-4 flex items-center gap-3 text-sm">
        <Link className="rounded-lg border border-navy/15 px-3 py-1 hover:bg-navy/5" href={`?centro=${site.id}&mes=${shiftMonth(month, -1)}`}>←</Link>
        <span className="font-medium text-navy first-letter:uppercase inline-block">{monthLabel(month)}</span>
        {month < thisMonth && (
          <Link className="rounded-lg border border-navy/15 px-3 py-1 hover:bg-navy/5" href={`?centro=${site.id}&mes=${shiftMonth(month, 1)}`}>→</Link>
        )}
      </nav>

      <DescargasPdf base="/dashboard/tareas/registro/pdf" siteId={site.id} month={month} startsOn={site.startsOn} />

      <h2 className="mt-8 text-lg text-navy">Cumplimiento</h2>
      <div className="mt-3 overflow-x-auto rounded-xl border border-navy/10 bg-white">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-navy/10 bg-offwhite text-left text-xs uppercase tracking-wide text-navy/60">
            <tr>
              <th className="px-4 py-3 font-medium">Zona</th>
              <th className="px-4 py-3 font-medium">Tarea</th>
              <th className="px-4 py-3 font-medium">Frecuencia</th>
              <th className="px-4 py-3 text-right font-medium">Hechas / previstas</th>
              <th className="px-4 py-3 font-medium">Última vez</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy/5">
            {summary.map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-2 font-medium text-navy">{t.area}</td>
                <td className="px-4 py-2 text-navy/80">{t.description}</td>
                <td className="px-4 py-2 text-navy/60">{FREQUENCY_LABEL[t.frequency]}</td>
                <td className="px-4 py-2 text-right font-mono">
                  {t.expected > 0 ? (
                    <span className={t.done >= t.expected ? "text-ficha" : "text-amber-700"}>
                      {t.done} / {t.expected}
                    </span>
                  ) : (
                    <span className="text-navy/60">{t.done}</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-navy/60">
                  {t.lastDoneAt ? formatMadridDate(t.lastDoneAt) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-navy/50">
        Previstas: según los días con servicio del centro, hasta hoy si es el mes en curso. En las
        trimestrales, semestrales y anuales se indica la última vez que se hicieron.
      </p>

      <h2 className="mt-10 text-lg text-navy">Día a día</h2>
      {days.length === 0 && <p className="mt-3 text-sm text-navy/50">No hay tareas registradas este mes.</p>}
      {days.map((day) => (
        <section key={day} className="mt-4">
          <h3 className="text-sm font-semibold text-navy">{formatMadridDate(new Date(`${day}T12:00:00Z`))}</h3>
          <ul className="mt-1 divide-y divide-navy/5 rounded-xl border border-navy/10 bg-white text-sm">
            {log
              .filter((l) => madridDayKey(l.doneAt) === day)
              .map((l) => (
                <li key={l.id} className="flex gap-4 px-4 py-2">
                  <span className="w-12 shrink-0 font-mono text-navy/60">{formatMadridTime(l.doneAt)}</span>
                  <span className="min-w-0 flex-1 text-navy">
                    <span className="font-medium">{l.area}</span> · {l.description}
                    {l.note && <span className="block text-xs text-navy/50">{l.note}</span>}
                  </span>
                  <span className="shrink-0 text-navy/50">{l.by}</span>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
