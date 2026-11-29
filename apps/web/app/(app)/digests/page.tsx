'use client';

import { useEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pill, Tile } from '@/components/ui/Lite';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import {
  FieldSearch,
  FieldSelect,
  FilterBar,
  FlashMessage,
  PageHeader,
} from '@/components/ui/PageChrome';
import { api, userMessage } from '@/lib/api';
import { shortDateTime } from '@/lib/format';

type JobRun = {
  id: string;
  kind: string;
  status: string;
  attempts: number;
  startedAt?: string | null;
  finishedAt?: string | null;
  error?: string | null;
  createdAt: string;
  resultJson?: Record<string, unknown> | null;
};

type OutboxRow = {
  id: string;
  channel: string;
  toAddr: string;
  subject: string;
  status: string;
  attempts: number;
  sentAt?: string | null;
  error?: string | null;
  createdAt: string;
};

const KIND_LABEL: Record<string, string> = {
  'digest.daily': 'Resumen diario',
  'ticketing.sync': 'Sincronizar boletera',
  'webhook.retry': 'Reintento de aviso',
  'automation.scan': 'Revisión automática',
};

/** Estado → texto y color. Mismo vocabulario para tareas y correos. */
const STATUS: Record<string, { label: string; tone: string }> = {
  done: { label: 'Listo', tone: 'ok' },
  sent: { label: 'Enviado', tone: 'ok' },
  running: { label: 'En curso', tone: 'review' },
  pending: { label: 'Pendiente', tone: 'review' },
  failed: { label: 'Falló', tone: 'danger' },
};

function statusBadge(status: string) {
  const s = STATUS[status];
  return <Pill tone={s?.tone || 'quiet'}>{s?.label || 'Sin estado'}</Pill>;
}

/** El error del sistema se queda para soporte (en el `title`); a la vista, una frase. */
function errorLine(raw?: string | null) {
  if (!raw) return '—';
  return 'No se completó. Reintenta o avisa a soporte.';
}

type Flash = { text: string; tone: 'success' | 'error' };

export default function DigestsPage() {
  const [jobs, setJobs] = useState<JobRun[]>([]);
  const [outbox, setOutbox] = useState<OutboxRow[]>([]);
  const [msg, setMsg] = useState<Flash | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [jobFilter, setJobFilter] = useState('all');
  const [outboxFilter, setOutboxFilter] = useState('all');
  const [outboxQ, setOutboxQ] = useState('');

  async function load() {
    const [j, o] = await Promise.all([
      api<JobRun[]>('/digests/jobs'),
      api<OutboxRow[]>('/digests/outbox'),
    ]);
    setJobs(j);
    setOutbox(o);
  }

  async function firstLoad() {
    setLoading(true);
    setLoadError(null);
    try {
      await load();
    } catch (e) {
      setLoadError(e);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void firstLoad();
  }, []);

  async function runDaily() {
    setMsg(null);
    setBusy(true);
    try {
      await api('/digests/run-daily', { method: 'POST' });
      setMsg({ text: 'Resumen diario generado. Los correos salen en la siguiente vuelta.', tone: 'success' });
      await load();
    } catch (e) {
      setMsg({ text: userMessage(e, 'generar el resumen'), tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  async function flush() {
    setMsg(null);
    setBusy(true);
    try {
      const res = await api<{ sent: number }>('/digests/flush-outbox', { method: 'POST' });
      setMsg({
        text: res.sent === 1 ? '1 correo enviado.' : res.sent ? `${res.sent} correos enviados.` : 'No había correos por enviar.',
        tone: 'success',
      });
      await load();
    } catch (e) {
      setMsg({ text: userMessage(e, 'enviar los correos'), tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  const failedJobs = jobs.filter((j) => j.status === 'failed').length;
  const pendingOut = outbox.filter((o) => o.status === 'pending' || o.status === 'failed').length;

  const filteredJobs = useMemo(() => {
    if (jobFilter === 'all') return jobs;
    return jobs.filter((j) => j.status === jobFilter);
  }, [jobs, jobFilter]);

  const filteredOutbox = useMemo(() => {
    let list = outbox;
    if (outboxFilter !== 'all') list = list.filter((o) => o.status === outboxFilter);
    if (outboxQ.trim()) {
      const n = outboxQ.toLowerCase();
      list = list.filter(
        (o) => o.toAddr.toLowerCase().includes(n) || o.subject.toLowerCase().includes(n),
      );
    }
    return list;
  }, [outbox, outboxFilter, outboxQ]);

  return (
    <AppShell title="Resúmenes">
      <div className="stack page-workspace">
        <PageHeader
          title="Resúmenes"
          description="Cada mañana a las 8:00, dirección y gerencias reciben lo que necesita atención: eventos en riesgo, órdenes atrasadas y firmas pendientes."
        >
          <button className="btn ghost" type="button" disabled={busy || loading} onClick={() => flush()}>
            Enviar correos pendientes
          </button>
          <button className="btn" type="button" disabled={busy || loading} onClick={() => runDaily()} aria-busy={busy || undefined}>
            {busy ? 'Trabajando…' : 'Generar resumen ahora'}
          </button>
        </PageHeader>
        {msg ? (
          <FlashMessage variant={msg.tone} onDismiss={() => setMsg(null)}>
            {msg.text}
          </FlashMessage>
        ) : null}

        {loading ? (
          <>
            <Skeleton shape="figs" count={3} label="Cargando resúmenes" />
            <Skeleton shape="table" count={4} label="Cargando ejecuciones" />
          </>
        ) : loadError ? (
          <ErrorState title="No pudimos cargar los resúmenes" error={loadError} onRetry={firstLoad} />
        ) : (
          <>
            <div className="tiles dg-tiles">
              <div className="tile tile--ink">
                <span className="tile__label">Correos sin enviar</span>
                <span className="tile__value">{pendingOut}</span>
                <span className="tile__sub">{pendingOut ? 'Envíalos con «Enviar correos pendientes».' : 'Todo salió.'}</span>
              </div>
              <Tile label="Con error" value={failedJobs} tone={failedJobs ? 'warn' : undefined} sub="De las ejecuciones recientes" />
              <Tile label="Ejecuciones recientes" value={jobs.length} />
            </div>

            <div className="dash-split">
              <div className="panel">
                <div className="panel-head">
                  <h2>Ejecuciones · {jobs.length}</h2>
                </div>
                <div className="panel-body">
                  {!jobs.length ? (
                    <EmptyState
                      title="Nada ejecutado todavía"
                      description="Genera el resumen ahora o espera al de las 8:00."
                    />
                  ) : (
                    <>
                      <FilterBar meta={`${filteredJobs.length} de ${jobs.length}`}>
                        <FieldSelect
                          value={jobFilter}
                          onChange={setJobFilter}
                          label="Filtrar por estado"
                          options={[
                            { value: 'all', label: 'Todas' },
                            { value: 'done', label: 'Listas' },
                            { value: 'failed', label: 'Con error' },
                            { value: 'running', label: 'En curso' },
                            { value: 'pending', label: 'Pendientes' },
                          ]}
                        />
                      </FilterBar>
                      {!filteredJobs.length ? (
                        <EmptyState title="Sin coincidencias" description="Cambia el filtro de estado." />
                      ) : (
                        <div className="table-wrap">
                          <table className="table table-sticky">
                            <thead>
                              <tr>
                                <th>Qué</th>
                                <th>Estado</th>
                                <th className="num">Intentos</th>
                                <th>Cuándo</th>
                                <th>Error</th>
                              </tr>
                            </thead>
                            <tbody>
                              {filteredJobs.map((j) => (
                                <tr key={j.id}>
                                  <td>{KIND_LABEL[j.kind] || 'Tarea del sistema'}</td>
                                  <td>{statusBadge(j.status)}</td>
                                  <td className="num">{j.attempts}</td>
                                  <td className="muted">{shortDateTime(j.createdAt)}</td>
                                  <td className="muted" title={j.error || undefined}>
                                    {errorLine(j.error)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="panel">
                <div className="panel-head">
                  <h2>Correos · {outbox.length}</h2>
                </div>
                <div className="panel-body">
                  {!outbox.length ? (
                    <EmptyState
                      title="Sin correos"
                      description="Cada resumen deja aquí los correos que manda."
                    />
                  ) : (
                    <>
                      <FilterBar meta={`${filteredOutbox.length} de ${outbox.length}`}>
                        <FieldSearch
                          value={outboxQ}
                          onChange={setOutboxQ}
                          placeholder="Correo o asunto…"
                          label="Buscar correo"
                          maxWidth={240}
                        />
                        <FieldSelect
                          value={outboxFilter}
                          onChange={setOutboxFilter}
                          label="Filtrar por estado"
                          options={[
                            { value: 'all', label: 'Todos' },
                            { value: 'pending', label: 'Pendientes' },
                            { value: 'sent', label: 'Enviados' },
                            { value: 'failed', label: 'Con error' },
                          ]}
                        />
                      </FilterBar>
                      {!filteredOutbox.length ? (
                        <EmptyState title="Sin coincidencias" description="Ajusta la búsqueda o el filtro." />
                      ) : (
                        <div className="table-wrap">
                          <table className="table table-sticky">
                            <thead>
                              <tr>
                                <th>Para</th>
                                <th>Asunto</th>
                                <th>Estado</th>
                                <th>Enviado</th>
                              </tr>
                            </thead>
                            <tbody>
                              {filteredOutbox.map((o) => (
                                <tr key={o.id}>
                                  <td>{o.toAddr}</td>
                                  <td>{o.subject}</td>
                                  <td>{statusBadge(o.status)}</td>
                                  <td className="muted">
                                    {o.sentAt ? shortDateTime(o.sentAt) : '—'}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
