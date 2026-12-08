import type { NextRequest } from "next/server";
import { getTasksPeriodo } from "@/lib/centros";
import { pdfDeCentro } from "@/lib/pdf/respuesta";
import { buildTareasPdf } from "@/lib/pdf/tareas-pdf";

export const runtime = "nodejs";

/** Registro de tareas en PDF: quien ve la página (el centro lo acota canAccessSite). */
export function GET(req: NextRequest) {
  return pdfDeCentro(req, "registre-tasques", () => true, async (c) =>
    buildTareasPdf({
      companyName: c.companyName,
      periodo: c.periodo,
      generatedAt: c.now,
      data: await getTasksPeriodo(c.companyId, c.siteId, c.periodo, c.now),
    }),
  );
}
