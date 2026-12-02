'use client';

import { RefBacklinks } from '@/components/chat/RefCard';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BoleteraEmbed } from '@/components/events/BoleteraEmbed';
import { checklistBucket, checklistState, dueLabel } from '@/components/events/ChecklistPicker';
import { isEventDone } from '@/components/events/checklist-progress';
import { EventVendorPins } from '@/components/events/EventVendorPins';
import { NextStepsStrip } from '@/components/events/NextStepsStrip';
import { eventNextSteps, shortTitle } from '@/components/events/next-steps';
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
    return {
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

  const next = closed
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
    ['Fecha del evento', eventDateLabel(event.startsAt, event.endsAt)],
    ['Horario', event.schedule || '—'],
    ['Funciones', event.functions ? String(event.functions) : '—'],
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
          {noFormats ? null : (
            <Tile
              label="Formatos"
              value={`${avg} %`}
              sub={todo ? `${todo} por terminar` : review ? `${review} por autorizar` : 'Todos terminados'}
              onClick={go('checklists', todo ? { ver: 'pendientes' } : review ? { ver: 'revision' } : undefined)}
            />
          )}
          {visibleTabs.has('ocs') ? (
            <Tile
              label="Órdenes por autorizar"
              value={po.total ? po.pending : null}
              noDataSub="Sin órdenes todavía"
              tone={po.pending ? 'warn' : undefined}
              sub={po.toPayAmount ? `${moneyKpi(po.toPayAmount)} autorizado por pagar` : `de ${po.total} en el evento`}
              onClick={go('ocs')}
            />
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
          {checklists.length ? (
            <section className="surface ev-ov__fmts" aria-labelledby="ev-ov-fmts">
              <div className="surface__head">
                <h2 className="surface__title" id="ev-ov-fmts">
                  {behindList.length ? 'Formatos más atrasados' : 'Formatos'}
                </h2>
                {visibleTabs.has('checklists') ? (
                  <button className="btn-quiet" type="button" onClick={() => onGoModule('checklists')}>
                    Ver los {checklists.length}
                  </button>
                ) : null}
              </div>
              <ul className="ev-fmts">
                {fmtList.map((c) => {
                  const pct = Math.max(0, Math.min(100, Math.round(c.progressPct || 0)));
                  const state = checklistState(c);
                  const due = checklistBucket(c, eventDone) === 'todo' ? dueLabel(c) : null;
                  const meta = [
                    state.label,
                    checklistBucket(c, eventDone) === 'todo' ? (c.owner ? c.owner.fullName : 'Sin responsable') : '',
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  return (
                    <li key={c.id}>
                      <button type="button" className="ev-fmt" onClick={() => void onOpenChecklist(c)} title={c.title}>
                        <span className="ev-fmt__copy">
                          <span className="ev-fmt__name">{shortTitle(c.title, 64)}</span>
                          <span
                            className={`ev-fmt__meta ${state.tone === 'review' ? 'is-review' : ''}`}
                            title={due ? `${meta} · ${due.text}` : meta}
                          >
                            {meta}
                            {due ? <span className={due.late ? 'is-late' : ''}>{` · ${due.text}`}</span> : null}
                          </span>
                        </span>
                        <span className="ev-fmt__progress">
                          <Meter label={`Avance de ${shortTitle(c.title)}`} value={pct} tone={due?.late ? 'danger' : undefined} />
                          <span className="ev-fmt__pct" aria-hidden>
                            {pct} %
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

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
              {event.description ? (
                <p className="ev-description">{event.description}</p>
              ) : !closed && canEdit ? (
                <button className="btn-quiet ev-facts__add" type="button" onClick={onEdit}>
                  Agregar descripción
                </button>
              ) : null}
            </div>
          </section>
        </div>

        <div className="ev-ov__col">
          <section className="surface ev-ov__notes" aria-labelledby="ev-ov-notes">
            <div className="surface__head">
              <h2 className="surface__title" id="ev-ov-notes">
                <label htmlFor="ev-notes">Notas</label>
              </h2>
              <span className="ev-notes__state" role="status" aria-live="polite">
                {notesState === 'saving' ? 'Guardando…' : notesState === 'saved' && notes === savedNotes.current ? 'Guardado' : ''}
              </span>
            </div>
            <div className="surface__body">
              {closed || !canEdit ? (
                notes ? (
                  <p className="ev-notes__read">{notes}</p>
                ) : (
                  <p className="ev-notes__empty">Sin notas del equipo.</p>
                )
              ) : (
                <textarea
                  id="ev-notes"
                  className="ev-notes"
                  rows={3}
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    if (notesState !== 'idle') setNotesState('idle');
                  }}
                  onBlur={() => void saveNotes()}
                  placeholder="Acuerdos y pendientes del equipo. Se guarda solo al salir."
                />
              )}
            </div>
          </section>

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

          {canVendorPin ? (
            <section className="surface ev-pins ev-ov__pins">
              <div className="surface__head">
                <div className="ev-pins__copy">
                  <h2 className="surface__title">Acceso de proveedores</h2>
                  <p className="ev-pins__sub">Enlace con PIN para que un proveedor vea solo lo suyo.</p>
                </div>
                <button
                  className="btn ghost btn-sm"
                  type="button"
                  aria-expanded={pinsOpen}
                  onClick={() => setPinsOpen((v) => !v)}
                >
                  {pinsOpen ? 'Cerrar' : 'Administrar'}
                </button>
              </div>
              {pinsOpen ? (
                <div className="surface__body">
                  <EventVendorPins eventId={event.id} closed={closed} flash={flash} />
                </div>
              ) : null}
            </section>
          ) : null}

          <div className="ev-ov__chat">
            <RefBacklinks kind="event" id={event.id} />
          </div>
        </div>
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
