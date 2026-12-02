'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { FigureStrip, type Figure } from '@/components/ui/FigureStrip';
import { EmptyLite } from '@/components/ui/Lite';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { FieldSearch, FieldSelect, PageHeader } from '@/components/ui/PageChrome';
import { api, userMessage } from '@/lib/api';
import { auditActionLabel, auditResourceLabel, isNotableAction } from '@/lib/audit-labels';

type AuditIntel = {
  kpis: {
    events30d: number;
    uniqueActors: number;
    uniqueActions: number;
    destructive: number;
  };
  topActions: Array<{ action: string; count: number }>;
  topUsers: Array<{ user: string; count: number }>;
  byResource: Record<string, number>;
  anomalies: Array<{
    id: string;
    action: string;
    resource: string;
    resourceId?: string | null;
    eventId?: string | null;
    metaJson?: unknown;
    at: string;
    user: string;
  }>;
  logs: Array<{
    id: string;
    action: string;
    resource: string;
    resourceId?: string | null;
    /** La fila completa del API: en `metaJson.eventId` viene el evento del formato o la OC. */
    metaJson?: unknown;
    createdAt: string;
    user?: { fullName: string; email: string } | null;
  }>;
};

function metaEventId(meta: unknown): string | null {
  if (!meta || typeof meta !== 'object') return null;
  const id = (meta as Record<string, unknown>).eventId;
  return typeof id === 'string' && id ? id : null;
}

/**
 * A dónde lleva cada movimiento: el evento, la OC, la tarea o el formato dentro de su evento.
 * Sin id, o sin el evento del formato, se queda en texto; los archivos no tienen pantalla propia.
 * Lo borrado tampoco se enlaza: abriría un «ya no existe».
 */
function resourceHref(
  action: string,
  resource: string,
  resourceId?: string | null,
  eventId?: string | null,
): string | null {
  if (!resourceId || action.includes('delete')) return null;
  const id = encodeURIComponent(resourceId);
  if (resource === 'Event') return `/events/${id}`;
  if (resource === 'PurchaseOrder') return `/purchase-orders/${id}`;
  if (resource === 'TaskAssignment' || resource === 'Task') return `/tasks?task=${id}`;
  if (resource === 'User') return `/users?user=${id}`;
  const ev = eventId ? `/events/${encodeURIComponent(eventId)}` : null;
  if (resource === 'ChecklistInstance') return ev ? `${ev}?tab=checklists&checklist=${id}` : null;
  if (resource === 'EventFile') return ev ? `${ev}?tab=files&file=${id}` : null;
  if (resource === 'Campaign') return ev ? `${ev}?tab=campaign` : null;
  if (resource === 'FinanceRun') return ev ? `${ev}?tab=finance` : null;
  return null;
}

/** «hoy 9:12», «ayer 19:02», «20 nov»: sin año ni segundos (el detalle completo va en el title). */
function whenLabel(iso: string, now = new Date()) {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  const hm = d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (diff === 0) return `hoy ${hm}`;
  if (diff === 1) return `ayer ${hm}`;
  return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace('.', '');
}

function fullWhen(iso: string) {
  return new Date(iso).toLocaleString('es-MX', { dateStyle: 'long', timeStyle: 'short', hour12: false });
}

const AREAS = [
  { value: '', label: 'Todas las áreas' },
  { value: 'Event', label: 'Eventos' },
  { value: 'ChecklistInstance', label: 'Formatos' },
  { value: 'PurchaseOrder', label: 'Órdenes de compra' },
  { value: 'TaskAssignment', label: 'Tareas' },
  { value: 'FinanceRun', label: 'Corridas' },
  { value: 'EventFile', label: 'Archivos' },
  { value: 'User', label: 'Personas' },
  { value: 'PageContent', label: 'Sitio público' },
];

export default function AuditPage() {
  const [data, setData] = useState<AuditIntel | null>(null);
  const [error, setError] = useState('');
  const [resource, setResource] = useState('');
  const [q, setQ] = useState('');
  /** Filtro desde el mosaico de tinta: solo lo que borra, deshace o esquiva un control. */
  const [notable, setNotable] = useState(false);
  const loadedAt = useRef(0);

  async function load() {
    setError('');
    try {
      setData(await api<AuditIntel>('/analytics/audit?take=250'));
      loadedAt.current = Date.now();
    } catch (e) {
      setError(userMessage(e));
    }
  }

  useEffect(() => {
    void load();
    // Sin botón «Refrescar»: al volver a la pestaña después de un rato, la bitácora se pone al día sola.
    function onVisible() {
      if (document.visibilityState === 'visible' && loadedAt.current && Date.now() - loadedAt.current > 60_000) void load();
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const logs = data?.logs ?? [];
  const rows = useMemo(() => {
    let list = logs;
    if (notable) list = list.filter((r) => isNotableAction(r.action));
    if (resource) list = list.filter((r) => r.resource === resource);
    if (q.trim()) {
      const n = q.toLowerCase();
      list = list.filter(
        (r) =>
          auditActionLabel(r.action).toLowerCase().includes(n) ||
          (r.user?.fullName || '').toLowerCase().includes(n) ||
          auditResourceLabel(r.resource).toLowerCase().includes(n),
      );
    }
    return list;
  }, [logs, resource, q, notable]);

  const k = data?.kpis;
  const filterActive = !!resource || !!q.trim() || notable;
  const top = (data?.topActions ?? []).slice(0, 6);
  const topMax = Math.max(1, ...top.map((t) => t.count));
  const anomalies = data?.anomalies ?? [];
  // La cifra de tinta es exactamente lo que enseña su filtro (las filas cargadas que piden explicación).
  const notableCount = logs.filter((r) => isNotableAction(r.action)).length;

  function clearFilters() {
    setResource('');
    setQ('');
    setNotable(false);
  }

  return (
    <AppShell title="Auditoría">
      <div className="stack page-workspace op-audit">
        <PageHeader
          title="Auditoría"
          description="Quién cambió qué en los últimos 30 días, con su fecha y su documento."
          pending={!data && !error}
          lead={
            k && logs.length ? (
              <>
                <strong>
                  {k.events30d} {k.events30d === 1 ? 'movimiento' : 'movimientos'}
                </strong>{' '}
                de {k.uniqueActors} {k.uniqueActors === 1 ? 'persona' : 'personas'} en 30 días.
              </>
            ) : undefined
          }
        />

        {error && !data ? (
          <ErrorState title="No pudimos leer la bitácora" detail={error} onRetry={load} />
        ) : !data ? (
          <>
            <Skeleton shape="figs" count={3} label="Cargando cifras" />
            <Skeleton shape="table" count={6} label="Cargando movimientos" />
          </>
        ) : !logs.length ? (
          <div className="eq-tile">
            <EmptyLite icon="◷" title="Aún no hay movimientos" text="Aquí verás quién cambió qué en los últimos 30 días, conforme el equipo trabaje." />
          </div>
        ) : (
          <>
            {error ? <ErrorState compact title="No se pudo actualizar" detail={error} onRetry={load} /> : null}
            {k ? (
              <FigureStrip
                label="Cifras de la bitácora"
                items={
                  [
                    {
                      label: 'Para revisar',
                      value: notableCount,
                      ink: true,
                      sub: notable ? 'Mostrando solo estos · toca para ver todo' : notableCount ? 'borrados, deshechos y excepciones' : 'Nada que explicar',
                      onClick: notableCount || notable ? () => setNotable((v) => !v) : undefined,
                      pressed: notable,
                    },
                    { label: 'Movimientos', value: k.events30d, sub: 'en los últimos 30 días' },
                    { label: 'Personas', value: k.uniqueActors, sub: 'hicieron algún cambio' },
                  ] satisfies Figure[]
                }
              />
            ) : null}

            {top.length || anomalies.length ? (
              <div className={`op-split-row ${top.length && anomalies.length ? '' : 'is-single'}`}>
                {top.length ? (
                  <section className="eq-card" aria-labelledby="audit-top">
                    <header className="eq-card__head">
                      <h2 className="eq-card__title" id="audit-top">
                        Lo que más se hace
                      </h2>
                    </header>
                    <ul className="op-bars">
                      {top.map((a) => (
                        <li key={a.action}>
                          <span className="op-bars__label">{auditActionLabel(a.action)}</span>
                          <span className="op-bars__track" aria-hidden>
                            <i style={{ width: `${(a.count / topMax) * 100}%` }} />
                          </span>
                          <span className="op-bars__value">{a.count}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
                {anomalies.length ? (
                  <section className="eq-card" aria-labelledby="audit-review">
                    <header className="eq-card__head">
                      <h2 className="eq-card__title" id="audit-review">
                        Recientes para revisar
                      </h2>
                      <p className="eq-card__desc">Borran, deshacen o esquivan un control: no son errores, conviene poder explicarlos.</p>
                    </header>
                    <ul className="eq-list">
                      {anomalies.slice(0, 6).map((a) => {
                        const href = resourceHref(a.action, a.resource, a.resourceId, a.eventId ?? metaEventId(a.metaJson));
                        return (
                          <li key={a.id} className="eq-item">
                            <span className="eq-item__main">
                              <span className="eq-item__title">
                                {href ? (
                                  <Link className="op-link" href={href}>
                                    {auditActionLabel(a.action)}
                                  </Link>
                                ) : (
                                  auditActionLabel(a.action)
                                )}
                              </span>
                              <span className="eq-item__meta">
                                {a.user} · {auditResourceLabel(a.resource)}
                              </span>
                            </span>
                            <time className="eq-item__tag" dateTime={a.at} title={fullWhen(a.at)}>
                              {whenLabel(a.at)}
                            </time>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ) : null}
              </div>
            ) : null}

            <section className="eq-tile op-log" aria-labelledby="audit-log">
              <header className="op-log__head">
                <h2 className="eq-card__title" id="audit-log">
                  Movimientos
                  <span className="eq-card__count">{filterActive ? `${rows.length} de ${logs.length}` : logs.length}</span>
                </h2>
                <div className="op-log__tools" role="search">
                  <FieldSearch value={q} onChange={setQ} placeholder="Buscar persona, acción o documento" label="Buscar movimiento" maxWidth={300} />
                  <FieldSelect value={resource} onChange={setResource} label="Filtrar por área" options={AREAS} />
                  {filterActive ? (
                    <button className="btn-quiet" type="button" onClick={clearFilters}>
                      Quitar filtros
                    </button>
                  ) : null}
                </div>
              </header>
              {!rows.length ? (
                <EmptyLite icon="≡" title="Nada coincide con estos filtros" text="Cambia el área o limpia la búsqueda.">
                  <button className="btn ghost" type="button" onClick={clearFilters}>
                    Quitar filtros
                  </button>
                </EmptyLite>
              ) : (
                <table className="eq-table op-log__table">
                  <thead>
                    <tr>
                      <th scope="col">Qué hizo</th>
                      <th scope="col" className="eq-hide-phone">
                        Quién
                      </th>
                      <th scope="col" className="eq-hide-phone">
                        Dónde
                      </th>
                      <th scope="col">Cuándo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => {
                      const href = resourceHref(r.action, r.resource, r.resourceId, metaEventId(r.metaJson));
                      const where = href ? (
                        <Link className="op-link" href={href}>
                          {auditResourceLabel(r.resource)}
                        </Link>
                      ) : (
                        auditResourceLabel(r.resource)
                      );
                      return (
                        <tr key={r.id} className={`eq-row ${href ? 'is-link' : ''}`.trim()} data-href={href || undefined}>
                          <td className="eq-row__who">
                            <span className="eq-row__copy">
                              {isNotableAction(r.action) ? (
                                <span className="eq-state eq-state--ink op-log__what">
                                  <i aria-hidden />
                                  {auditActionLabel(r.action)}
                                </span>
                              ) : (
                                <span className="eq-row__title op-log__what">{auditActionLabel(r.action)}</span>
                              )}
                              <span className="eq-row__mail eq-only-phone">
                                {r.user?.fullName || '—'} · {where}
                              </span>
                            </span>
                          </td>
                          <td className="eq-row__job eq-hide-phone">
                            <span className="eq-row__title">{r.user?.fullName || '—'}</span>
                            {r.user?.email ? <span className="eq-row__sub">{r.user.email}</span> : null}
                          </td>
                          <td className="eq-row__ent eq-hide-phone">{where}</td>
                          <td className="eq-row__when op-log__when">
                            <time dateTime={r.createdAt} title={fullWhen(r.createdAt)}>
                              {whenLabel(r.createdAt)}
                            </time>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
