'use client';

import dynamic from 'next/dynamic';
import { LoadingBlock } from '@/components/ui/LoadingBlock';

/**
 * Los paneles del evento, cargados al abrir su pestaña.
 *
 * El detalle del evento importaba los nueve de golpe, y con ellos todo lo que
 * arrastran: `xlsx` por las plantillas de corrida, campaña y convenios, más los
 * editores embebidos. Se veía en el build — `/events/[id]` pesaba **317 kB de
 * First Load contra ~117 kB de cualquier otra pantalla** — y lo pagaba entero
 * quien solo entraba a mirar el avance del show.
 *
 * Solo se pinta una pestaña a la vez, así que solo hace falta una. Resumen se
 * queda estático: es lo primero que se ve y no debe parpadear.
 *
 * Mientras llega el código se ve la pieza de carga compartida con la forma del panel (renglones de
 * 64 px en su mosaico), no una línea de texto (componentes-21, rendimiento-32). Y el código se pide
 * antes del clic: al pasar o enfocar un grupo de pestañas (`preloadTab`) y, con el Resumen ya
 * pintado, los de Producción en un rato libre.
 */
function Cargando({ que }: { que: string }) {
  return <LoadingBlock rows={4} label={`Abriendo ${que}…`} />;
}

const LOADERS = {
  checklists: () => import('./EventChecklistsPanel'),
  ocs: () => import('./EventPurchaseOrdersPanel'),
  finance: () => import('./EventFinancePanel'),
  campaign: () => import('./EventCampaignPanel'),
  ticketing: () => import('./EventTicketingPanel'),
  tasks: () => import('./EventTasksPanel'),
  sponsors: () => import('./EventSponsorsPanel'),
  files: () => import('./EventFilesPanel'),
  adendum: () => import('./EventAdendumPanel'),
  testigos: () => import('./EventWitnessPanel'),
} as const;

const asked = new Set<string>();

/** Pide el código de esas pestañas sin pintarlas (una sola vez por pestaña). */
export function preloadTab(...tabs: string[]) {
  for (const t of tabs) {
    const load = LOADERS[t as keyof typeof LOADERS];
    if (!load || asked.has(t)) continue;
    asked.add(t);
    load().catch(() => asked.delete(t));
  }
}

export const EventChecklistsPanel = dynamic(
  () => import('./EventChecklistsPanel').then((m) => m.EventChecklistsPanel),
  { loading: () => <Cargando que="los formatos" /> },
);

export const EventPurchaseOrdersPanel = dynamic(
  () => import('./EventPurchaseOrdersPanel').then((m) => m.EventPurchaseOrdersPanel),
  { loading: () => <Cargando que="las órdenes de compra" /> },
);

export const EventFinancePanel = dynamic(
  () => import('./EventFinancePanel').then((m) => m.EventFinancePanel),
  { loading: () => <Cargando que="la corrida" /> },
);

export const EventCampaignPanel = dynamic(
  () => import('./EventCampaignPanel').then((m) => m.EventCampaignPanel),
  { loading: () => <Cargando que="la campaña" /> },
);

export const EventTicketingPanel = dynamic(
  () => import('./EventTicketingPanel').then((m) => m.EventTicketingPanel),
  { loading: () => <Cargando que="la boletera" /> },
);

export const EventTasksPanel = dynamic(
  () => import('./EventTasksPanel').then((m) => m.EventTasksPanel),
  { loading: () => <Cargando que="las tareas" /> },
);

export const EventSponsorsPanel = dynamic(
  () => import('./EventSponsorsPanel').then((m) => m.EventSponsorsPanel),
  { loading: () => <Cargando que="los convenios" /> },
);

export const EventFilesPanel = dynamic(
  () => import('./EventFilesPanel').then((m) => m.EventFilesPanel),
  { loading: () => <Cargando que="los documentos" /> },
);

export const EventAdendumPanel = dynamic(
  () => import('./EventAdendumPanel').then((m) => m.EventAdendumPanel),
  { loading: () => <Cargando que="los addendums" /> },
);

export const EventWitnessPanel = dynamic(
  () => import('./EventWitnessPanel').then((m) => m.EventWitnessPanel),
  { loading: () => <Cargando que="los testigos de publicidad" /> },
);
