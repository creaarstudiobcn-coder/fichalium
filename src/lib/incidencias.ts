// Incidencias de un centro: las abre el cliente (o el personal), con fotos; la
// empresa de servicios las pasa a EN CURSO y a RESUELTA. Se guardan los tiempos
// de respuesta y de resolución, y un historial append-only de cada cambio.

import type { IncidentStatus } from "@prisma/client";
import { withTenant } from "@/lib/tenant";
import {
  type CentroViewer,
  MAX_PHOTO_BYTES,
  MAX_PHOTOS,
  applyStatusChange,
  canChangeIncidentStatus,
  canCreateIncident,
  sniffImage,
} from "@/lib/centros-politica";
import { CentroError, assertSiteAccess, siteIdsFor } from "@/lib/centros";

export class IncidenciaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IncidenciaError";
  }
}

export type PhotoInput = { bytes: Uint8Array };

export async function createIncident(
  companyId: string,
  viewer: CentroViewer,
  input: { siteId: string; title: string; description: string; photos: PhotoInput[] },
  now: Date = new Date(),
) {
  if (!canCreateIncident(viewer.role)) {
    throw new IncidenciaError("Tu cuenta no puede abrir incidencias.");
  }
  const title = input.title.trim();
  const description = input.description.trim();
  if (title.length < 3 || title.length > 120) {
    throw new IncidenciaError("El título debe tener entre 3 y 120 caracteres.");
  }
  if (description.length > 4000) {
    throw new IncidenciaError("La descripción es demasiado larga.");
  }
  if (input.photos.length > MAX_PHOTOS) {
    throw new IncidenciaError(`Como máximo ${MAX_PHOTOS} fotos.`);
  }
  const photos = input.photos.map((p) => {
    if (p.bytes.length > MAX_PHOTO_BYTES) {
      throw new IncidenciaError("Una de las fotos es demasiado grande.");
    }
    const mime = sniffImage(p.bytes);
    if (!mime) throw new IncidenciaError("Solo se admiten fotos JPG, PNG o WEBP.");
    return { mime, data: Buffer.from(p.bytes) };
  });

  try {
    await assertSiteAccess(companyId, viewer, input.siteId);
  } catch (err) {
    if (err instanceof CentroError) throw new IncidenciaError(err.message);
    throw err;
  }

  return withTenant(companyId, async (tx) => {
    const incident = await tx.incident.create({
      data: {
        companyId,
        siteId: input.siteId,
        title,
        description,
        createdById: viewer.id,
        createdAt: now,
      },
    });
    if (photos.length) {
      await tx.incidentPhoto.createMany({
        data: photos.map((p) => ({ companyId, incidentId: incident.id, ...p })),
      });
    }
    await tx.incidentUpdate.create({
      data: {
        companyId,
        incidentId: incident.id,
        authorId: viewer.id,
        toStatus: "OPEN",
        note: "Incidencia abierta",
        createdAt: now,
      },
    });
    return incident;
  });
}

/** Lista de incidencias visibles para la sesión (más recientes primero). */
export async function listIncidents(
  companyId: string,
  viewer: CentroViewer,
  filters: { siteId?: string; status?: IncidentStatus } = {},
) {
  const ids = await siteIdsFor(companyId, viewer);
  if (ids !== "ALL" && ids.length === 0) return [];
  const siteFilter =
    ids === "ALL"
      ? filters.siteId
        ? { siteId: filters.siteId }
        : {}
      : { siteId: { in: filters.siteId && ids.includes(filters.siteId) ? [filters.siteId] : ids } };
  return withTenant(companyId, (tx) =>
    tx.incident.findMany({
      where: { ...siteFilter, ...(filters.status ? { status: filters.status } : {}) },
      orderBy: { createdAt: "desc" },
      take: 200,
      include: {
        site: { select: { name: true } },
        createdBy: { select: { name: true } },
        _count: { select: { photos: true } },
      },
    }),
  );
}

/** Detalle con historial e ids de fotos; null si no existe o no hay acceso. */
export async function getIncident(companyId: string, viewer: CentroViewer, id: string) {
  const incident = await withTenant(companyId, (tx) =>
    tx.incident.findUnique({
      where: { id },
      include: {
        site: { select: { id: true, name: true } },
        createdBy: { select: { name: true } },
        photos: { select: { id: true }, orderBy: { createdAt: "asc" } },
        updates: {
          orderBy: { createdAt: "asc" },
          include: { author: { select: { name: true } } },
        },
      },
    }),
  );
  if (!incident) return null;
  const ids = await siteIdsFor(companyId, viewer);
  if (ids !== "ALL" && !ids.includes(incident.siteId)) return null;
  return incident;
}

/**
 * Cambia el estado (solo la empresa de servicios) y/o añade un comentario
 * (cualquiera con acceso al centro). Todo queda en el historial.
 */
export async function updateIncident(
  companyId: string,
  viewer: CentroViewer,
  id: string,
  input: { toStatus?: IncidentStatus; note?: string },
  now: Date = new Date(),
) {
  const note = input.note?.trim() || null;
  if (note && note.length > 2000) throw new IncidenciaError("El comentario es demasiado largo.");
  const incident = await getIncident(companyId, viewer, id);
  if (!incident) throw new IncidenciaError("Incidencia no encontrada.");

  let change: ReturnType<typeof applyStatusChange> = null;
  if (input.toStatus) {
    if (!canChangeIncidentStatus(viewer.role)) {
      throw new IncidenciaError("Tu cuenta no puede cambiar el estado.");
    }
    change = applyStatusChange(incident, input.toStatus, now);
  }
  if (!change && !note) throw new IncidenciaError("No hay nada que guardar.");

  await withTenant(companyId, async (tx) => {
    if (change) {
      await tx.incident.update({
        where: { id },
        data: {
          status: change.status,
          firstResponseAt: change.firstResponseAt,
          resolvedAt: change.resolvedAt,
        },
      });
    }
    await tx.incidentUpdate.create({
      data: {
        companyId,
        incidentId: id,
        authorId: viewer.id,
        fromStatus: change ? incident.status : null,
        toStatus: change ? change.status : null,
        note,
        createdAt: now,
      },
    });
  });
}

/** Bytes de una foto, solo si la sesión ve el centro de su incidencia. */
export async function getIncidentPhoto(companyId: string, viewer: CentroViewer, photoId: string) {
  const photo = await withTenant(companyId, (tx) =>
    tx.incidentPhoto.findUnique({
      where: { id: photoId },
      select: { mime: true, data: true, incident: { select: { siteId: true } } },
    }),
  );
  if (!photo) return null;
  const ids = await siteIdsFor(companyId, viewer);
  if (ids !== "ALL" && !ids.includes(photo.incident.siteId)) return null;
  return { mime: photo.mime, data: photo.data };
}

/** Emails de quien gestiona la empresa (OWNER/ADMIN), para avisar de una incidencia. */
export async function managerEmails(companyId: string): Promise<string[]> {
  const users = await withTenant(companyId, (tx) =>
    tx.user.findMany({
      where: { role: { in: ["OWNER", "ADMIN"] } },
      select: { email: true },
    }),
  );
  return users.map((u) => u.email);
}
