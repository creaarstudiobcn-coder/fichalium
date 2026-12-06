import Link from "next/link";
import { redirect } from "next/navigation";
import type { IncidentStatus } from "@prisma/client";
import { auth } from "@/auth";
import { getCompanyStatus, canManage } from "@/lib/access";
import { STATUS_LABEL, canCreateIncident, isManager, minutesBetween } from "@/lib/centros-politica";
import { listSitesFor } from "@/lib/centros";
import { listIncidents } from "@/lib/incidencias";
import { viewerFrom } from "@/lib/sesion-centro";
import { formatDuration, formatMadrid } from "@/lib/datetime";
import { NuevaIncidencia } from "./NuevaIncidencia";
import { STATUS_STYLE } from "./estilos";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

export default async function IncidenciasPage({ searchParams }: { searchParams: Promise<SP> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { companyId, role } = session.user;
  const viewer = viewerFrom(session.user);
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const estado = one(sp.estado);
  const status = (["OPEN", "IN_PROGRESS", "RESOLVED"] as const).find((s) => s === estado);

  const [sites, incidents, companyStatus] = await Promise.all([
    listSitesFor(companyId, viewer),
    listIncidents(companyId, viewer, { siteId: one(sp.centro), status }),
    getCompanyStatus(companyId),
  ]);
  const activeSites = sites.filter((s) => s.active);
  const canCreate = canCreateIncident(role) && canManage(companyStatus) && activeSites.length > 0;

  const filterHref = (s?: string) => {
    const q = new URLSearchParams();
    if (one(sp.centro)) q.set("centro", one(sp.centro)!);
    if (s) q.set("estado", s);
    return `?${q.toString()}`;
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <h1 className="text-2xl text-navy">Incidencias</h1>
      <p className="mt-1 text-sm text-navy/60">
        {role === "CLIENT"
          ? "Comunica cualquier incidencia del servicio, con fotos si hace falta. Verás cuándo se atiende y cuándo queda resuelta."
          : "Incidencias de los centros: pásalas a «En curso» al atenderlas y a «Resuelta» al acabar. Se guardan los tiempos."}
      </p>

      {canCreate && (
        <section className="mt-6">
          <NuevaIncidencia sites={activeSites.map((s) => ({ id: s.id, name: s.name }))} />
        </section>
      )}
      {sites.length === 0 && (
        <p className="mt-6 rounded-lg bg-offwhite px-4 py-3 text-sm text-navy/70">
          {isManager(role) ? "Crea primero un centro en «Centros»." : "Tu cuenta no tiene ningún centro asignado."}
        </p>
      )}

      <nav className="mt-8 flex flex-wrap gap-2 text-sm">
        {[undefined, "OPEN", "IN_PROGRESS", "RESOLVED"].map((s) => (
          <Link
            key={s ?? "all"}
            href={filterHref(s)}
            className={`rounded-lg px-3 py-1 ${status === s ? "bg-navy text-white" : "text-navy/60 hover:bg-navy/5"}`}
          >
            {s ? STATUS_LABEL[s as IncidentStatus] : "Todas"}
          </Link>
        ))}
      </nav>

      <div className="mt-3 overflow-x-auto rounded-xl border border-navy/10 bg-white">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-navy/10 bg-offwhite text-left text-xs uppercase tracking-wide text-navy/60">
            <tr>
              <th className="px-4 py-3 font-medium">Incidencia</th>
              <th className="px-4 py-3 font-medium">Estado</th>
              <th className="px-4 py-3 font-medium">Abierta</th>
              <th className="px-4 py-3 font-medium">Respuesta</th>
              <th className="px-4 py-3 font-medium">Resolución</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-navy/5">
            {incidents.length === 0 && (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-navy/40">No hay incidencias.</td></tr>
            )}
            {incidents.map((i) => {
              const resp = minutesBetween(i.createdAt, i.firstResponseAt);
              const res = minutesBetween(i.createdAt, i.resolvedAt);
              return (
                <tr key={i.id} className="hover:bg-offwhite">
                  <td className="px-4 py-3">
                    <Link href={`/dashboard/incidencias/${i.id}`} className="font-medium text-navy hover:underline">
                      {i.title}
                    </Link>
                    <span className="block text-xs text-navy/50">
                      {i.site.name} · {i.createdBy.name}
                      {i._count.photos > 0 && ` · ${i._count.photos} foto${i._count.photos > 1 ? "s" : ""}`}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[i.status]}`}>
                      {STATUS_LABEL[i.status]}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-navy/60">{formatMadrid(i.createdAt)}</td>
                  <td className="px-4 py-3 font-mono text-navy/60">{resp === null ? "—" : formatDuration(resp)}</td>
                  <td className="px-4 py-3 font-mono text-navy/60">{res === null ? "—" : formatDuration(res)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}
