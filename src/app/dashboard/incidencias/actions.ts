"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { IncidentStatus } from "@prisma/client";
import { auth } from "@/auth";
import { getCompanyStatus, canManage, blockedMessage } from "@/lib/access";
import {
  IncidenciaError,
  createIncident,
  managerEmails,
  updateIncident,
} from "@/lib/incidencias";
import { viewerFrom } from "@/lib/sesion-centro";
import { sendEmail } from "@/lib/email";

export type IncidenciaState = { error?: string; ok?: boolean };

const STATUSES: IncidentStatus[] = ["OPEN", "IN_PROGRESS", "RESOLVED"];

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

export async function createIncidentAction(
  _prev: IncidenciaState,
  formData: FormData,
): Promise<IncidenciaState> {
  const session = await auth();
  if (!session?.user) return { error: "Sesión no válida." };
  const { companyId } = session.user;
  const status = await getCompanyStatus(companyId);
  if (!canManage(status)) return { error: blockedMessage(status) };

  const files = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  let incidentId: string;
  try {
    const photos = await Promise.all(
      files.map(async (f) => ({ bytes: new Uint8Array(await f.arrayBuffer()) })),
    );
    const incident = await createIncident(companyId, viewerFrom(session.user), {
      siteId: String(formData.get("siteId") ?? ""),
      title: String(formData.get("title") ?? ""),
      description: String(formData.get("description") ?? ""),
      photos,
    });
    incidentId = incident.id;
  } catch (err) {
    if (err instanceof IncidenciaError) return { error: err.message };
    throw err;
  }

  // Aviso a quien gestiona la empresa. Best-effort: si el correo falla, la
  // incidencia ya está guardada y se ve en el panel.
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
    const proto = h.get("x-forwarded-proto") ?? "http";
    const link = `${proto}://${host}/dashboard/incidencias/${incidentId}`;
    const title = String(formData.get("title") ?? "").trim();
    for (const to of await managerEmails(companyId)) {
      await sendEmail({
        to,
        subject: `Nueva incidencia: ${title}`,
        text: `${session.user.name ?? "Alguien"} ha abierto una incidencia: ${title}\n\n${link}`,
        html: `<p>${esc(session.user.name ?? "Alguien")} ha abierto una incidencia: <strong>${esc(title)}</strong></p><p><a href="${link}">Ver la incidencia</a></p>`,
      });
    }
  } catch (err) {
    console.error("[incidencias] aviso por email fallido:", err);
  }

  revalidatePath("/dashboard/incidencias");
  redirect(`/dashboard/incidencias/${incidentId}`);
}

export async function updateIncidentAction(
  _prev: IncidenciaState,
  formData: FormData,
): Promise<IncidenciaState> {
  const session = await auth();
  if (!session?.user) return { error: "Sesión no válida." };
  const { companyId } = session.user;
  const status = await getCompanyStatus(companyId);
  if (!canManage(status)) return { error: blockedMessage(status) };

  const id = String(formData.get("incidentId") ?? "");
  const to = String(formData.get("toStatus") ?? "");
  try {
    await updateIncident(companyId, viewerFrom(session.user), id, {
      toStatus: STATUSES.includes(to as IncidentStatus) ? (to as IncidentStatus) : undefined,
      note: String(formData.get("note") ?? ""),
    });
  } catch (err) {
    if (err instanceof IncidenciaError) return { error: err.message };
    throw err;
  }
  revalidatePath(`/dashboard/incidencias/${id}`);
  revalidatePath("/dashboard/incidencias");
  return { ok: true };
}
