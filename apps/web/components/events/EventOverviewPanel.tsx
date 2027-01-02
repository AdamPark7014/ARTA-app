'use client';

import { RefBacklinks } from '@/components/chat/RefCard';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BoleteraEmbed } from '@/components/events/BoleteraEmbed';
import { checklistBucket, checklistState, dueLabel } from '@/components/events/ChecklistPicker';
import { isEventDone } from '@/components/events/checklist-progress';
import { EventVendorPins } from '@/components/events/EventVendorPins';
import { NextStepsStrip } from '@/components/events/NextStepsStrip';
import { eventNextSteps, plural, shortTitle } from '@/components/events/next-steps';
import { eventDateLabel } from '@/components/ui/EventHero';
import { Tile } from '@/components/ui/Lite';
import { Meter } from '@/components/ui/Meter';
import { api, userMessage } from '@/lib/api';
import { REVIEW_LABELS, reviewStep } from '@/lib/review-flow';
import type { Checklist, EventPanelProps, Tab } from './event-detail.types';
import { moneyKpi } from '@/lib/format';

type Props = EventPanelProps & {
  /** Abre la ventana «Editar datos del evento» (vive en la página: sirve desde cualquier pestaña). */
  onEdit: () => void;
  canVendorPin: boolean;
  /** Editar los datos del show (contabilidad lo ve, pero no lo edita — junta 23-10-2026). */
  canEdit?: boolean;
  /** ¿Quien mira autoriza este formato? (para que «Lo siguiente» ponga primero lo que espera su firma). */
  canApproveFormat?: (c: Checklist) => boolean;
  canAuthorizePo?: boolean;
  onOpenChecklist: (c: Checklist) => Promise<void>;
  /** `extra.ver` va a la URL: Formatos lee `pendientes` o `revision` para abrir ese grupo. */
  onGoModule: (tab: Tab, extra?: { ver?: string; agregar?: boolean }) => void;
  /** Pestañas que este usuario puede abrir (para que los mosaicos no lleven a la nada). */
  visibleTabs: Set<Tab>;
};

type NotesState = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Resumen del evento (megapasada 10, 22-11-2026), armado como Inicio:
 *
 * 1. «Lo siguiente», el único mosaico de tinta: lo que hay que mover ahora y su botón.
 * 2. Cifras que llevan a su pestaña, siempre números («—» cuando no hay dato, nunca una palabra a 28).
 * 3. Dos columnas: lo accionable a la izquierda (formatos más atrasados, datos del evento) y lo de
 *    consulta a la derecha (notas, venta en línea, acceso de proveedores, menciones en el chat).
 *
 * En el teléfono las columnas se funden en una sola en el orden de uso: formatos, notas, datos, venta,
 * proveedores (critica-1-28). El vacío de formatos se dice una sola vez, en la tinta (critica-1-24).
 */
export function EventOverviewPanel({
  event,
  closed,
  onChanged,
  flash,
  onEdit,
  canVendorPin,
  canEdit = true,
  canApproveFormat,
  canAuthorizePo,
  onOpenChecklist,
  onGoModule,
  visibleTabs,
}: Props) {
  const [notes, setNotes] = useState(event.notes || '');
  const [notesState, setNotesState] = useState<NotesState>('idle');
  const savedNotes = useRef(event.notes || '');
  const [pinsOpen, setPinsOpen] = useState(false);
  const [showSale, setShowSale] = useState(false);

  useEffect(() => {
    savedNotes.current = event.notes || '';
    // Si llega una versión nueva y la persona no está escribiendo, se toma.
    setNotes((cur) => (document.activeElement?.id === 'ev-notes' ? cur : event.notes || ''));
  }, [event.notes]);

  const checklists = event.checklists || [];
  const avg = checklists.length
    ? Math.round(checklists.reduce((s, c) => s + (c.progressPct || 0), 0) / checklists.length)
    : 0;
  const noFormats = checklists.length === 0;
  // Mismos grupos que la pestaña Formatos: el mosaico dice lo que falta y abre justo ese grupo.
  const eventDone = isEventDone(event);
  const todo = checklists.filter((c) => checklistBucket(c, eventDone) === 'todo').length;
  const review = checklists.filter((c) => checklistBucket(c, eventDone) === 'review').length;
  const behindList = checklists
    .filter((c) => checklistBucket(c, eventDone) !== 'ready')
    .sort((a, b) => (a.progressPct || 0) - (b.progressPct || 0))
    .slice(0, 4);
  const fmtList = behindList.length ? behindList : checklists.slice(0, 4);

  const po = useMemo(() => {
    const list = event.purchaseOrders || [];
    const pending = list.filter((p) => p.status === 'PENDING_AUTH');
    const toPay = list.filter((p) => p.status === 'AUTHORIZED');
    const paid = list.filter((p) => p.status === 'PAID');
    const adendums = pending.filter((p) => p.paymentMethod === 'ADENDUM').length;
    const orders = pending.length - adendums;
    return {
      pendingLabel: [orders && plural(orders, 'orden', 'órdenes'), adendums && plural(adendums, 'addendum', 'addendums')].filter(Boolean).join(' y '),
      toPay: toPay.length,
      paid: paid.length,
      paidAmount: paid.reduce((s, p) => s + Number(p.amount || 0), 0),
      pending: pending.length,
      toPayAmount: toPay.reduce((s, p) => s + Number(p.amount || 0), 0),
      total: list.length,
    };
  }, [event.purchaseOrders]);

  const concepts = event.campaign?.dataJson?.concepts?.length || 0;
  const campaignStep = reviewStep(event.campaign?.status, event.campaign?.authorized);
  const boletera = event.ticketingSetups?.[0];
  const capacity = boletera ? (boletera.zonesJson || []).reduce((s, z) => s + Number(z.aforo || 0), 0) : 0;

  /** Notas: se guardan solas al salir del campo, con «Guardado» discreto; sin botón que compita. */
  async function saveNotes() {
    if (closed || !canEdit || notes === savedNotes.current) return;
    setNotesState('saving');
    try {
      await api(`/events/${event.id}`, { method: 'PATCH', body: JSON.stringify({ notes }) });
      savedNotes.current = notes;
      setNotesState('saved');
      await onChanged();
    } catch (e) {
      setNotesState('error');
      flash(userMessage(e, 'guardar las notas'), 'error');
    }
  }

  const go = (tab: Tab, extra?: { ver?: string }) => (visibleTabs.has(tab) ? () => onGoModule(tab, extra) : undefined);

  // Contabilidad (Adam, 30-12-2026): del evento, solo su dinero; ni formatos, ni venta en línea, ni chat.
  const moneyOnly = !visibleTabs.has('checklists');
  const next = closed || moneyOnly
    ? null
    : eventNextSteps(event, {
        done: eventDone,
        visible: (t) => visibleTabs.has(t),
        canApprove: canApproveFormat,
        canAuthorizePo,
        canAddFormats: canEdit,
      });

  const canChangeSale = !closed && !!canEdit;
  // Si ninguna cifra tiene dato (evento recién creado), la fila no se pinta: cuatro «—» no dicen nada que
  // la tinta no diga ya (critica-1-24, estados-51).
  const anyFigure =
    !noFormats ||
    (visibleTabs.has('ocs') && po.total > 0) ||
    (visibleTabs.has('campaign') && concepts > 0) ||
    (visibleTabs.has('ticketing') && !!boletera && capacity > 0);
  const facts: Array<[string, string]> = [
    ...(moneyOnly
      ? []
      : ([
          ['Fecha del evento', eventDateLabel(event.startsAt, event.endsAt)],
          ['Horario', event.schedule || '—'],
          ['Funciones', event.functions ? String(event.functions) : '—'],
        ] as Array<[string, string]>)),
    ['Recinto', [event.venue, event.city].filter(Boolean).join(', ') || '—'],
    ['Promotor', event.promoter || '—'],
  ];

  return (
    <div className="ev-ov">
      {next ? (
        <NextStepsStrip
          steps={next}
          onAction={(a) =>
            a.checklist
              ? void onOpenChecklist(a.checklist)
              : onGoModule(a.tab, a.ver || a.agregar ? { ver: a.ver, agregar: a.agregar } : undefined)
          }
        />
      ) : null}

      {anyFigure ? (
        <div className={`tiles ev-ov__tiles${next ? ' has-ink' : ''}`}>
          {/* Sin formatos no hay avance que medir; el vacío ya lo explica la tinta. */}
          {noFormats || moneyOnly ? null : (
            <Tile
              label="Formatos"
              value={`${avg} %`}
              sub={todo ? `${todo} por terminar` : review ? `${review} por autorizar` : 'Todos terminados'}
              onClick={go('checklists', todo ? { ver: 'pendientes' } : review ? { ver: 'revision' } : undefined)}
            />
          )}
          {visibleTabs.has('ocs') ? (
            <Tile
              label="Por autorizar"
              value={po.total ? po.pending : null}
              noDataSub="Sin órdenes todavía"
              tone={po.pending ? 'warn' : undefined}
              sub={
                po.pendingLabel ||
                (po.toPayAmount && !moneyOnly ? `${moneyKpi(po.toPayAmount)} autorizado por pagar` : `de ${po.total} en el evento`)
              }
              onClick={go('ocs')}
            />
          ) : null}
          {moneyOnly ? (
            <>
              <Tile
                label="Por pagar"
                value={po.toPay ? moneyKpi(po.toPayAmount) : null}
                noDataSub="Nada por pagar"
                sub={po.toPay === 1 ? '1 pago autorizado' : `${po.toPay} pagos autorizados`}
                onClick={go('ocs')}
              />
              <Tile
                label="Pagado"
                value={po.paid ? moneyKpi(po.paidAmount) : null}
                noDataSub="Sin pagos todavía"
                sub={po.paid === 1 ? '1 pago' : `${po.paid} pagos`}
                onClick={go('ocs')}
              />
            </>
          ) : null}
          {visibleTabs.has('campaign') ? (
            <Tile
              label="Campaña"
              value={concepts ? concepts : null}
              noDataSub="Sin armar"
              sub={`${concepts === 1 ? 'concepto' : 'conceptos'}, ${REVIEW_LABELS[campaignStep].toLowerCase()}`}
              onClick={go('campaign')}
            />
          ) : null}
          {visibleTabs.has('ticketing') ? (
            <Tile
              label="Boletera"
              value={boletera && capacity ? capacity.toLocaleString('es-MX') : null}
              noDataSub={boletera ? `${boletera.boletera}, sin zonas` : 'Sin crear'}
              sub={boletera ? `lugares en ${boletera.boletera}` : undefined}
              onClick={go('ticketing')}
            />
          ) : null}
        </div>
      ) : null}

      <div className="ev-ov__cols">
        <div className="ev-ov__col ev-ov__col--main">
          {/* Minuta 09-12-2026: sin «formatos atrasados» en el Resumen; el avance vive en Checklist. */}
          <section className="surface ev-ov__facts" aria-labelledby="ev-ov-facts">
            <div className="surface__head">
              <h2 className="surface__title" id="ev-ov-facts">
                Datos del evento
              </h2>
            </div>
            <div className="surface__body">
              <dl className="ev-facts">
                {facts.map(([k, v]) => (
                  <div key={k} className="ev-facts__row">
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              {moneyOnly ? null : event.description ? (
                <Description text={event.description} />
              ) : !closed && canEdit ? (
                <button className="btn-quiet ev-facts__add" type="button" onClick={onEdit}>
                  Agregar descripción
                </button>
              ) : null}
            </div>
          </section>
        </div>

        {moneyOnly ? null : (
        <div className="ev-ov__col">
          {/* Minuta 09-12-2026: se quitan las notas (nadie las usaba). El campo sigue en la base. */}
          {/* La venta en línea ya no se incrusta de entrada (critica-1-15, telefono-44): un renglón con
              «Abrir aparte» y, si se pide, la boletera aquí mismo en un marco de alto fijo. */}
          {event.boleteraUrl && !showSale ? (
            <section className="surface ev-ov__sale" aria-labelledby="ev-ov-sale">
              <div className="ev-sale">
                <span className="ev-sale__copy">
                  <h2 className="surface__title" id="ev-ov-sale">
                    Venta en línea
                  </h2>
                  <span className="ev-sale__sub">{safeHost(event.boleteraUrl)}</span>
                </span>
                <span className="ev-sale__actions">
                  <button className="btn-quiet" type="button" onClick={() => setShowSale(true)}>
                    Ver aquí
                  </button>
                  <a className="btn ghost btn-sm" href={event.boleteraUrl} target="_blank" rel="noreferrer">
                    Abrir aparte
                  </a>
                </span>
              </div>
            </section>
          ) : (
            <div className="ev-ov__sale">
              <BoleteraEmbed eventId={event.id} url={event.boleteraUrl} canEdit={canChangeSale} onChanged={onChanged} flash={flash} />
            </div>
          )}

          {/* Minuta 09-12-2026: se quita el acceso de proveedores (puede volver en el futuro). */}
          <div className="ev-ov__chat">
            <RefBacklinks kind="event" id={event.id} />
          </div>
        </div>
        )}
      </div>
    </div>
  );
}

function safeHost(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return 'Liga externa';
  }
}

/** En el teléfono una descripción larga va en tres renglones con «Ver más»; en pantallas anchas, completa. */
function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 140;
  return (
    <>
      <p className={`ev-description${long && !open ? ' is-short' : ''}`} title={long && !open ? text : undefined}>
        {text}
      </p>
      {long ? (
        <button className="btn-quiet ev-description__more" type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? 'Ver menos' : 'Ver más'}
        </button>
      ) : null}
    </>
  );
}
