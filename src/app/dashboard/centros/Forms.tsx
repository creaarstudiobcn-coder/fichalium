"use client";

import { useActionState, useState } from "react";
import {
  addTasksAction,
  createSiteAction,
  inviteClientAction,
  updateSiteAction,
  type CentroState,
} from "./actions";

const input =
  "w-full rounded-lg border border-navy/15 bg-white px-3 py-2 text-sm text-navy outline-none focus:border-navy/40";
const label = "block text-xs font-medium uppercase tracking-wide text-navy/60";
const button =
  "rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white transition hover:bg-navy/90 disabled:opacity-60";

const DAYS = [
  ["1", "L"],
  ["2", "M"],
  ["3", "X"],
  ["4", "J"],
  ["5", "V"],
  ["6", "S"],
  ["7", "D"],
] as const;

export type SiteFormValues = {
  id: string;
  name: string;
  address: string | null;
  plannedMinutesPerDay: number;
  workdays: string;
  startsOn: string | null;
  active: boolean;
};

function Msg({ state }: { state: CentroState }) {
  if (state.error) return <p className="text-sm text-red-600">{state.error}</p>;
  if (state.ok && !state.inviteUrl) return <p className="text-sm text-ficha">Guardado.</p>;
  return null;
}

/** Alta (sin `site`) o edición de un centro. */
export function SiteForm({ site }: { site?: SiteFormValues }) {
  const [state, action, pending] = useActionState<CentroState, FormData>(
    site ? updateSiteAction : createSiteAction,
    {},
  );
  const workdays = site?.workdays ?? "12345";
  return (
    <form action={action} className="grid gap-4 rounded-xl border border-navy/10 bg-white p-5 sm:grid-cols-2">
      {site && <input type="hidden" name="siteId" value={site.id} />}
      <div className="sm:col-span-2">
        <label className={label} htmlFor="name">Nombre del centro</label>
        <input id="name" name="name" required defaultValue={site?.name} className={`${input} mt-1`} placeholder="Oficinas Ifercat — planta 6" />
      </div>
      <div className="sm:col-span-2">
        <label className={label} htmlFor="address">Dirección</label>
        <input id="address" name="address" defaultValue={site?.address ?? ""} className={`${input} mt-1`} placeholder="C/ Berlín 38-48, 08029 Barcelona" />
      </div>
      <div>
        <label className={label} htmlFor="plannedHours">Horas previstas por día</label>
        <input
          id="plannedHours"
          name="plannedHours"
          inputMode="decimal"
          defaultValue={site ? String(site.plannedMinutesPerDay / 60).replace(".", ",") : "5"}
          className={`${input} mt-1`}
        />
      </div>
      <fieldset>
        <legend className={label}>Días con servicio</legend>
        <div className="mt-2 flex gap-1">
          {DAYS.map(([code, l]) => (
            <label key={code} className="flex cursor-pointer flex-col items-center gap-1 text-xs text-navy/70">
              <input type="checkbox" name={`d${code}`} defaultChecked={workdays.includes(code)} />
              {l}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="sm:col-span-2">
        <label className={label} htmlFor="startsOn">El servicio empieza el</label>
        <input id="startsOn" name="startsOn" type="date" defaultValue={site?.startsOn ?? ""} className={`${input} mt-1`} />
        <p className="mt-1 text-xs text-navy/50">Antes de ese día no se cuentan horas ni tareas previstas. Si lo dejas vacío, se cuenta siempre.</p>
      </div>
      {site && (
        <label className="flex items-center gap-2 text-sm text-navy/80 sm:col-span-2">
          <input type="checkbox" name="active" defaultChecked={site.active} /> Centro activo
        </label>
      )}
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className={button} disabled={pending}>
          {pending ? "Guardando…" : site ? "Guardar cambios" : "Crear centro"}
        </button>
        <Msg state={state} />
      </div>
    </form>
  );
}

/** Alta de tareas: una a una o pegando varias líneas. */
export function TasksForm({ siteId }: { siteId: string }) {
  const [state, action, pending] = useActionState<CentroState, FormData>(addTasksAction, {});
  const [bulk, setBulk] = useState(false);
  return (
    <form action={action} className="grid gap-3 rounded-xl border border-navy/10 bg-white p-5">
      <input type="hidden" name="siteId" value={siteId} />
      <div className="flex gap-2 text-sm">
        <button type="button" onClick={() => setBulk(false)} className={`rounded-lg px-3 py-1 ${!bulk ? "bg-navy text-white" : "text-navy/60 hover:bg-navy/5"}`}>
          Una tarea
        </button>
        <button type="button" onClick={() => setBulk(true)} className={`rounded-lg px-3 py-1 ${bulk ? "bg-navy text-white" : "text-navy/60 hover:bg-navy/5"}`}>
          Varias a la vez
        </button>
      </div>
      {bulk ? (
        <div>
          <label className={label} htmlFor="bulk">Una por línea: Zona | Tarea | Frecuencia</label>
          <textarea
            id="bulk"
            name="bulk"
            rows={8}
            className={`${input} mt-1 font-mono text-xs`}
            placeholder={"Lavabos | Limpieza y desinfección de sanitarios | diaria\nOffice | Limpieza del interior de la nevera | semanal\nVidrios | Mamparas y cara interior de ventanas | mensual"}
          />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-[1fr_2fr_auto]">
          <input name="area" placeholder="Zona (p. ej. Lavabos)" className={input} />
          <input name="description" placeholder="Tarea" className={input} />
          <select name="frequency" className={input} defaultValue="DAILY">
            <option value="DAILY">Diaria</option>
            <option value="TWICE_WEEKLY">2 veces por semana</option>
            <option value="WEEKLY">Semanal</option>
            <option value="FORTNIGHTLY">Quincenal</option>
            <option value="MONTHLY">Mensual</option>
            <option value="QUARTERLY">Trimestral</option>
            <option value="BIANNUAL">Semestral</option>
            <option value="ANNUAL">Anual</option>
          </select>
        </div>
      )}
      <div className="flex items-center gap-3">
        <button className={button} disabled={pending}>{pending ? "Añadiendo…" : "Añadir"}</button>
        <Msg state={state} />
      </div>
    </form>
  );
}

/** Invitar al responsable del cliente: genera el enlace para enviárselo. */
export function InviteClientForm({ siteId }: { siteId: string }) {
  const [state, action, pending] = useActionState<CentroState, FormData>(inviteClientAction, {});
  const [copied, setCopied] = useState(false);
  return (
    <form action={action} className="grid gap-3 rounded-xl border border-navy/10 bg-white p-5 sm:grid-cols-[1fr_1fr_auto]">
      <input type="hidden" name="siteId" value={siteId} />
      <input name="name" placeholder="Nombre del responsable" required className={input} />
      <input name="email" type="email" placeholder="Email" required className={input} />
      <button className={button} disabled={pending}>{pending ? "Generando…" : "Invitar"}</button>
      {state.inviteUrl && (
        <div className="flex items-center gap-2 sm:col-span-3">
          <input readOnly value={state.inviteUrl} onFocus={(e) => e.currentTarget.select()} className={`${input} font-mono text-xs`} />
          <button
            type="button"
            className="rounded-lg bg-ficha px-3 py-2 text-xs font-semibold text-navy"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(state.inviteUrl!);
                setCopied(true);
              } catch {
                /* queda visible para copiar a mano */
              }
            }}
          >
            {copied ? "Copiado" : "Copiar"}
          </button>
        </div>
      )}
      {state.error && <p className="text-sm text-red-600 sm:col-span-3">{state.error}</p>}
    </form>
  );
}
