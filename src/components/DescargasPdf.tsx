import { madridDayKey } from "@/lib/datetime";
import { antesDelInicio, periodoMes, periodoSemana, semanasDelMes } from "@/lib/centros-politica";
import { fechaCa, rangoCorto } from "@/lib/centros-pdf-textos";

/**
 * Descarga del informe del centro en PDF, en catalán: el mes que se está viendo
 * o una de sus semanas ya empezadas. El permiso lo comprueba el handler.
 */
export function DescargasPdf({ base, siteId, month, startsOn }: {
  base: string;
  siteId: string;
  month: string;
  startsOn: string | null;
}) {
  const today = madridDayKey(new Date());
  if (month > today.slice(0, 7)) return null;
  if (startsOn && antesDelInicio(periodoMes(month), startsOn)) {
    return <p lang="ca" className="mt-4 text-sm text-navy/60">El servei comença el {fechaCa(startsOn)}. Abans no hi ha informes.</p>;
  }
  const semanas = semanasDelMes(month, today).filter((l) => !antesDelInicio(periodoSemana(l), startsOn));
  const href = (q: string) => `${base}?centro=${encodeURIComponent(siteId)}&${q}`;
  return (
    <div lang="ca" className="mt-4 flex flex-wrap items-center gap-2 text-sm">
      <a href={href(`mes=${month}`)} download className="rounded-lg bg-navy px-4 py-2 font-medium text-white hover:bg-navy/90">
        Descarregar PDF del mes
      </a>
      {semanas.length > 0 && <span className="ml-1 text-navy/60">o per setmana:</span>}
      {semanas.map((lunes) => (
        <a key={lunes} href={href(`semana=${lunes}`)} download className="rounded-lg border border-navy/15 px-3 py-2 text-navy hover:bg-navy/5">
          {rangoCorto(periodoSemana(lunes).days)}
        </a>
      ))}
    </div>
  );
}
