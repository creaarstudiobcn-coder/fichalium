/** Elige el centro pedido en la URL si está entre los visibles; si no, el primero. */
export function pickSite<T extends { id: string; active: boolean }>(
  sites: T[],
  wanted: string | string[] | undefined,
): T | null {
  const id = Array.isArray(wanted) ? wanted[0] : wanted;
  return sites.find((s) => s.id === id) ?? sites.find((s) => s.active) ?? sites[0] ?? null;
}
