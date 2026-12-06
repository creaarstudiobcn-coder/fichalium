import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getIncidentPhoto } from "@/lib/incidencias";
import { viewerFrom } from "@/lib/sesion-centro";

/**
 * Sirve una foto de incidencia. Los route handlers NO pasan por el layout ni
 * por la barrera del CLIENT del middleware: el acceso al centro se comprueba
 * aquí (getIncidentPhoto devuelve null si la sesión no ve ese centro).
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const { id } = await params;
  const photo = await getIncidentPhoto(session.user.companyId, viewerFrom(session.user), id);
  if (!photo) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  return new NextResponse(new Uint8Array(photo.data), {
    headers: {
      "Content-Type": photo.mime,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
