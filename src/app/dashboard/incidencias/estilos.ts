import type { IncidentStatus } from "@prisma/client";

export const STATUS_STYLE: Record<IncidentStatus, string> = {
  OPEN: "bg-red-50 text-red-700",
  IN_PROGRESS: "bg-amber-50 text-amber-700",
  RESOLVED: "bg-ficha/15 text-ficha",
};
