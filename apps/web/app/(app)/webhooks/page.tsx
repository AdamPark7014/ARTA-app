'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { FigureStrip, type Figure } from '@/components/ui/FigureStrip';
import { Field } from '@/components/ui/Field';
import { EmptyLite } from '@/components/ui/Lite';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { Modal } from '@/components/ui/Modal';
import { FieldCheck, FieldSearch, FieldSelect, FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { Menu as TaskMenu, type MenuItem as TaskMenuItem } from '@/components/ui/Menu';
import { api, userMessage } from '@/lib/api';
import { userHasPermission } from '@/lib/access-matrix';
import { useUser } from '@/lib/user-context';

type Endpoint = {
  id: string;
  name: string;
  url: string;
  events: string[];
  active: boolean;
  secret?: string;
  _count?: { deliveries: number };
};

type Delivery = {
  id: string;
  event: string;
  success: boolean;
  statusCode?: number | null;
  error?: string | null;
  createdAt: string;
  endpoint: { name: string; url: string };
};

/** Avisos que el sistema sabe mandar, con el nombre que se ve en pantalla. */
const EVENT_LABELS: Record<string, string> = {
  'automation.alert': 'Alertas automáticas',
  'event.risk': 'Eventos en riesgo',
  'po.aging': 'Órdenes de compra atrasadas',
  'checklist.signature_backlog': 'Firmas pendientes',
  'system.scan': 'Revisión del sistema',
};
const EVENT_OPTS = Object.keys(EVENT_LABELS);

const eventLabel = (ev: string) => EVENT_LABELS[ev] || 'Aviso del sistema';

type Flash = { text: string; tone: 'success' | 'warn' | 'error' };
type Part = 'loading' | 'ok' | 'error';

/** Lo que devuelve `POST /automations/scan`: conteos del escaneo de la organización. */
type ScanResult = { poAging: number; eventRisk: number; sigBacklog: number; orgs?: number; failed?: number };

function whenLabel(iso: string, now = new Date()) {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  const hm = d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
  if (diff === 0) return `hoy ${hm}`;
  if (diff === 1) return `ayer ${hm}`;
  return `${d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace('.', '')} ${hm}`;
}

const EMPTY_FORM = { name: '', url: '', events: ['automation.alert'] as string[] };

export default function WebhooksPage() {
  const { user } = useUser();
  // La revisión manual es de dirección (mismo permiso que el API: usuarios o todo).
  const canScan = !!user && userHasPermission(user.roleKey, user.permissions, ['users.manage', 'everything']);
  const [endpoints, setEndpoints] = useState<Endpoint[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [epStatus, setEpStatus] = useState<Part>('loading');
  const [dlStatus, setDlStatus] = useState<Part>('loading');
  const [epError, setEpError] = useState('');
  const [busy, setBusy] = useState<'' | 'scan' | 'test' | 'create'>('');
  const [msg, setMsg] = useState<Flash | null>(null);
  const [q, setQ] = useState('');
  const [deliveryQ, setDeliveryQ] = useState('');
  const [deliveryResult, setDeliveryResult] = useState<'all' | 'ok' | 'fail'>('all');
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [creating, setCreating] = useState(false);
  /** Clave de la conexión recién creada: se enseña una vez. */
  const [secret, setSecret] = useState<{ name: string; value: string } | null>(null);

  async function loadEndpoints() {
    setEpError('');
    try {
      setEndpoints(await api<Endpoint[]>('/webhooks'));
      setEpStatus('ok');
    } catch (e) {
      setEpStatus('error');
      setEpError(userMessage(e));
    }
  }

  async function loadDeliveries() {
    try {
      setDeliveries(await api<Delivery[]>('/webhooks/deliveries?take=40'));
      setDlStatus('ok');
    } catch {
      setDlStatus('error');
    }
  }

  async function load() {
    await Promise.all([loadEndpoints(), loadDeliveries()]);
  }

  useEffect(() => {
    void load();
  }, []);

  function openCreate() {
    setForm(EMPTY_FORM);
    setFormError('');
    setSecret(null);
    setCreating(true);
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return setFormError('Ponle un nombre para reconocerla (ej. Slack de producción).');
    if (!/^https:\/\/\S+$/i.test(form.url.trim())) return setFormError('La dirección empieza con https:// (te la da el otro sistema).');
    if (!form.events.length) return setFormError('Elige al menos un aviso.');
    setFormError('');
    setBusy('create');
    try {
      const created = await api<Endpoint>('/webhooks', {
        method: 'POST',
        body: JSON.stringify({ ...form, name: form.name.trim(), url: form.url.trim() }),
      });
      if (created.secret) setSecret({ name: created.name, value: created.secret });
      else {
        setCreating(false);
        setMsg({ text: `Listo: ${created.name} ya recibe los avisos.`, tone: 'success' });
      }
      await load();
    } catch (err) {
      setFormError(userMessage(err, 'crear la conexión'));
    } finally {
      setBusy('');
    }
  }

  async function testDispatch() {
    setBusy('test');
    try {
      const res = await api<{ delivered: number }>('/webhooks/test', { method: 'POST' });
      setMsg({
        text: res.delivered === 1 ? 'Mandamos un aviso de prueba a 1 conexión.' : `Mandamos un aviso de prueba a ${res.delivered} conexiones.`,
        tone: 'success',
      });
      await loadDeliveries();
    } catch (err) {
      setMsg({ text: userMessage(err, 'mandar la prueba'), tone: 'error' });
    } finally {
      setBusy('');
    }
  }

  /** Hace ahora la revisión que el servidor hace cada hora (riesgo, OC atrasadas, firmas) y avisa a las conexiones. */
  async function runScan() {
    setBusy('scan');
    setMsg(null);
    try {
      const r = await api<ScanResult>('/automations/scan', { method: 'POST' });
      const sent = (r.eventRisk ?? 0) + (r.poAging ?? 0) + (r.sigBacklog ?? 0);
      const parts = [
        r.eventRisk ? `${r.eventRisk} de riesgo` : '',
        r.poAging ? `${r.poAging} de OC atrasadas` : '',
        r.sigBacklog ? `${r.sigBacklog} de firmas` : '',
      ].filter(Boolean);
      setMsg({
        text: sent
          ? `Revisión hecha: ${sent === 1 ? 'salió 1 aviso' : `salieron ${sent} avisos`} (${parts.join(', ')}).${r.failed ? ` ${r.failed} no se pudieron revisar.` : ''}`
          : 'Revisión hecha: no hay nada que avisar ahora.',
        tone: r.failed ? 'warn' : 'success',
      });
      await loadDeliveries();
    } catch (err) {
      setMsg({ text: userMessage(err, 'hacer la revisión'), tone: 'error' });
    } finally {
      setBusy('');
    }
  }

  const filteredEndpoints = useMemo(() => {
    if (!q.trim()) return endpoints;
    const n = q.toLowerCase();
    return endpoints.filter(
      (ep) => ep.name.toLowerCase().includes(n) || ep.url.toLowerCase().includes(n) || ep.events.some((ev) => eventLabel(ev).toLowerCase().includes(n)),
    );
  }, [endpoints, q]);

  const filteredDeliveries = useMemo(() => {
    let list = deliveries;
    if (deliveryResult === 'ok') list = list.filter((d) => d.success);
    if (deliveryResult === 'fail') list = list.filter((d) => !d.success);
    if (deliveryQ.trim()) {
      const n = deliveryQ.toLowerCase();
      list = list.filter(
        (d) => eventLabel(d.event).toLowerCase().includes(n) || d.endpoint.name.toLowerCase().includes(n) || (d.error || '').toLowerCase().includes(n),
      );
    }
    return list;
  }, [deliveries, deliveryQ, deliveryResult]);

  const failed = deliveries.filter((d) => !d.success).length;
  const activeCount = endpoints.filter((e) => e.active).length;
  const hasEndpoints = epStatus === 'ok' && endpoints.length > 0;
  const headerMenu: TaskMenuItem[] = hasEndpoints
    ? [
        ...(canScan ? [{ label: busy === 'scan' ? 'Revisando…' : 'Revisar ahora', onSelect: () => void runScan() }] : []),
        { label: busy === 'test' ? 'Enviando…' : 'Enviar aviso de prueba', onSelect: () => void testDispatch() },
      ]
    : [];

  return (
    <AppShell title="Conexiones">
      <div className="stack page-workspace op-hooks">
        <PageHeader
          title="Conexiones"
          description="Avisa a otros sistemas cuando algo necesita atención: eventos en riesgo, órdenes atrasadas o firmas pendientes."
          pending={epStatus === 'loading'}
        >
          {hasEndpoints ? (
            <>
              <TaskMenu items={headerMenu} label="Más acciones de conexiones" />
              <button className="btn" type="button" onClick={openCreate}>
                Nueva conexión
              </button>
            </>
          ) : null}
        </PageHeader>
        {msg ? (
          <FlashMessage variant={msg.tone} onDismiss={() => setMsg(null)}>
            {msg.text}
          </FlashMessage>
        ) : null}

        {epStatus === 'error' ? (
          <ErrorState title="No pudimos cargar las conexiones" detail={epError || undefined} onRetry={loadEndpoints} />
        ) : epStatus === 'loading' ? (
          <>
            <Skeleton shape="figs" count={3} label="Cargando cifras" />
            <Skeleton shape="list" count={3} label="Cargando conexiones" />
          </>
        ) : !endpoints.length ? (
          <div className="eq-tile">
            <EmptyLite
              icon="⇄"
              title="Conecta otro sistema"
              text="Recibe en Slack, tu correo o tu propio sistema los avisos de riesgo, órdenes atrasadas y firmas pendientes."
            >
              <button className="btn" type="button" onClick={openCreate}>
                Nueva conexión
              </button>
            </EmptyLite>
          </div>
        ) : (
          <>
            <FigureStrip
              label="Cifras de conexiones"
              items={
                [
                  {
                    label: 'Avisos que no llegaron',
                    value: dlStatus === 'ok' ? failed : null,
                    ink: true,
                    sub: deliveryResult === 'fail' ? 'Mostrando solo estos · toca para ver todos' : failed ? 'de los últimos envíos' : 'Todo llegó',
                    onClick: failed || deliveryResult === 'fail' ? () => setDeliveryResult((v) => (v === 'fail' ? 'all' : 'fail')) : undefined,
                    pressed: deliveryResult === 'fail',
                  },
                  { label: 'Conexiones activas', value: activeCount, sub: `de ${endpoints.length}` },
                  { label: 'Envíos recientes', value: dlStatus === 'ok' ? deliveries.length : null, sub: 'los últimos 40' },
                ] satisfies Figure[]
              }
            />

            <section className="eq-tile op-log" aria-labelledby="hooks-list">
              <header className="op-log__head">
                <h2 className="eq-card__title" id="hooks-list">
                  Conexiones
                  <span className="eq-card__count">{endpoints.length}</span>
                </h2>
                {endpoints.length > 5 ? (
                  <div className="op-log__tools" role="search">
                    <FieldSearch value={q} onChange={setQ} placeholder="Nombre, dirección o aviso" label="Buscar conexión" maxWidth={280} />
                  </div>
                ) : null}
              </header>
              {!filteredEndpoints.length ? (
                <EmptyLite icon="≡" title="Nada coincide" text="Prueba con otra palabra." />
              ) : (
                <table className="eq-table">
                  <thead>
                    <tr>
                      <th scope="col">Conexión</th>
                      <th scope="col" className="eq-hide-phone">
                        Avisos
                      </th>
                      <th scope="col" className="num op-num">
                        Envíos
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEndpoints.map((ep) => (
                      <tr key={ep.id} className={`eq-row ${ep.active ? '' : 'is-muted'}`}>
                        <td className="eq-row__who">
                          <span className="eq-row__copy">
                            <span className="eq-row__name" title={ep.name}>
                              {ep.name}
                              {ep.active ? null : <span className="op-paused"> · pausada</span>}
                            </span>
                            <span className="eq-row__mail" title={ep.url}>
                              {ep.url}
                            </span>
                          </span>
                        </td>
                        <td className="eq-row__job eq-hide-phone">
                          <span className="eq-row__title" title={ep.events.map(eventLabel).join(', ')}>
                            {ep.events.map(eventLabel).join(', ')}
                          </span>
                        </td>
                        <td className="num op-num">{ep._count?.deliveries ?? 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="eq-tile op-log" aria-labelledby="hooks-sent">
              <header className="op-log__head">
                <h2 className="eq-card__title" id="hooks-sent">
                  Envíos recientes
                  {dlStatus === 'ok' ? (
                    <span className="eq-card__count">
                      {deliveryQ || deliveryResult !== 'all' ? `${filteredDeliveries.length} de ${deliveries.length}` : deliveries.length}
                    </span>
                  ) : null}
                </h2>
                {dlStatus === 'ok' && deliveries.length ? (
                  <div className="op-log__tools" role="search">
                    <FieldSearch value={deliveryQ} onChange={setDeliveryQ} placeholder="Aviso, conexión o error" label="Buscar envío" maxWidth={260} />
                    <FieldSelect
                      value={deliveryResult}
                      onChange={(v) => setDeliveryResult(v as typeof deliveryResult)}
                      label="Filtrar por resultado"
                      options={[
                        { value: 'all', label: 'Todos' },
                        { value: 'ok', label: 'Entregados' },
                        { value: 'fail', label: 'No llegaron' },
                      ]}
                    />
                  </div>
                ) : null}
              </header>
              {dlStatus === 'loading' ? (
                <Skeleton shape="list" count={3} label="Cargando envíos" />
              ) : dlStatus === 'error' ? (
                <div className="op-pad">
                  <ErrorState compact title="No pudimos leer los envíos" onRetry={loadDeliveries} />
                </div>
              ) : !deliveries.length ? (
                <EmptyLite icon="◷" title="Aún no sale ningún aviso" text="Salen solos con la revisión de cada hora; también puedes mandar uno de prueba desde «Más».">
                  <button className="btn ghost" type="button" disabled={busy === 'test'} onClick={() => void testDispatch()}>
                    {busy === 'test' ? 'Enviando…' : 'Enviar aviso de prueba'}
                  </button>
                </EmptyLite>
              ) : !filteredDeliveries.length ? (
                <EmptyLite icon="≡" title="Nada coincide" text="Ajusta la búsqueda o el filtro." />
              ) : (
                <table className="eq-table">
                  <thead>
                    <tr>
                      <th scope="col">Aviso</th>
                      <th scope="col">Resultado</th>
                      <th scope="col" className="eq-hide-phone">
                        Cuándo
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredDeliveries.map((d) => (
                      <tr key={d.id} className="eq-row">
                        <td className="eq-row__who">
                          <span className="eq-row__copy">
                            <span className="eq-row__name">{eventLabel(d.event)}</span>
                            <span className="eq-row__mail">
                              {d.endpoint.name}
                              <span className="eq-only-phone"> · {whenLabel(d.createdAt)}</span>
                            </span>
                          </span>
                        </td>
                        <td className="op-result">
                          {d.success ? (
                            <span className="eq-state eq-state--ok">
                              <i aria-hidden />
                              Entregado
                            </span>
                          ) : (
                            <>
                              <span className="eq-state eq-state--warn">
                                <i aria-hidden />
                                No llegó
                              </span>
                              {d.error ? (
                                <span className="eq-row__sub" title={d.error}>
                                  {d.statusCode ? 'El otro sistema lo rechazó' : 'No contestó'}
                                </span>
                              ) : null}
                            </>
                          )}
                        </td>
                        <td className="eq-row__when eq-hide-phone">
                          <time dateTime={d.createdAt} title={new Date(d.createdAt).toLocaleString('es-MX', { hour12: false })}>
                            {whenLabel(d.createdAt)}
                          </time>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </>
        )}

        <Modal
          open={creating}
          title={secret ? `${secret.name} quedó conectada` : 'Nueva conexión'}
          description={secret ? undefined : 'Pega la dirección que te da el otro sistema y elige qué avisos le mandamos.'}
          onClose={() => setCreating(false)}
          busy={busy === 'create'}
          className="eq-sheet"
          footer={
            secret ? (
              <button
                className="btn"
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(secret.value);
                    setMsg({ text: 'Copiamos la clave: pégala en el otro sistema.', tone: 'success' });
                  } catch {
                    setMsg({ text: 'No se pudo copiar: selecciónala y cópiala a mano.', tone: 'warn' });
                  }
                }}
              >
                Copiar clave
              </button>
            ) : (
              <>
                <button className="btn ghost" type="button" onClick={() => setCreating(false)} disabled={busy === 'create'}>
                  Cancelar
                </button>
                <button className="btn" type="submit" form="hook-create" disabled={busy === 'create'} aria-busy={busy === 'create' || undefined}>
                  {busy === 'create' ? 'Creando…' : 'Crear conexión'}
                </button>
              </>
            )
          }
        >
          {secret ? (
            <div className="eq-done" role="status">
              <p className="eq-done__lead">Guarda esta clave en el otro sistema: con ella comprueba que el aviso viene de ARTA. No se vuelve a mostrar.</p>
              <Field label="Clave de la conexión">
                <input className="field" readOnly value={secret.value} onFocus={(e) => e.currentTarget.select()} />
              </Field>
            </div>
          ) : (
            <form id="hook-create" className="eq-form" onSubmit={onCreate} noValidate>
              <div className="eq-form__grid">
                <Field label="Nombre">
                  <input className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ej. Slack de producción" />
                </Field>
                <Field label="Dirección">
                  <input
                    className="field"
                    type="url"
                    inputMode="url"
                    placeholder="https://…"
                    value={form.url}
                    onChange={(e) => setForm({ ...form, url: e.target.value })}
                  />
                </Field>
              </div>
              <fieldset className="eq-form__set">
                <legend>Qué avisos le mandamos</legend>
                <div className="eq-form__checks eq-form__checks--col">
                  {EVENT_OPTS.map((ev) => (
                    <FieldCheck
                      key={ev}
                      checked={form.events.includes(ev)}
                      onChange={(checked) =>
                        setForm((f) => ({ ...f, events: checked ? [...f.events, ev] : f.events.filter((x) => x !== ev) }))
                      }
                      label={eventLabel(ev)}
                    />
                  ))}
                </div>
              </fieldset>
              {formError ? (
                <p className="eq-form__error" role="alert">
                  {formError}
                </p>
              ) : null}
            </form>
          )}
        </Modal>
      </div>
    </AppShell>
  );
}
