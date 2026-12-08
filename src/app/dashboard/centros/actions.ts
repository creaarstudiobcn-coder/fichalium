"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Session } from "next-auth";
import { auth } from "@/auth";
import { getCompanyStatus, canManage, blockedMessage } from "@/lib/access";
import { esFecha, isManager } from "@/lib/centros-politica";
import {
  CentroError,
  assignEmployeeToSite,
  createSite,
  createTasks,
  parseFrequency,
  setTaskActive,
  updateSite,
  type SiteInput,
  type TaskInput,
} from "@/lib/centros";
import { createClientInvitation, InvitationError } from "@/lib/invitations";

export type CentroState = { error?: string; ok?: boolean; inviteUrl?: string };

type Gate = { ok: true; user: Session["user"] } | { ok: false; error: string };

/**
 * Gestión de centros: OWNER/ADMIN con la empresa ACTIVE. Se comprueba en cada
 * acción (las server actions no pasan por el layout).
 */
async function managerGate(): Promise<Gate> {
  const session = await auth();
  if (!session?.user) return { ok: false, error: "Sesión no válida." };
  if (!isManager(session.user.role)) {
    return { ok: false, error: "Solo la empresa gestiona los centros." };
  }
  const status = await getCompanyStatus(session.user.companyId);
  if (!canManage(status)) return { ok: false, error: blockedMessage(status) };
  return { ok: true, user: session.user };
}

const DAY_CODES = ["1", "2", "3", "4", "5", "6", "7"];

function parseSiteForm(formData: FormData): SiteInput | string {
  const name = String(formData.get("name") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim() || null;
  const hours = Number(String(formData.get("plannedHours") ?? "0").replace(",", "."));
  const workdays = DAY_CODES.filter((d) => formData.get(`d${d}`) === "on").join("");
  const startsOn = String(formData.get("startsOn") ?? "").trim() || null;
  if (startsOn && !esFecha(startsOn)) return "La fecha de inicio del servicio no es válida.";
  if (name.length < 2 || name.length > 120) return "Pon un nombre de centro.";
  if (!Number.isFinite(hours) || hours < 0 || hours > 24) {
    return "Las horas previstas por día deben estar entre 0 y 24.";
  }
  return {
    name,
    address,
    plannedMinutesPerDay: Math.round(hours * 60),
    workdays: workdays || "12345",
    startsOn,
  };
}

export async function createSiteAction(
  _prev: CentroState,
  formData: FormData,
): Promise<CentroState> {
  const gate = await managerGate();
  if (!gate.ok) return { error: gate.error };
  const input = parseSiteForm(formData);
  if (typeof input === "string") return { error: input };
  const site = await createSite(gate.user.companyId, input);
  redirect(`/dashboard/centros/${site.id}`);
}

export async function updateSiteAction(
  _prev: CentroState,
  formData: FormData,
): Promise<CentroState> {
  const gate = await managerGate();
  if (!gate.ok) return { error: gate.error };
  const siteId = String(formData.get("siteId") ?? "");
  const input = parseSiteForm(formData);
  if (typeof input === "string") return { error: input };
  try {
    await updateSite(gate.user.companyId, siteId, {
      ...input,
      active: formData.get("active") === "on",
    });
  } catch (err) {
    if (err instanceof CentroError) return { error: err.message };
    throw err;
  }
  revalidatePath(`/dashboard/centros/${siteId}`);
  return { ok: true };
}

/** Asignar o quitar el centro de un empleado (form simple). */
export async function assignEmployeeAction(formData: FormData) {
  const gate = await managerGate();
  if (!gate.ok) return;
  const siteId = String(formData.get("siteId") ?? "");
  const employeeId = String(formData.get("employeeId") ?? "");
  const assign = formData.get("assign") === "true";
  try {
    await assignEmployeeToSite(gate.user.companyId, employeeId, assign ? siteId : null);
  } catch (err) {
    if (!(err instanceof CentroError)) throw err;
  }
  revalidatePath(`/dashboard/centros/${siteId}`);
}

const FREQ_WORDS: Record<string, TaskInput["frequency"]> = {
  diaria: "DAILY",
  "2 por semana": "TWICE_WEEKLY",
  "2 veces por semana": "TWICE_WEEKLY",
  semanal: "WEEKLY",
  quincenal: "FORTNIGHTLY",
  mensual: "MONTHLY",
  trimestral: "QUARTERLY",
  semestral: "BIANNUAL",
  anual: "ANNUAL",
};

/**
 * Alta de tareas: una por línea, «Zona | Tarea | Frecuencia», o una sola tarea
 * con los campos del formulario.
 */
export async function addTasksAction(
  _prev: CentroState,
  formData: FormData,
): Promise<CentroState> {
  const gate = await managerGate();
  if (!gate.ok) return { error: gate.error };
  const siteId = String(formData.get("siteId") ?? "");
  const bulk = String(formData.get("bulk") ?? "").trim();
  const tasks: TaskInput[] = [];

  if (bulk) {
    const lines = bulk.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (const [i, line] of lines.entries()) {
      const [area, description, freq] = line.split("|").map((p) => p.trim());
      const frequency = FREQ_WORDS[(freq ?? "").toLowerCase()];
      if (!area || !description || !frequency) {
        return {
          error: `Línea ${i + 1}: usa «Zona | Tarea | Frecuencia» (diaria, 2 por semana, semanal, quincenal, mensual, trimestral, semestral o anual).`,
        };
      }
      tasks.push({ area, description, frequency });
    }
  } else {
    const area = String(formData.get("area") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();
    const frequency = parseFrequency(formData.get("frequency"));
    if (!area || !description || !frequency) return { error: "Rellena zona, tarea y frecuencia." };
    tasks.push({ area, description, frequency });
  }
  if (tasks.some((t) => t.area.length > 80 || t.description.length > 300)) {
    return { error: "Zona (80) o tarea (300 caracteres) demasiado largas." };
  }

  try {
    await createTasks(gate.user.companyId, siteId, tasks);
  } catch (err) {
    if (err instanceof CentroError) return { error: err.message };
    throw err;
  }
  revalidatePath(`/dashboard/centros/${siteId}`);
  return { ok: true };
}

export async function setTaskActiveAction(formData: FormData) {
  const gate = await managerGate();
  if (!gate.ok) return;
  const siteId = String(formData.get("siteId") ?? "");
  try {
    await setTaskActive(
      gate.user.companyId,
      String(formData.get("taskId") ?? ""),
      formData.get("active") === "true",
    );
  } catch (err) {
    if (!(err instanceof CentroError)) throw err;
  }
  revalidatePath(`/dashboard/centros/${siteId}`);
}

/** Invita al responsable del cliente y devuelve el enlace para enviárselo. */
export async function inviteClientAction(
  _prev: CentroState,
  formData: FormData,
): Promise<CentroState> {
  const gate = await managerGate();
  if (!gate.ok) return { error: gate.error };
  const siteId = String(formData.get("siteId") ?? "");
  let token: string;
  try {
    ({ token } = await createClientInvitation(gate.user.companyId, gate.user.id, {
      siteId,
      name: String(formData.get("name") ?? ""),
      email: String(formData.get("email") ?? ""),
    }));
  } catch (err) {
    if (err instanceof InvitationError) return { error: err.message };
    throw err;
  }
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? "http";
  revalidatePath(`/dashboard/centros/${siteId}`);
  return { ok: true, inviteUrl: `${proto}://${host}/invitacion/${token}` };
}
