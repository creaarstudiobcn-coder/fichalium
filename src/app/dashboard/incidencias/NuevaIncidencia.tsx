"use client";

import { useActionState, useRef, useState, startTransition } from "react";
import { createIncidentAction, type IncidenciaState } from "./actions";

const MAX = 3;

/**
 * Reduce la foto en el navegador (lado mayor 1600 px, JPEG) antes de subirla:
 * las fotos del móvil pesan varios MB y el servidor admite 1,5 MB por foto.
 */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const q of [0.8, 0.65, 0.5]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", q));
    if (blob && blob.size <= 1_400_000) return blob;
  }
  throw new Error("La foto es demasiado grande.");
}

const input =
  "w-full rounded-lg border border-navy/15 bg-white px-3 py-2 text-sm text-navy outline-none focus:border-navy/40";

export function NuevaIncidencia({ sites }: { sites: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<IncidenciaState, FormData>(createIncidentAction, {});
  const [previews, setPreviews] = useState<{ url: string; blob: Blob }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function onFiles(list: FileList | null) {
    if (!list) return;
    setError(null);
    setBusy(true);
    try {
      const room = MAX - previews.length;
      const picked = Array.from(list).slice(0, room);
      const out: { url: string; blob: Blob }[] = [];
      for (const f of picked) {
        const blob = await shrink(f);
        out.push({ url: URL.createObjectURL(blob), blob });
      }
      setPreviews((p) => [...p, ...out]);
      if (list.length > room) setError(`Como máximo ${MAX} fotos.`);
    } catch {
      setError("No se ha podido leer una de las fotos.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.delete("picker");
    previews.forEach((p, i) => fd.append("photos", p.blob, `foto-${i + 1}.jpg`));
    startTransition(() => action(fd));
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3 rounded-xl border border-navy/10 bg-white p-5">
      {sites.length > 1 ? (
        <select name="siteId" className={input} required>
          {sites.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
      ) : (
        <input type="hidden" name="siteId" value={sites[0]?.id ?? ""} />
      )}
      <input name="title" required minLength={3} maxLength={120} placeholder="Qué pasa (p. ej. «Falta papel en el lavabo de mujeres»)" className={input} />
      <textarea name="description" rows={3} maxLength={4000} placeholder="Detalles: dónde, desde cuándo…" className={input} />
      <div>
        <div className="flex flex-wrap gap-2">
          {previews.map((p, i) => (
            <div key={p.url} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`Foto ${i + 1}`} className="h-20 w-20 rounded-lg object-cover" />
              <button
                type="button"
                onClick={() => setPreviews((ps) => ps.filter((_, j) => j !== i))}
                className="absolute -right-2 -top-2 h-6 w-6 rounded-full bg-navy text-xs text-white"
                aria-label="Quitar foto"
              >
                ×
              </button>
            </div>
          ))}
          {previews.length < MAX && (
            <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-navy/25 text-xs text-navy/60 hover:bg-offwhite">
              {busy ? "…" : "+ Foto"}
              <input
                ref={fileRef}
                name="picker"
                type="file"
                accept="image/*"
                capture="environment"
                multiple
                className="hidden"
                onChange={(e) => onFiles(e.target.files)}
              />
            </label>
          )}
        </div>
        <p className="mt-1 text-xs text-navy/50">Hasta {MAX} fotos.</p>
      </div>
      <div className="flex items-center gap-3">
        <button
          disabled={pending || busy}
          className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white transition hover:bg-navy/90 disabled:opacity-60"
        >
          {pending ? "Enviando…" : "Abrir incidencia"}
        </button>
        {(error || state.error) && <p className="text-sm text-red-600">{error ?? state.error}</p>}
      </div>
    </form>
  );
}
