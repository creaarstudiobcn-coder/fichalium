import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getCompanyStatus, canManage } from "@/lib/access";
import { FREQUENCY_LABEL, isManager } from "@/lib/centros-politica";
import { getSiteAdmin } from "@/lib/centros";
import { formatMadrid } from "@/lib/datetime";
import { assignEmployeeAction, setTaskActiveAction } from "../actions";
import { InviteClientForm, SiteForm, TasksForm } from "../Forms";

export const dynamic = "force-dynamic";

const small =
  "rounded-lg border border-navy/15 px-3 py-1.5 text-xs font-medium text-navy/80 transition hover:bg-navy/5";

export default async function CentroPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  if (!isManager(session.user.role)) redirect("/dashboard/tareas");
  if (!canManage(await getCompanyStatus(session.user.companyId))) redirect("/dashboard/informes");

  const { id } = await params;
  const data = await getSiteAdmin(session.user.companyId, id);
  if (!data) notFound();
  const { site, employees, clients, invitations, tasks } = data;
  const assigned = employees.filter((e) => e.siteId === site.id);
  const available = employees.filter((e) => e.active && e.siteId !== site.id);

  return (
    <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <Link href="/dashboard/centros" className="text-sm text-navy/50 hover:text-navy">← Centros</Link>
      <h1 className="mt-2 text-2xl text-navy">{site.name}</h1>
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        <Link className={small} href={`/dashboard/tareas?centro=${site.id}`}>Lista de tareas de hoy</Link>
        <Link className={small} href={`/dashboard/tareas/registro?centro=${site.id}`}>Registro de tareas</Link>
        <Link className={small} href={`/dashboard/incidencias?centro=${site.id}`}>Incidencias</Link>
        <Link className={small} href={`/dashboard/horas-centro?centro=${site.id}`}>Horas del centro</Link>
      </div>

      <section className="mt-8">
        <h2 className="text-lg text-navy">Datos y jornada prevista</h2>
        <div className="mt-3">
          <SiteForm
            site={{
              id: site.id,
              name: site.name,
              address: site.address,
              plannedMinutesPerDay: site.plannedMinutesPerDay,
              workdays: site.workdays,
              startsOn: site.startsOn,
              active: site.active,
            }}
          />
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-lg text-navy">Personal asignado</h2>
        <p className="mt-1 text-sm text-navy/60">
          Verá la lista de tareas de este centro al entrar, y sus fichajes cuentan
          en las horas del centro.
        </p>
        <ul className="mt-3 divide-y divide-navy/5 rounded-xl border border-navy/10 bg-white">
          {assigned.length === 0 && <li className="px-4 py-4 text-sm text-navy/40">Nadie asignado todavía.</li>}
          {assigned.map((e) => (
            <li key={e.id} className="flex items-center justify-between px-4 py-3 text-sm">
              <span className="text-navy">{e.name}{!e.active && " (desactivado)"}</span>
              <form action={assignEmployeeAction}>
                <input type="hidden" name="siteId" value={site.id} />
                <input type="hidden" name="employeeId" value={e.id} />
                <input type="hidden" name="assign" value="false" />
                <button className={small}>Quitar</button>
              </form>
            </li>
          ))}
        </ul>
        {available.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {available.map((e) => (
              <form key={e.id} action={assignEmployeeAction}>
                <input type="hidden" name="siteId" value={site.id} />
                <input type="hidden" name="employeeId" value={e.id} />
                <input type="hidden" name="assign" value="true" />
                <button className={small}>+ {e.name}</button>
              </form>
            ))}
          </div>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-lg text-navy">Tareas del centro</h2>
        <div className="mt-3 overflow-x-auto rounded-xl border border-navy/10 bg-white">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="border-b border-navy/10 bg-offwhite text-left text-xs uppercase tracking-wide text-navy/60">
              <tr>
                <th className="px-4 py-3 font-medium">Zona</th>
                <th className="px-4 py-3 font-medium">Tarea</th>
                <th className="px-4 py-3 font-medium">Frecuencia</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-navy/5">
              {tasks.length === 0 && (
                <tr><td colSpan={4} className="px-4 py-6 text-center text-navy/40">Sin tareas. Añádelas abajo.</td></tr>
              )}
              {tasks.map((t) => (
                <tr key={t.id} className={t.active ? "" : "bg-offwhite/60 text-navy/40"}>
                  <td className="px-4 py-2 font-medium text-navy">{t.area}</td>
                  <td className="px-4 py-2 text-navy/80">{t.description}</td>
                  <td className="px-4 py-2 text-navy/60">{FREQUENCY_LABEL[t.frequency]}</td>
                  <td className="px-4 py-2 text-right">
                    <form action={setTaskActiveAction}>
                      <input type="hidden" name="siteId" value={site.id} />
                      <input type="hidden" name="taskId" value={t.id} />
                      <input type="hidden" name="active" value={t.active ? "false" : "true"} />
                      <button className={small}>{t.active ? "Retirar" : "Recuperar"}</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3">
          <TasksForm siteId={site.id} />
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-lg text-navy">Acceso del cliente</h2>
        <p className="mt-1 text-sm text-navy/60">
          El responsable del cliente entra con su propia cuenta y solo ve este
          centro: abre incidencias con fotos y consulta las tareas hechas y las
          horas. No ve fichajes de otros centros ni ubicaciones.
        </p>
        <ul className="mt-3 space-y-1 text-sm">
          {clients.map((c) => (
            <li key={c.id} className="text-navy">
              {c.name} <span className="text-navy/50">· {c.email} · con cuenta desde {formatMadrid(c.createdAt)}</span>
            </li>
          ))}
          {invitations.map((i) => (
            <li key={i.id} className="text-amber-700">
              {i.name ?? i.email} · {i.email} · invitación pendiente hasta {formatMadrid(i.expiresAt)}
            </li>
          ))}
        </ul>
        <div className="mt-3">
          <InviteClientForm siteId={site.id} />
        </div>
      </section>
    </main>
  );
}
