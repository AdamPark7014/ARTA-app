import type { PrismaService } from '../common/prisma/prisma.service';

/**
 * Arte del evento para la cartelera (minuta del 09-12-2026: «Eventos actuales se ve como boletera,
 * con el arte de cada evento; si aún no hay arte, basta el nombre con un signo de interrogación.
 * Cuando se sube el arte en el checklist, debe aparecer automáticamente en el ícono»).
 *
 * No hay columna nueva: el arte es la imagen más reciente que se subió
 *  1. como «Arte del evento» (archivo del evento con `module = 'poster'`), o
 *  2. a los formatos de arte del evento (Evento General o Info Artes Shows).
 * La primera gana sobre la segunda. Los archivos borrados no cuentan.
 */
export const POSTER_MODULE = 'poster';
const POSTER_FORMATS = ['EVENTO_GENERAL', 'ARTES_SHOWS'] as const;

type Row = { eventId: string | null; url: string; module: string | null; createdAt: Date };

export function pickPosters(rows: Row[]): Map<string, string> {
  const best = new Map<string, Row>();
  const rank = (r: Row) => (r.module === POSTER_MODULE ? 1 : 0);
  for (const r of rows) {
    if (!r.eventId) continue;
    const cur = best.get(r.eventId);
    if (!cur || rank(r) > rank(cur) || (rank(r) === rank(cur) && r.createdAt > cur.createdAt)) best.set(r.eventId, r);
  }
  return new Map([...best].map(([id, r]) => [id, r.url]));
}

/** `eventId → url` del arte de cada evento, en una sola consulta. */
export async function posterUrls(prisma: PrismaService, eventIds: string[]): Promise<Map<string, string>> {
  if (!eventIds.length) return new Map();
  const rows = await prisma.eventFile.findMany({
    where: {
      eventId: { in: eventIds },
      deletedAt: null,
      mimeType: { startsWith: 'image/' },
      OR: [
        { module: POSTER_MODULE },
        { checklist: { template: { key: { in: [...POSTER_FORMATS] } } } },
      ],
    },
    select: { eventId: true, url: true, module: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: 2000,
  });
  return pickPosters(rows);
}
