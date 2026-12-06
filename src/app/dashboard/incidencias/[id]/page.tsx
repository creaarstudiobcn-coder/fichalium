import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getCompanyStatus, canManage } from "@/lib/access";
import { STATUS_LABEL, canChangeIncidentStatus, minutesBetween } from "@/lib/centros-politica";
import { getIncident } from "@/lib/incidencias";
import { viewerFrom } from "@/lib/sesion-centro";
import { formatDuration, formatMadrid } from "@/lib/datetime";
import { STATUS_STYLE } from "../estilos";
import { GestionIncidencia } from "./GestionIncidencia";

export const dynamic = "force-dynamic";

export default async function IncidenciaPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { companyId, role } = session.user;
  const { id } = await params;
  const incident = await getIncident(companyId, viewerFrom(session.user), id);
  if (!incident) notFound();
  const writable = canManage(await getCompanyStatus(companyId));
  const resp = minutesBetween(incident.createdAt, incident.firstResponseAt);
  const res = minutesBetween(incident.createdAt, incident.resolvedAt);

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <Link href="/dashboard/incidencias" className="text-sm text-navy/50 hover:text-navy">← Incidencias</Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-navy/50">{incident.site.name}</p>
          <h1 className="text-2xl text-navy">{incident.title}</h1>
        </div>
        <span className={`rounded-full px-3 py-1 text-sm font-medium ${STATUS_STYLE[incident.status]}`}>
          {STATUS_LABEL[incident.status]}
        </span>
      </div>

      <dl className="mt-6 grid gap-3 rounded-xl border border-navy/10 bg-white p-5 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs uppercase tracking-wide text-navy/50">Abierta</dt>
          <dd className="mt-1 font-mono text-navy">{formatMadrid(incident.createdAt)}</dd>
          <dd className="text-xs text-navy/50">por {incident.createdBy.name}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-navy/50">Tiempo de respuesta</dt>
          <dd className="mt-1 font-mono text-navy">{resp === null ? "Pendiente" : formatDuration(resp)}</dd>
          {incident.firstResponseAt && <dd className="text-xs text-navy/50">{formatMadrid(incident.firstResponseAt)}</dd>}
        </div>
        <div>
          <dt className="text-xs uppercase tracking-wide text-navy/50">Tiempo de resolución</dt>
          <dd className="mt-1 font-mono text-navy">{res === null ? "Pendiente" : formatDuration(res)}</dd>
          {incident.resolvedAt && <dd className="text-xs text-navy/50">{formatMadrid(incident.resolvedAt)}</dd>}
        </div>
      </dl>

      {incident.description && (
        <p className="mt-6 whitespace-pre-line text-sm text-navy/80">{incident.description}</p>
      )}

      {incident.photos.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-3">
          {incident.photos.map((p, i) => (
            <a key={p.id} href={`/dashboard/incidencias/foto/${p.id}`} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/dashboard/incidencias/foto/${p.id}`}
                alt={`Foto ${i + 1} de la incidencia`}
                className="h-40 w-40 rounded-lg border border-navy/10 object-cover"
              />
            </a>
          ))}
        </div>
      )}

      <h2 className="mt-10 text-lg text-navy">Seguimiento</h2>
      <ol className="mt-3 space-y-3 border-l border-navy/10 pl-5">
        {incident.updates.map((u) => (
          <li key={u.id} className="text-sm">
            <p className="font-mono text-xs text-navy/50">
              {formatMadrid(u.createdAt)} · {u.author.name}
            </p>
            {u.toStatus && u.fromStatus && (
              <p className="text-navy">
                {STATUS_LABEL[u.fromStatus]} → <strong>{STATUS_LABEL[u.toStatus]}</strong>
              </p>
            )}
            {u.note && <p className="whitespace-pre-line text-navy/80">{u.note}</p>}
          </li>
        ))}
      </ol>

      {writable && (
        <div className="mt-6">
          <GestionIncidencia
            incidentId={incident.id}
            status={incident.status}
            canChange={canChangeIncidentStatus(role)}
          />
        </div>
      )}
    </main>
  );
}
