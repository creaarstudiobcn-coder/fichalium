import type { NextRequest } from "next/server";
import { getSiteHoursPeriodo } from "@/lib/centros";
import { isClient, isManager } from "@/lib/centros-politica";
import { pdfDeCentro } from "@/lib/pdf/respuesta";
import { buildHorasPdf } from "@/lib/pdf/horas-pdf";

export const runtime = "nodejs";

/** Horas del centro en PDF: la empresa y el responsable de ese centro, no el personal. */
export function GET(req: NextRequest) {
  return pdfDeCentro(req, "informe-hores", (role) => isManager(role) || isClient(role), async (c) =>
    buildHorasPdf({
      companyName: c.companyName,
      periodo: c.periodo,
      generatedAt: c.now,
      data: await getSiteHoursPeriodo(c.companyId, c.siteId, c.periodo, c.now),
    }),
  );
}
