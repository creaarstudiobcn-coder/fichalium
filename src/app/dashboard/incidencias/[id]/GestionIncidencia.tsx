"use client";

import { useActionState } from "react";
import type { IncidentStatus } from "@prisma/client";
import { updateIncidentAction, type IncidenciaState } from "../actions";

const NEXT: Record<IncidentStatus, { to: IncidentStatus; label: string }[]> = {
  OPEN: [
    { to: "IN_PROGRESS", label: "Pasar a «En curso»" },
    { to: "RESOLVED", label: "Marcar resuelta" },
  ],
  IN_PROGRESS: [{ to: "RESOLVED", label: "Marcar resuelta" }],
  RESOLVED: [{ to: "OPEN", label: "Reabrir" }],
};

export function GestionIncidencia({
  incidentId,
  status,
  canChange,
}: {
  incidentId: string;
  status: IncidentStatus;
  canChange: boolean;
}) {
  const [state, action, pending] = useActionState<IncidenciaState, FormData>(updateIncidentAction, {});
  return (
    <form action={action} className="grid gap-3 rounded-xl border border-navy/10 bg-white p-5">
      <input type="hidden" name="incidentId" value={incidentId} />
      <textarea
        name="note"
        rows={2}
        maxLength={2000}
        placeholder={canChange ? "Comentario (qué se ha hecho, cuándo se pasa…)" : "Añade un comentario"}
        className="w-full rounded-lg border border-navy/15 px-3 py-2 text-sm text-navy outline-none focus:border-navy/40"
      />
      <div className="flex flex-wrap items-center gap-2">
        {canChange &&
          NEXT[status].map((n) => (
            <button
              key={n.to}
              name="toStatus"
              value={n.to}
              disabled={pending}
              className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white transition hover:bg-navy/90 disabled:opacity-60"
            >
              {n.label}
            </button>
          ))}
        <button
          name="toStatus"
          value=""
          disabled={pending}
          className="rounded-lg border border-navy/15 px-4 py-2 text-sm font-medium text-navy/80 hover:bg-navy/5 disabled:opacity-60"
        >
          {canChange ? "Solo comentar" : "Comentar"}
        </button>
        {state.error && <p className="text-sm text-red-600">{state.error}</p>}
      </div>
    </form>
  );
}
