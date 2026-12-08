import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { isManager, parseMonth } from "@/lib/centros-politica";
import { assertSiteAccess, getSiteHours, listSitesFor } from "@/lib/centros";
import { viewerFrom } from "@/lib/sesion-centro";
import { pickSite } from "@/lib/elegir-centro";
import { DescargasPdf } from "@/components/DescargasPdf";
import { formatDuration, formatMadridDate, formatMadridTime, madridDayKey } from "@/lib/datetime";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 7);
}

/**
 * Horas previstas frente a horas fichadas en un centro. La ven la empresa
 * (OWNER/ADMIN) y el responsable del cliente de ESE centro. El personal del
 * centro ve su jornada en «Informes».
 */
export default async function HorasCentroPage({ searchParams }: { searchParams: Promise<SP> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { companyId, role } = session.user;
  if (!isManager(role) && role !== "CLIENT") redirect("/dashboard/informes");
  const viewer = viewerFrom(session.user);
  const sp = await searchParams;

  const sites = await listSitesFor(companyId, viewer);
  const site = pickSite(sites, sp.centro);
  if (!site) redirect(isManager(role) ? "/dashboard/centros" : "/dashboard/incidencias");
  await assertSiteAccess(companyId, viewer, site.id);

  const month = parseMonth(Array.isArray(sp.mes) ? sp.mes[0] : sp.mes);
  const today = madridDayKey(new Date());
  const thisMonth = today.slice(0, 7);
  const data = await getSiteHours(companyId, site.id, month);
  const diff = data.totalWorked - data.totalPlanned;
  const label = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-15T12:00:00Z`),
  );

  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <p className="text-sm text-navy/50">{site.name}</p>
      <h1 className="text-2xl text-navy">Horas del centro</h1>
      <p className="mt-1 text-sm text-navy/60">
        Horas fichadas por el personal del centro frente a las previstas (
        {formatDuration(site.plannedMinutesPerDay)} por día con servicio).
      </p>

      <nav className="mt-4 flex items-center gap-3 text-sm">
        <Link className="rounded-lg border border-navy/15 px-3 py-1 hover:bg-navy/5" href={`?centro=${site.id}&mes=${shiftMonth(month, -1)}`}>←</Link>
        <span className="font-medium text-navy first-letter:uppercase inline-block">{label}</span>
        {month < thisMonth && (
          <Link className="rounded-lg border border-navy/15 px-3 py-1 hover:bg-navy/5" href={`?centro=${site.id}&mes=${shiftMonth(month, 1)}`}>→</Link>
        )}
      </nav>

      <DescargasPdf base="/dashboard/horas-centro/pdf" siteId={site.id} month={month} startsOn={site.startsOn} />

      <dl className="mt-6 grid gap-3 rounded-xl border border-navy/10 bg-white p-5 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs uppercase tracking-wide text-navy/50">Previstas{month === thisMonth ? " hasta hoy" : ""}</dt>
          <dd className="mt-1 font-mono text-lg text-navy">{formatDuration(data.totalPlanned)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-navy/50">Fichadas</dt>
          <dd className="mt-1 font-mono text-lg text-navy">{formatDuration(data.totalWorked)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-navy/50">Diferencia</dt>
          <dd className={`mt-1 font-mono text-lg ${diff < 0 ? "text-amber-700" : "text-ficha"}`}>
            {diff < 0 ? "−" : "+"}
            {formatDuration(Math.abs(diff))}
          </dd>
        </div>
      </dl>

      {data.byEmployee.length > 0 && (
        <p className="mt-3 text-sm text-navy/60">
          {data.byEmployee.map((e) => `${e.name}: ${formatDuration(e.minutes)}`).join(" · ")}
        </p>
      )}

      <div className="mt-6 overflow-x-auto rounded-xl border border-navy/10 bg-white">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-navy/10 bg-offwhite text-left text-xs uppercase tracking-wide text-navy/60">
            <tr>
              <th className="px-4 py-3 font-medium">Día</th>
              <th className="px-4 py-3 text-right font-medium">Previstas</th>
              <th className="px-4 py-3 text-right font-medium">Fichadas</th>
              <th className="px-4 py-3 font-medium">Entradas y salidas</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy/5">
            {data.rows.length === 0 && (
              <tr><td colSpan={4} className="px-4 py-8 text-center text-navy/40">Sin días con servicio en este periodo.</td></tr>
            )}
            {data.rows.map((r) => (
              <tr key={r.day}>
                <td className="whitespace-nowrap px-4 py-2 text-navy">{formatMadridDate(new Date(`${r.day}T12:00:00Z`))}</td>
                <td className="px-4 py-2 text-right font-mono text-navy/60">{formatDuration(r.plannedMinutes)}</td>
                <td className={`px-4 py-2 text-right font-mono ${r.workedMinutes < r.plannedMinutes ? "text-amber-700" : "text-navy"}`}>
                  {formatDuration(r.workedMinutes)}
                </td>
                <td className="px-4 py-2 text-xs text-navy/60">
                  {r.people.map((p) => (
                    <span key={p.name} className="block">
                      {p.name}:{" "}
                      {p.pairs
                        .map((x) => `${formatMadridTime(x.in)}–${x.out ? formatMadridTime(x.out) : r.day === today ? "en curso" : "sin salida"}`)
                        .join(", ")}
                    </span>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-navy/50">
        Los festivos aparecen como días previstos sin horas fichadas.
      </p>
    </main>
  );
}
