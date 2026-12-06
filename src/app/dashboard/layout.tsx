import Link from "next/link";
import { redirect } from "next/navigation";
import { auth, signOut } from "@/auth";
import { getCompanyStatus, canManage, blockedMessage } from "@/lib/access";
import { Brand } from "@/components/Brand";
import { esAppMovil } from "@/lib/app-movil";

async function SignOutButton({ label }: { label: string }) {
  return (
    <form
      action={async () => {
        "use server";
        await signOut({ redirectTo: "/login" });
      }}
    >
      <button className="rounded-lg border border-navy/15 px-3 py-1.5 text-sm font-medium text-navy/80 transition hover:bg-navy/5">
        {label}
      </button>
    </form>
  );
}

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const isOwner = session.user.role === "OWNER";
  const isClient = session.user.role === "CLIENT";
  const isManagerRole = isOwner || session.user.role === "ADMIN";

  // Estado de plataforma, en vivo cada request. Este layout AVISA y esconde lo
  // que no se puede usar, pero NO es el control de acceso: los layouts no se
  // ejecutan para route handlers ni server actions, así que cada página, acción
  // y handler re-verifica por su cuenta (ver src/lib/access.ts).
  const status = await getCompanyStatus(session.user.companyId);
  const manage = canManage(status);
  // En la app de Android no se enseña la suscripción (normas de pago de Google Play).
  const app = await esAppMovil();

  return (
    <div className="min-h-screen">
      <nav className="border-b border-navy/10 bg-white">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:flex-nowrap sm:px-6">
          <Brand
            size={28}
            textClassName="text-lg text-navy sm:hidden md:inline"
            className="shrink-0"
          />
          <span className="hidden h-5 w-px shrink-0 bg-navy/10 md:inline-block" />
          {/* Móvil: los enlaces bajan a su propia fila y se reparten en varias
              líneas (antes una tira con scroll oculto cortaba «Informes» y
              escondía «Empleados»). Desde sm: una sola fila como siempre. */}
          <div className="no-scrollbar order-last -mx-1 flex w-full flex-wrap items-center gap-1 sm:order-none sm:mx-0 sm:w-auto sm:flex-1 sm:flex-nowrap sm:overflow-x-auto sm:whitespace-nowrap">
            {/* Sin gestión solo quedan los informes: el registro horario es una
                obligación legal del cliente y nunca se le retira. */}
            {isClient ? (
              <>
                <NavLink href="/dashboard/incidencias">Incidencias</NavLink>
                <NavLink href="/dashboard/tareas">Tareas</NavLink>
                <NavLink href="/dashboard/horas-centro">Horas</NavLink>
              </>
            ) : (
              <>
                {manage && <NavLink href="/dashboard">Panel</NavLink>}
                {manage && <NavLink href="/dashboard/fichar">Fichar</NavLink>}
                <NavLink href="/dashboard/informes">Informes</NavLink>
                {manage && <NavLink href="/dashboard/tareas">Tareas</NavLink>}
                {manage && <NavLink href="/dashboard/incidencias">Incidencias</NavLink>}
                {manage && isManagerRole && <NavLink href="/dashboard/centros">Centros</NavLink>}
              </>
            )}
            {manage && isOwner && (
              <NavLink href="/dashboard/empleados">Empleados</NavLink>
            )}
            {manage && isOwner && !app && (
              <NavLink href="/dashboard/suscripcion">Suscripción</NavLink>
            )}
            {isOwner && (
              <NavLink href="/dashboard/proteccion-datos">
                Protección de datos
              </NavLink>
            )}
          </div>
          <div className="ml-auto shrink-0 sm:ml-0">
            <SignOutButton label="Cerrar sesión" />
          </div>
        </div>
      </nav>

      {!manage && (
        <div className="border-b border-amber-200 bg-amber-50">
          <p className="mx-auto max-w-4xl px-4 py-3 text-sm text-amber-900 sm:px-6">
            <strong>
              {status === "CLOSED" ? "Cuenta dada de baja." : "Cuenta suspendida."}
            </strong>{" "}
            {blockedMessage(status)}
          </p>
        </div>
      )}

      {children}
    </div>
  );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-navy/60 transition hover:bg-navy/5 hover:text-navy"
    >
      {children}
    </Link>
  );
}
