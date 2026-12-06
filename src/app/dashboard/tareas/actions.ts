"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { getCompanyStatus, canManage, blockedMessage } from "@/lib/access";
import { CentroError, completeTask } from "@/lib/centros";
import { viewerFrom } from "@/lib/sesion-centro";

export type TaskState = { error?: string; ok?: boolean };

/** Marca una tarea como hecha ahora. El acceso al centro lo comprueba completeTask. */
export async function completeTaskAction(
  _prev: TaskState,
  formData: FormData,
): Promise<TaskState> {
  const session = await auth();
  if (!session?.user) return { error: "Sesión no válida." };
  const status = await getCompanyStatus(session.user.companyId);
  if (!canManage(status)) return { error: blockedMessage(status) };
  try {
    await completeTask(
      session.user.companyId,
      viewerFrom(session.user),
      String(formData.get("taskId") ?? ""),
      String(formData.get("note") ?? "") || null,
    );
  } catch (err) {
    if (err instanceof CentroError) return { error: err.message };
    throw err;
  }
  revalidatePath("/dashboard/tareas");
  return { ok: true };
}
