'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { FigureStrip, type Figure } from '@/components/ui/FigureStrip';
import { EmptyLite } from '@/components/ui/Lite';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { FieldSearch, PageHeader } from '@/components/ui/PageChrome';
import { api, userMessage } from '@/lib/api';
import { useUser } from '@/lib/user-context';

type Checklist = { id: string; title: string; progressPct: number; template?: { key: string } };

type EventRow = {
  id: string;
  name: string;
  status: string;
  venue?: string | null;
  startsAt?: string | null;
  checklists?: Checklist[];
};

type Row = EventRow & { formats: Checklist[]; avg: number };

const VENUE = 'Auditorio Arema Explanada';

function isMaintenance(c: Checklist) {
  return c.template?.key === 'MANTENIMIENTO' || /manten/i.test(c.title);
}

function dateLabel(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'America/Mexico_City' }).format(d);
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

export default function MaintenancePage() {
  const { entity, setEntity } = useUser();
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    const list = await api<EventRow[]>('/events?entity=EXPLANADA');
    return Promise.all((Array.isArray(list) ? list : []).slice(0, 20).map((ev) => api<EventRow>(`/events/${ev.id}`)));
  }, []);

  const reload = useCallback(async () => {
    setError('');
    setEvents(null);
    try {
      setEvents(await load());
    } catch (e) {
      setError(userMessage(e));
    }
  }, [load]);

  useEffect(() => {
    if (entity !== 'EXPLANADA') setEntity('EXPLANADA');
    let alive = true;
    setEvents(null);
    setError('');
    load()
      .then((r) => alive && setEvents(r))
      .catch((e) => alive && setError(userMessage(e)));
    return () => {
      alive = false;
    };
  }, [entity, setEntity, load]);

  const rows = useMemo<Row[]>(
    () =>
      (events ?? []).map((ev) => {
        const formats = (ev.checklists ?? []).filter(isMaintenance);
        const avg = formats.length ? Math.round(formats.reduce((s, c) => s + c.progressPct, 0) / formats.length) : 0;
        return { ...ev, formats, avg };
      }),
    [events],
  );

  const filtered = useMemo(() => {
    if (!q.trim()) return rows;
    const n = q.toLowerCase();
    return rows.filter((ev) => ev.name.toLowerCase().includes(n) || (ev.venue || '').toLowerCase().includes(n));
  }, [rows, q]);

  const withFormats = filtered.filter((r) => r.formats.length);
  const withoutFormats = filtered.filter((r) => !r.formats.length);

  const allFormats = rows.flatMap((r) => r.formats);
  const pending = allFormats.filter((c) => c.progressPct < 100).length;
  const avgAll = allFormats.length ? Math.round(allFormats.reduce((s, c) => s + c.progressPct, 0) / allFormats.length) : null;

  return (
    <AppShell title="Mantenimiento">
      <div className="stack page-workspace op-maint">
        <PageHeader
          title="Mantenimiento"
          description="Formatos de mantenimiento de los eventos de renta del Auditorio Arema."
          pending={!events && !error}
          lead={
            events && allFormats.length ? (
              <>
                <strong>{plural(pending, 'formato por terminar', 'formatos por terminar')}</strong> de {allFormats.length}.
              </>
            ) : undefined
          }
        >
          <Link className="btn ghost" href="/maintenance/inventario-limpieza">
            Inventario de limpieza semanal
          </Link>
          <Link className="btn" href="/events/new">
            Nuevo evento
          </Link>
        </PageHeader>

        {error ? (
          <ErrorState title="No pudimos cargar los eventos del Auditorio" detail={error} onRetry={reload} />
        ) : !events ? (
          <>
            <Skeleton shape="figs" count={2} label="Cargando cifras" />
            <Skeleton shape="list" count={5} label="Cargando eventos del Auditorio" />
          </>
        ) : !events.length ? (
          <div className="eq-tile">
            <EmptyLite
              icon="▤"
              title="Aún no hay eventos del Auditorio"
              text="Crea un evento de renta y se le asignan solos los formatos de mantenimiento."
            >
              <Link className="btn ghost" href="/events/new">
                Nuevo evento
              </Link>
            </EmptyLite>
          </div>
        ) : (
          <>
            <FigureStrip
              label="Cifras de mantenimiento"
              items={
                [
                  {
                    label: 'Por terminar',
                    value: allFormats.length ? pending : null,
                    ink: true,
                    sub: allFormats.length ? `de ${plural(allFormats.length, 'formato', 'formatos')}` : 'Ningún formato todavía',
                  },
                  {
                    label: 'Avance medio',
                    value: avgAll === null ? null : `${avgAll} %`,
                    sub: `en ${plural(rows.filter((r) => r.formats.length).length, 'evento', 'eventos')}`,
                    meter: avgAll ?? undefined,
                  },
                ] satisfies Figure[]
              }
            />

            <section className="eq-tile op-maint__list" aria-labelledby="maint-title">
              <header className="op-log__head">
                <h2 className="eq-card__title" id="maint-title">
                  Eventos
                  <span className="eq-card__count">{q.trim() ? `${filtered.length} de ${rows.length}` : rows.length}</span>
                </h2>
                <div className="op-log__tools" role="search">
                  <FieldSearch value={q} onChange={setQ} placeholder="Buscar evento o sede" label="Buscar eventos" maxWidth={300} />
                </div>
              </header>

              {!filtered.length ? (
                <EmptyLite icon="≡" title="Ningún evento coincide" text="Prueba con otro nombre o limpia la búsqueda.">
                  <button className="btn ghost" type="button" onClick={() => setQ('')}>
                    Limpiar búsqueda
                  </button>
                </EmptyLite>
              ) : (
                <ul className="op-maint__events">
                  {withFormats.map((ev) => {
                    const isOpen = open === ev.id;
                    const when = dateLabel(ev.startsAt);
                    return (
                      <li key={ev.id} className={isOpen ? 'is-open' : undefined}>
                        <button
                          type="button"
                          className="op-maint__row"
                          aria-expanded={isOpen}
                          aria-controls={`maint-${ev.id}`}
                          onClick={() => setOpen(isOpen ? null : ev.id)}
                        >
                          <span className="op-maint__main">
                            <span className="op-maint__name">{ev.name}</span>
                            <span className="op-maint__meta">
                              {ev.venue || VENUE}
                              {when ? ` · ${when}` : ''}
                            </span>
                          </span>
                          <span className="op-maint__sum">
                            <span>
                              {plural(ev.formats.length, 'formato', 'formatos')}, <strong>{ev.avg} %</strong> promedio
                            </span>
                            <span className="op-maint__bar" aria-hidden>
                              <i style={{ width: `${ev.avg}%` }} />
                            </span>
                          </span>
                          <span className="op-maint__chev" aria-hidden>
                            <svg viewBox="0 0 24 24" width="16" height="16">
                              <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </span>
                        </button>
                        {isOpen ? (
                          <div className="op-maint__formats" id={`maint-${ev.id}`}>
                            <ul>
                              {ev.formats.map((c) => (
                                <li key={c.id}>
                                  <Link href={`/events/${ev.id}?tab=checklists&checklist=${c.id}`}>
                                    <span className="op-maint__ftitle">{c.title}</span>
                                    <span className="op-progress">
                                      <span className="op-progress__bar" aria-hidden>
                                        <i style={{ width: `${c.progressPct}%` }} />
                                      </span>
                                      <span className="op-progress__pct">{c.progressPct} %</span>
                                    </span>
                                  </Link>
                                </li>
                              ))}
                            </ul>
                            <Link className="op-link op-maint__event" href={`/events/${ev.id}`}>
                              Ver el evento completo
                            </Link>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                  {withoutFormats.length ? (
                    <li className="op-maint__none">
                      <details>
                        <summary>
                          {plural(withoutFormats.length, 'evento', 'eventos')} sin formatos de mantenimiento
                        </summary>
                        <ul>
                          {withoutFormats.map((ev) => (
                            <li key={ev.id}>
                              <Link className="op-link" href={`/events/${ev.id}`}>
                                {ev.name}
                              </Link>
                              {dateLabel(ev.startsAt) ? <span> · {dateLabel(ev.startsAt)}</span> : null}
                            </li>
                          ))}
                        </ul>
                      </details>
                    </li>
                  ) : null}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
