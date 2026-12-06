import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getCompanyStatus, canManage } from "@/lib/access";
import { isManager } from "@/lib/centros-politica";
import { listSitesFor } from "@/lib/centros";
import { viewerFrom } from "@/lib/sesion-centro";
import { formatDuration } from "@/lib/datetime";
import { SiteForm } from "./Forms";

export const dynamic = "force-dynamic";

export default async function CentrosPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!isManager(session.user.role)) redirect("/dashboard/tareas");
  if (!canManage(await getCompanyStatus(session.user.companyId))) redirect("/dashboard/informes");

  const sites = await listSitesFor(session.user.companyId, viewerFrom(session.user));

  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <h1 className="text-2xl text-navy">Centros de trabajo</h1>
      <p className="mt-1 text-sm text-navy/60">
        Para cada centro: la lista de tareas que hace tu personal, las incidencias
        que abre el cliente y las horas previstas frente a las fichadas.
      </p>

      <ul className="mt-6 divide-y divide-navy/5 overflow-hidden rounded-xl border border-navy/10 bg-white">
        {sites.length === 0 && (
          <li className="px-4 py-8 text-center text-sm text-navy/40">Aún no hay centros. Crea el primero abajo.</li>
        )}
        {sites.map((s) => (
          <li key={s.id}>
            <Link href={`/dashboard/centros/${s.id}`} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-offwhite">
              <span>
                <span className="font-medium text-navy">{s.name}</span>
                {s.address && <span className="block text-xs text-navy/50">{s.address}</span>}
              </span>
              <span className="text-right text-xs text-navy/50">
                {formatDuration(s.plannedMinutesPerDay)}/día
                {!s.active && <span className="ml-2 rounded-full bg-navy/10 px-2 py-0.5">Inactivo</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <h2 className="mt-10 text-lg text-navy">Nuevo centro</h2>
      <div className="mt-3">
        <SiteForm />
      </div>
    </main>
  );
}
