import { NextResponse, type NextRequest } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";
import { auth } from "@/auth";
import { canAccessSite } from "@/lib/centros";
import { parsePeriodo, type Periodo } from "@/lib/centros-politica";
import { viewerFrom } from "@/lib/sesion-centro";
import { withTenant } from "@/lib/tenant";

type Contexto = { companyId: string; companyName: string; siteId: string; periodo: Periodo; now: Date };

/**
 * Lo común de los PDF de centro. Los route handlers NO pasan por el layout ni
 * por sus redirecciones: aquí se comprueban sesión, rol y acceso a ESE centro.
 * Como en informes/export, una empresa suspendida conserva sus descargas.
 */
export async function pdfDeCentro(
  req: NextRequest,
  nombre: string,
  puedeVer: (role: string) => boolean,
  construir: (c: Contexto) => Promise<Parameters<typeof renderToBuffer>[0]>,
) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { companyId, role } = session.user;
  const q = req.nextUrl.searchParams;
  const siteId = q.get("centro") ?? "";
  if (!puedeVer(role) || !siteId || !(await canAccessSite(companyId, viewerFrom(session.user), siteId))) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  const now = new Date();
  const periodo = parsePeriodo({ semana: q.get("semana"), mes: q.get("mes") }, now);
  const company = await withTenant(companyId, (tx) =>
    tx.company.findUnique({ where: { id: companyId }, select: { name: true } }),
  );
  const buffer = await renderToBuffer(
    await construir({ companyId, companyName: company?.name ?? "", siteId, periodo, now }),
  );
  const tramo = periodo.tipo === "mes" ? periodo.mes : `setmana_${periodo.lunes}`;
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${nombre}_${tramo}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
