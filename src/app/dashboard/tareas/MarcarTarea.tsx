"use client";

import { useActionState } from "react";
import { completeTaskAction, type TaskState } from "./actions";

export function MarcarTarea({ taskId }: { taskId: string }) {
  const [state, action, pending] = useActionState<TaskState, FormData>(completeTaskAction, {});
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="taskId" value={taskId} />
      <button
        disabled={pending}
        className="min-w-24 rounded-lg bg-ficha px-3 py-2 text-sm font-semibold text-navy transition hover:bg-ficha/90 disabled:opacity-60"
      >
        {pending ? "…" : "Marcar"}
      </button>
      {state.error && <span className="text-xs text-red-600">{state.error}</span>}
    </form>
  );
}
