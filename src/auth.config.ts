import type { NextAuthConfig } from "next-auth";

/**
 * Config "edge-safe": NO importa Prisma ni bcrypt, así que puede ejecutarse
 * en el middleware (runtime edge). La lógica que toca la BD vive en auth.ts.
 */
export const authConfig = {
  pages: {
    signIn: "/login",
  },
  session: { strategy: "jwt" },
  callbacks: {
    // Protege /dashboard: si no hay sesión, redirige al login.
    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user;
      const isOnDashboard = nextUrl.pathname.startsWith("/dashboard");

      // Cuenta de CLIENTE (responsable del cliente de un centro): solo tareas,
      // incidencias y horas de SU centro. Primera barrera; cada página, acción
      // y handler lo vuelve a comprobar (los layouts no protegen lo de abajo).
      if (isOnDashboard && isLoggedIn && auth?.user?.role === "CLIENT") {
        const p = nextUrl.pathname;
        const allowed = ["/dashboard/tareas", "/dashboard/incidencias", "/dashboard/horas-centro"]
          .some((base) => p === base || p.startsWith(`${base}/`));
        if (!allowed) return Response.redirect(new URL("/dashboard/incidencias", nextUrl));
      }

      if (isOnDashboard) return isLoggedIn;

      // Si ya está logueado y va a /login o /register, lo mandamos al dashboard.
      if (
        isLoggedIn &&
        (nextUrl.pathname === "/login" || nextUrl.pathname === "/register")
      ) {
        return Response.redirect(new URL("/dashboard", nextUrl));
      }

      return true;
    },
    // Copia el rol y el centro del token a la sesión también en el middleware
    // (edge), para la barrera de arriba. auth.ts lo amplía con el resto.
    session({ session, token }) {
      if (session.user) {
        session.user.role = (token.role as string) ?? "";
        session.user.siteId = (token.siteId as string | null) ?? null;
      }
      return session;
    },
  },
  providers: [], // Los providers reales se añaden en auth.ts (necesitan Node).
} satisfies NextAuthConfig;
