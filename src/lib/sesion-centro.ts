import type { Session } from "next-auth";
import type { CentroViewer } from "@/lib/centros-politica";

/** De la sesión a lo mínimo que usan las reglas de centros. */
export function viewerFrom(user: Session["user"]): CentroViewer {
  return {
    id: user.id,
    role: user.role,
    employeeId: user.employeeId ?? null,
    siteId: user.siteId ?? null,
  };
}
