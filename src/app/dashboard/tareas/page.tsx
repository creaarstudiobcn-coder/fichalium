import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getCompanyStatus, canManage } from "@/lib/access";
import { FREQUENCY_LABEL, canCompleteTasks, isManager } from "@/lib/centros-politica";
import { getChecklist, listSitesFor } from "@/lib/centros";
import { viewerFrom } from "@/lib/sesion-centro";
import { pickSite } from "@/lib/elegir-centro";
import { formatMadrid, formatMadridDate, formatMadridTime } from "@/lib/datetime";
import { MarcarTarea } from "./MarcarTarea";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

export default async function TareasPage({ searchParams }: { searchParams: Promise<SP> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const { companyId, role } = session.user;
  const viewer = viewerFrom(session.user);

  const sites = await listSitesFor(companyId, viewer);
  const site = pickSite(sites, (await searchParams).centro);
  const writable = canCompleteTasks(role) && canManage(await getCompanyStatus(companyId));

  if (!site) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <h1 className="text-2xl text-navy">Tareas</h1>
        <p className="mt-4 rounded-lg bg-offwhite px-4 py-3 text-sm text-navy/70">
          {isManager(role) ? (
            <>No hay centros todavía. <Link className="underline" href="/dashboard/centros">Crea uno</Link>.</>
          ) : (
            "Tu cuenta no tiene ningún centro asignado. Pídeselo a tu empresa."
          )}
        </p>
      </main>
    );
  }

  const now = new Date();
  const items = await getChecklist(companyId, site.id, now);
  const pending = items.filter((i) => !i.doneAt);
  const areas = [...new Set(items.map((i) => i.area))];

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-navy/50">{site.name}</p>
          <h1 className="text-2xl text-navy">Lista de tareas</h1>
          <p className="mt-1 text-sm text-navy/60">
            {formatMadridDate(now)} · {items.length - pending.length} de {items.length} hechas en su periodo
          </p>
        </div>
        <Link
          href={`/dashboard/tareas/registro?centro=${site.id}`}
          className="rounded-lg border border-navy/15 px-3 py-1.5 text-sm font-medium text-navy/80 hover:bg-navy/5"
        >
          Registro del mes →
        </Link>
      </header>

      {sites.length > 1 && (
        <nav className="mt-4 flex flex-wrap gap-2 text-sm">
          {sites.map((s) => (
            <Link
              key={s.id}
              href={`/dashboard/tareas?centro=${s.id}`}
              className={`rounded-lg px-3 py-1 ${s.id === site.id ? "bg-navy text-white" : "text-navy/60 hover:bg-navy/5"}`}
            >
              {s.name}
            </Link>
          ))}
        </nav>
      )}

      {items.length === 0 && (
        <p className="mt-6 rounded-lg bg-offwhite px-4 py-3 text-sm text-navy/70">Este centro aún no tiene tareas.</p>
      )}

      {areas.map((area) => (
        <section key={area} className="mt-6">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-navy/60">{area}</h2>
          <ul className="mt-2 divide-y divide-navy/5 rounded-xl border border-navy/10 bg-white">
            {items
              .filter((i) => i.area === area)
              .map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-4 px-4 py-3">
                  <div className="min-w-0">
                    <p className={`text-sm ${i.doneAt ? "text-navy/50 line-through" : "text-navy"}`}>{i.description}</p>
                    <p className="mt-0.5 text-xs text-navy/50">
                      {FREQUENCY_LABEL[i.frequency]}
                      {i.doneAt
                        ? ` · hecha a las ${formatMadridTime(i.doneAt)}${i.frequency === "DAILY" ? "" : ` del ${formatMadridDate(i.doneAt)}`} por ${i.doneBy}`
                        : i.lastDoneAt
                          ? ` · última vez ${formatMadrid(i.lastDoneAt)}`
                          : ""}
                    </p>
                  </div>
                  {i.doneAt ? (
                    <span className="shrink-0 rounded-full bg-ficha/15 px-3 py-1 text-xs font-medium text-ficha">✓ Hecha</span>
                  ) : writable ? (
                    <MarcarTarea taskId={i.id} />
                  ) : (
                    <span className="shrink-0 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">Pendiente</span>
                  )}
                </li>
              ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
