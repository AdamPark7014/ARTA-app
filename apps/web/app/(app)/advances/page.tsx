'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { EmptyLite } from '@/components/ui/Lite';
import { FieldSelect, FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { FigureStrip, type Figure } from '@/components/ui/FigureStrip';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { Modal } from '@/components/ui/Modal';
import { Field, focusFirstInvalid } from '@/components/ui/Field';
import { FilePick } from '@/components/ui/UploadButton';
import { api, userMessage } from '@/lib/api';
import { mxn } from '@/lib/price-list';
import { useUser } from '@/lib/user-context';
import { userHasPermission } from '@/lib/access-matrix';
import { fullDateTime, moneyKpi, shortDate, shortDateTime } from '@/lib/format';

type EventOpt = { id: string; name: string; entity: string; status?: string };
type AdvanceStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'PAID';
type PersonRef = { id: string; fullName: string } | null;

/** Forma de `/finance/advances/*` (ver docs/ANTICIPOS-CONTRATO.md). */
type Advance = {
  id: string;
  eventId: string | null;
  label?: string | null;
  amount?: string | number | null;
  fileUrl?: string | null;
  note?: string | null;
  advanceStatus?: AdvanceStatus | null;
  createdAt: string;
  decidedAt?: string | null;
  rejectReason?: string | null;
  paidAt?: string | null;
  paidProofUrl?: string | null;
  event?: { id: string; name: string; entity: string } | null;
  uploadedBy?: PersonRef;
  decidedBy?: PersonRef;
  paidBy?: PersonRef;
};

type Tab = 'pending' | 'mine' | 'event';
type Notice = { text: string; tone: 'ok' | 'error'; hint?: { href: string; label: string } };

const CLOSED_EVENT = new Set(['CLOSED', 'CANCELLED']);

/** Un solo juego de nombres: el estado ya dice qué falta, sin «Aprobado · por pagar». */
const STATUS_LABEL: Record<AdvanceStatus, string> = {
  PENDING: 'Por aprobar',
  APPROVED: 'Por pagar',
  REJECTED: 'Rechazado',
  PAID: 'Pagado',
};
const GROUP_LABEL: Record<AdvanceStatus, string> = {
  PENDING: 'Por aprobar',
  APPROVED: 'Por pagar',
  REJECTED: 'Rechazados',
  PAID: 'Pagados',
};
const STATUS_ORDER: AdvanceStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'PAID'];

const EMPTY_TAB: Record<Tab, { title: string; text: string }> = {
  pending: {
    title: 'Nada por resolver',
    text: 'Aquí llegan los anticipos que te toca aprobar o pagar. Cada paso avisa a quien sigue.',
  },
  mine: {
    title: 'Aún no pides anticipos',
    text: 'Pide dinero por adelantado para un evento: dirección lo aprueba y finanzas lo paga.',
  },
  event: { title: 'Sin anticipos en este evento', text: 'Las solicitudes del evento aparecen aquí con su estado.' },
};

const statusOf = (a: Advance): AdvanceStatus => a.advanceStatus ?? 'PAID';
const amountOf = (a: Advance) => Number(a.amount || 0);
const plural = (n: number) => `${n} ${n === 1 ? 'anticipo' : 'anticipos'}`;
const sum = (rows: Advance[]) => rows.reduce((s, r) => s + amountOf(r), 0);
const titleOf = (a: Advance) => a.label?.trim() || 'Anticipo';

/** «hace 2 h», «hace 3 días»; después de una semana, la fecha corta. */
function ago(iso?: string | null): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const min = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (min < 1) return 'hace un momento';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  if (d === 1) return 'ayer';
  if (d < 7) return `hace ${d} días`;
  return shortDate(iso);
}

async function uploadFile(file: File, eventId: string) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('eventId', eventId);
  fd.append('kind', 'proof');
  const uploaded = await api<{ url: string }>('/uploads', { method: 'POST', body: fd });
  return uploaded.url;
}

export default function AdvancesPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Anticipos">
          <div className="sx-stack page-workspace adv-page">
            <Skeleton shape="list" count={4} label="Cargando anticipos" />
          </div>
        </AppShell>
      }
    >
      <AdvancesPageInner />
    </Suspense>
  );
}

/**
 * Anticipos con aprobación: solicitar → aprobar o rechazar → pagado.
 * Los mosaicos son el filtro («Por resolver» es lo que me toca, «Mis solicitudes» lo
 * que pedí) y «Por evento» muestra todo lo de un evento. `?advance=<id>` (enlace de
 * los avisos) abre el detalle; `?nuevo=1&event=<id>` abre la solicitud con el evento puesto.
 */
function AdvancesPageInner() {
  const { entity, user } = useUser();
  const router = useRouter();
  const searchParams = useSearchParams();
  const linkedId = searchParams.get('advance');
  const askNew = searchParams.get('nuevo') === '1';
  const askEvent = searchParams.get('event') || '';

  const roleKey = user?.roleKey || '';
  const perms = user?.permissions || [];
  const canRequest = userHasPermission(roleKey, perms, ['advance.request']);
  const canApprove = userHasPermission(roleKey, perms, ['po.authorize']);
  const canPay = userHasPermission(roleKey, perms, ['po.mark_paid']);

  const [events, setEvents] = useState<EventOpt[] | null>(null);
  const [eventsError, setEventsError] = useState<unknown>(null);
  const [pending, setPending] = useState<Advance[] | null>(null);
  const [pendingError, setPendingError] = useState<unknown>(null);
  const [mine, setMine] = useState<Advance[] | null>(null);
  const [mineError, setMineError] = useState<unknown>(null);
  const [eventRows, setEventRows] = useState<Advance[] | null>(null);
  const [eventRowsError, setEventRowsError] = useState<unknown>(null);
  const [eventId, setEventId] = useState('');
  /** `undefined` mientras carga; `null` si falló (el mosaico se esconde, nunca dice $0). */
  const [paidTotal, setPaidTotal] = useState<number | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [openMode, setOpenMode] = useState<'idle' | 'pay'>('idle');
  const [showForm, setShowForm] = useState(false);
  const [busyRow, setBusyRow] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  /** Lo que se acaba de resolver aquí: el detalle abierto sigue mostrándolo aunque salga de «Por resolver». */
  const [patched, setPatched] = useState<Record<string, Advance>>({});
  const handledLink = useRef<string | null>(null);
  const handledNew = useRef(false);

  /** Bandejas de la entidad activa. Cada una guarda su propia falla: nunca se pinta «0» por un error. */
  async function loadLists() {
    const [p, m] = await Promise.allSettled([
      api<Advance[]>(`/finance/advances/pending?entity=${entity}`),
      api<Advance[]>(`/finance/advances/mine?entity=${entity}`),
    ]);
    if (p.status === 'fulfilled') {
      setPending(Array.isArray(p.value) ? p.value : []);
      setPendingError(null);
    } else setPendingError(p.reason);
    if (m.status === 'fulfilled') {
      setMine(Array.isArray(m.value) ? m.value : []);
      setMineError(null);
    } else setMineError(m.reason);
  }

  async function loadEvents() {
    setEventsError(null);
    try {
      const evs = await api<EventOpt[]>(`/events?entity=${entity}`);
      const list = Array.isArray(evs) ? evs : [];
      setEvents(list);
      setEventId((cur) => (cur && list.some((e) => e.id === cur) ? cur : list[0]?.id || ''));
    } catch (e) {
      setEventsError(e);
    }
  }

  async function loadEventRows(id: string) {
    if (!id) {
      setEventRows([]);
      return;
    }
    setEventRows(null);
    setEventRowsError(null);
    try {
      setEventRows(await api<Advance[]>(`/finance/advances/event/${id}`));
    } catch (e) {
      setEventRowsError(e);
    }
  }

  useEffect(() => {
    // Antes de /auth/me la entidad aún no es la de la persona (por defecto ARTA → 403 con solo Auditorio).
    if (!user) return;
    setPending(null);
    setMine(null);
    setPendingError(null);
    setMineError(null);
    setEvents(null);
    setPaidTotal(undefined);
    void loadLists();
    // El total pagado no detiene la lista: llega cuando llegue.
    api<{ kpis?: { advanceTotal?: number } }>(`/analytics/overview?entity=${entity}`)
      .then((o) => setPaidTotal(typeof o?.kpis?.advanceTotal === 'number' ? o.kpis.advanceTotal : null))
      .catch(() => setPaidTotal(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity, user?.id]);

  // Los eventos solo hacen falta para pedir un anticipo o para ver «Por evento».
  useEffect(() => {
    if (!user || events || eventsError) return;
    if (showForm || tab === 'event') void loadEvents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showForm, tab, user?.id, events, eventsError]);

  useEffect(() => {
    if (tab === 'event' && events) void loadEventRows(eventId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, eventId, events]);

  // `?nuevo=1&event=<id>`: desde el evento se llega con la solicitud abierta.
  useEffect(() => {
    if (!askNew || !canRequest || handledNew.current) return;
    handledNew.current = true;
    if (askEvent) setEventId(askEvent);
    setShowForm(true);
  }, [askNew, askEvent, canRequest]);

  const all = useMemo(() => {
    const byId = new Map<string, Advance>();
    for (const r of [...(eventRows ?? []), ...(mine ?? []), ...(pending ?? []), ...Object.values(patched)]) {
      byId.set(r.id, r);
    }
    return byId;
  }, [pending, mine, eventRows, patched]);

  // El enlace de un aviso abre el detalle en cuanto las listas cargan (una vez por enlace).
  useEffect(() => {
    if (!linkedId || pending === null || mine === null || handledLink.current === linkedId) return;
    handledLink.current = linkedId;
    if (pending.some((r) => r.id === linkedId)) setTab('pending');
    else if (mine.some((r) => r.id === linkedId)) setTab('mine');
    if (all.has(linkedId)) {
      setOpenId(linkedId);
      return;
    }
    // Ya salió de las bandejas (pagado o rechazado hace tiempo): se pide solo y se abre su detalle.
    // Si tampoco así existe o no se puede ver, Finanzas lista todos.
    api<Advance>(`/finance/advances/${encodeURIComponent(linkedId)}`)
      .then((row) => {
        setPatched((prev) => ({ ...prev, [row.id]: row }));
        setTab('mine');
        setOpenId(row.id);
      })
      .catch(() =>
        setNotice({
          text: 'Ese anticipo ya no está en tus pendientes ni en tus solicitudes.',
          tone: 'error',
          hint: { href: '/administracion?vista=comprobantes', label: 'Búscalo en Administración' },
        }),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedId, pending, mine]);

  const current: Tab = tab ?? (pendingError || (pending && pending.length > 0) ? 'pending' : 'mine');
  const opened = openId ? all.get(openId) ?? null : null;

  const rows = current === 'pending' ? pending : current === 'mine' ? mine : eventRows;
  const rowsError = current === 'pending' ? pendingError : current === 'mine' ? mineError : eventRowsError;
  const toApprove = (pending ?? []).filter((r) => statusOf(r) === 'PENDING');
  const toPay = (pending ?? []).filter((r) => statusOf(r) === 'APPROVED');
  const myOpen = (mine ?? []).filter((r) => statusOf(r) === 'PENDING' || statusOf(r) === 'APPROVED');

  const groups = useMemo(() => {
    const list = rows ?? [];
    return STATUS_ORDER.map((s) => ({ status: s, rows: list.filter((r) => statusOf(r) === s) })).filter((g) => g.rows.length);
  }, [rows]);

  function closeCard() {
    setOpenId(null);
    setOpenMode('idle');
    if (linkedId) {
      handledLink.current = null;
      router.replace('/advances');
    }
  }

  function openCard(id: string, mode: 'idle' | 'pay' = 'idle') {
    setOpenMode(mode);
    setOpenId(id);
  }

  async function afterChange(updated: Advance, text: string) {
    setNotice({ text, tone: 'ok' });
    setPatched((prev) => ({ ...prev, [updated.id]: updated }));
    setEventRows((prev) => (prev ? prev.map((r) => (r.id === updated.id ? updated : r)) : prev));
    await loadLists();
  }

  async function approveInline(a: Advance) {
    setBusyRow(a.id);
    setNotice(null);
    try {
      const updated = await api<Advance>(`/finance/advances/${a.id}/approve`, { method: 'PATCH' });
      await afterChange(updated, `Aprobaste «${titleOf(a)}» por ${mxn(amountOf(a))}. Quien paga ya recibió el aviso.`);
    } catch (e) {
      setNotice({ tone: 'error', text: userMessage(e, 'aprobar el anticipo') });
    } finally {
      setBusyRow(null);
    }
  }

  /** La acción de la fila, en contorno: la decide quien puede, nunca quien lo pidió. */
  function rowAction(a: Advance) {
    const s = statusOf(a);
    if (s === 'PENDING' && canApprove && a.uploadedBy?.id !== user?.id) {
      return (
        <button
          type="button"
          className="btn ghost btn-sm"
          disabled={busyRow === a.id}
          aria-label={`Aprobar ${titleOf(a)}`}
          onClick={() => approveInline(a)}
        >
          {busyRow === a.id ? 'Aprobando…' : 'Aprobar'}
        </button>
      );
    }
    if (s === 'APPROVED' && canPay) {
      return (
        <button
          type="button"
          className="btn ghost btn-sm"
          aria-label={`Registrar el pago de ${titleOf(a)}`}
          onClick={() => openCard(a.id, 'pay')}
        >
          Registrar pago
        </button>
      );
    }
    return null;
  }

  const lead = useMemo(() => {
    if (!pending || pendingError) return null;
    if (pending.length) {
      return (
        <>
          <strong>
            {pending.length} por resolver
          </strong>{' '}
          por {moneyKpi(sum(pending))}.
          {toApprove.length && canApprove
            ? ` ${toApprove.length} ${toApprove.length === 1 ? 'espera' : 'esperan'} tu aprobación.`
            : toPay.length
              ? ` ${toPay.length} por pagar.`
              : ''}
        </>
      );
    }
    if (mine && myOpen.length) {
      return (
        <>
          <strong>Nada por resolver.</strong> {myOpen.length === 1 ? 'Tienes 1 solicitud en curso.' : `Tienes ${myOpen.length} solicitudes en curso.`}
        </>
      );
    }
    return <strong>Nada por resolver.</strong>;
  }, [pending, pendingError, mine, myOpen.length, toApprove.length, toPay.length, canApprove]);

  const figs: Figure[] = [
    {
      label: 'Por resolver',
      value: pending && !pendingError ? moneyKpi(sum(pending)) : null,
      ink: true,
      sub: pendingError
        ? 'Sin datos'
        : !pending
          ? 'Cargando…'
          : pending.length
            ? `${toApprove.length} por aprobar, ${toPay.length} por pagar`
            : 'Nada pendiente',
      onClick: () => setTab('pending'),
      pressed: current === 'pending',
    },
    {
      label: 'Mis solicitudes',
      value: mine && !mineError ? moneyKpi(sum(myOpen)) : null,
      sub: mineError
        ? 'Sin datos'
        : !mine
          ? 'Cargando…'
          : myOpen.length
            ? `${myOpen.length} ${myOpen.length === 1 ? 'abierta' : 'abiertas'}`
            : 'Ninguna abierta',
      onClick: () => setTab('mine'),
      pressed: current === 'mine',
    },
  ];
  if (paidTotal !== null) {
    figs.push({
      label: 'Ya pagado',
      value: paidTotal === undefined ? null : moneyKpi(paidTotal),
      sub: paidTotal === undefined ? 'Cargando…' : 'En la entidad',
    });
  }

  const retryCurrent = () => (current === 'event' ? loadEventRows(eventId) : loadLists());

  return (
    <AppShell title="Anticipos">
      <div className="sx-stack page-workspace adv-page">
        <PageHeader title="Anticipos" pending={!pending && !pendingError} lead={lead}>
          {canRequest ? (
            <button type="button" className="btn btn-sm" onClick={() => setShowForm(true)}>
              Solicitar anticipo
            </button>
          ) : null}
        </PageHeader>

        <div className="oc-figs">
          <FigureStrip label="Secciones de anticipos" items={figs} />
        </div>

        <div className="oc-toolbar adv-toolbar">
          <h2 className="adv-toolbar__title">
            {current === 'pending' ? 'Te toca resolver' : current === 'mine' ? 'Lo que pediste' : 'Por evento'}
          </h2>
          <div className="oc-toolbar__end">
            {current === 'event' && events?.length ? (
              <FieldSelect
                value={eventId}
                onChange={setEventId}
                label="Evento"
                options={events.map((ev) => ({ value: ev.id, label: ev.name }))}
              />
            ) : null}
            <button
              type="button"
              className={`btn-quiet oc-all ${current === 'event' ? 'is-on' : ''}`}
              aria-pressed={current === 'event'}
              onClick={() => setTab(current === 'event' ? null : 'event')}
            >
              Ver por evento
            </button>
          </div>
        </div>

        {current === 'event' && eventsError ? (
          <ErrorState title="No pudimos cargar los eventos" error={eventsError} onRetry={loadEvents} />
        ) : rowsError && !rows ? (
          <ErrorState title="No pudimos cargar los anticipos" error={rowsError} onRetry={retryCurrent} />
        ) : rows === null || (current === 'event' && !events) ? (
          <Skeleton shape="list" count={4} label="Cargando anticipos" />
        ) : rows.length ? (
          <div className="adv-board">
            {current === 'event' ? (
              <p className="adv-board__summary">
                {plural(rows.length)}. Pagado {moneyKpi(sum(rows.filter((r) => statusOf(r) === 'PAID')))}.
              </p>
            ) : null}
            {groups.map((g) => (
              <section key={g.status} className="adv-group" aria-label={GROUP_LABEL[g.status]}>
                <header className="adv-group__head">
                  <h3 className="adv-group__title">
                    {GROUP_LABEL[g.status]} <span className="adv-group__count">{g.rows.length}</span>
                  </h3>
                  <span className="adv-group__sum">{mxn(sum(g.rows))}</span>
                </header>
                <ul className="adv-rows">
                  {g.rows.map((r) => (
                    <AdvanceRow
                      key={r.id}
                      advance={r}
                      showEvent={current !== 'event'}
                      onOpen={() => openCard(r.id)}
                      action={rowAction(r)}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <div className="oc-empty">
            <EmptyLite icon="$" title={EMPTY_TAB[current].title} text={EMPTY_TAB[current].text}>
              {canRequest && current !== 'pending' ? (
                <button type="button" className="btn ghost btn-sm" onClick={() => setShowForm(true)}>
                  Solicitar anticipo
                </button>
              ) : null}
            </EmptyLite>
          </div>
        )}
      </div>

      {notice ? (
        <FlashMessage variant={notice.tone === 'error' ? 'error' : 'success'} onDismiss={() => setNotice(null)}>
          {notice.text}
          {notice.hint ? (
            <>
              {' '}
              <Link href={notice.hint.href}>{notice.hint.label}</Link>
            </>
          ) : null}
        </FlashMessage>
      ) : null}

      {canRequest ? (
        <RequestForm
          open={showForm}
          events={events ? events.filter((e) => !CLOSED_EVENT.has(e.status || '')) : null}
          eventsError={eventsError}
          onRetryEvents={loadEvents}
          defaultEventId={askEvent || ''}
          onCancel={() => setShowForm(false)}
          onCreated={async (created) => {
            setShowForm(false);
            setTab('mine');
            setNotice({
              text: `Enviaste «${titleOf(created)}» por ${mxn(amountOf(created))}. Quien aprueba ya recibió el aviso.`,
              tone: 'ok',
            });
            await loadLists();
            if (created.eventId === eventId && current === 'event') await loadEventRows(eventId);
          }}
        />
      ) : null}

      {opened ? (
        <AdvanceDetail
          advance={opened}
          meId={user?.id || ''}
          canApprove={canApprove}
          canPay={canPay}
          startMode={openMode}
          onClose={closeCard}
          onChanged={afterChange}
        />
      ) : null}
    </AppShell>
  );
}

function AdvanceRow({
  advance,
  showEvent,
  onOpen,
  action,
}: {
  advance: Advance;
  showEvent: boolean;
  onOpen: () => void;
  action: ReactNode;
}) {
  const who = advance.uploadedBy?.fullName || 'Alguien del equipo';
  return (
    <li className={`adv-row ${action ? 'has-action' : ''}`}>
      <button type="button" className="adv-row__main" onClick={onOpen}>
        <span className="adv-row__title" title={titleOf(advance)}>
          {titleOf(advance)}
        </span>
        {showEvent && advance.event ? <span className="adv-row__event" title={advance.event.name}>
            {advance.event.name}
          </span> : null}
        <span className="adv-row__meta">
          <span>{who}</span>
          <time dateTime={advance.createdAt} title={fullDateTime(advance.createdAt)}>
            {ago(advance.createdAt)}
          </time>
        </span>
      </button>
      <span className="adv-row__amount t-money">
        {advance.amount != null ? mxn(amountOf(advance)) : <span className="t-muted">Sin monto</span>}
      </span>
      {action ? <span className="adv-row__act">{action}</span> : null}
    </li>
  );
}

function RequestForm({
  open,
  events,
  eventsError,
  onRetryEvents,
  defaultEventId,
  onCancel,
  onCreated,
}: {
  open: boolean;
  events: EventOpt[] | null;
  eventsError: unknown;
  onRetryEvents: () => unknown;
  defaultEventId: string;
  onCancel: () => void;
  onCreated: (created: Advance) => Promise<void>;
}) {
  const formRef = useRef<HTMLFormElement | null>(null);
  const [eventId, setEventId] = useState(defaultEventId);
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ event?: string; amount?: string }>({});
  const [error, setError] = useState('');

  // Cada vez que se abre empieza limpio (con el evento que trae la liga, si es válido).
  useEffect(() => {
    if (!open) return;
    setEventId(defaultEventId);
    setLabel('');
    setAmount('');
    setNote('');
    setFiles([]);
    setErrors({});
    setError('');
  }, [open, defaultEventId]);

  useEffect(() => {
    if (events && eventId && !events.some((e) => e.id === eventId)) setEventId('');
  }, [events, eventId]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const value = Number(amount);
    const next: { event?: string; amount?: string } = {};
    if (!eventId) next.event = 'Elige el evento.';
    if (!amount || !Number.isFinite(value) || value <= 0) next.amount = 'Escribe el monto, mayor a cero.';
    setErrors(next);
    if (next.event || next.amount) {
      requestAnimationFrame(() => focusFirstInvalid(formRef.current));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const fileUrl = files[0] ? await uploadFile(files[0], eventId) : undefined;
      const created = await api<Advance>('/finance/advances', {
        method: 'POST',
        body: JSON.stringify({
          eventId,
          label: label.trim() || undefined,
          amount: value,
          note: note.trim() || undefined,
          fileUrl,
        }),
      });
      await onCreated(created);
    } catch (err) {
      setError(userMessage(err, 'enviar la solicitud'));
    } finally {
      setBusy(false);
    }
  }

  const ready = !!events?.length;

  return (
    <Modal
      open={open}
      title="Solicitar anticipo"
      description="Dirección lo aprueba y finanzas lo paga. Cada paso te avisa."
      onClose={onCancel}
      busy={busy}
      className="oc-layer"
      footer={
        ready ? (
          <>
            <button className="btn ghost" type="button" onClick={onCancel} disabled={busy}>
              Cancelar
            </button>
            <button className="btn" type="submit" form="adv-request" disabled={busy}>
              {busy ? 'Enviando…' : 'Enviar solicitud'}
            </button>
          </>
        ) : undefined
      }
    >
      {eventsError && !events ? (
        <ErrorState compact title="No pudimos cargar los eventos" error={eventsError} onRetry={onRetryEvents} />
      ) : !events ? (
        <Skeleton shape="text" count={4} label="Cargando eventos" />
      ) : !events.length ? (
        <EmptyLite icon="+" title="Sin eventos abiertos" text="Los anticipos se piden sobre un evento abierto de la entidad.">
          <Link className="btn ghost btn-sm" href="/events/new">
            Crear evento
          </Link>
        </EmptyLite>
      ) : (
        <form id="adv-request" ref={formRef} className="adv-form" onSubmit={onSubmit} noValidate>
          <Field label="Evento" error={errors.event}>
            <select className="field" value={eventId} onChange={(e) => setEventId(e.target.value)}>
              <option value="">Elige el evento</option>
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Monto (MXN)" error={errors.amount}>
            <input
              className="field"
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
            />
          </Field>
          <Field label="Concepto" optional>
            <input
              className="field"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Hospedaje, viáticos, anticipo a proveedor…"
              maxLength={120}
            />
          </Field>
          <Field label="Para qué es" hint="Lo que necesita saber quien aprueba." optional>
            <textarea className="field" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          <FilePick
            label="Archivo (opcional)"
            hint="Cotización o factura, en PDF o imagen."
            accept=".pdf,image/*"
            files={files}
            onChange={setFiles}
          />
          {error ? (
            <p className="adv-form__error" role="alert">
              {error}
            </p>
          ) : null}
        </form>
      )}
    </Modal>
  );
}

function AdvanceDetail({
  advance,
  meId,
  canApprove,
  canPay,
  startMode,
  onClose,
  onChanged,
}: {
  advance: Advance;
  meId: string;
  canApprove: boolean;
  canPay: boolean;
  startMode: 'idle' | 'pay';
  onClose: () => void;
  onChanged: (updated: Advance, text: string) => Promise<void>;
}) {
  const status = statusOf(advance);
  const mineRequest = advance.uploadedBy?.id === meId;
  const mayDecide = status === 'PENDING' && canApprove && !mineRequest;
  const mayPay = status === 'APPROVED' && canPay;

  const [mode, setMode] = useState<'idle' | 'reject' | 'pay'>(startMode);
  const [reason, setReason] = useState('');
  const [proof, setProof] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reasonError, setReasonError] = useState('');

  useEffect(() => {
    setMode(status === 'APPROVED' ? startMode : 'idle');
    setReason('');
    setProof([]);
    setError('');
    setReasonError('');
  }, [advance.id, status, startMode]);

  async function run(action: () => Promise<Advance>, text: string, verb: string) {
    setBusy(true);
    setError('');
    try {
      await onChanged(await action(), text);
    } catch (err) {
      setError(userMessage(err, verb));
    } finally {
      setBusy(false);
    }
  }

  const name = `«${titleOf(advance)}»`;

  const approve = () =>
    run(
      () => api<Advance>(`/finance/advances/${advance.id}/approve`, { method: 'PATCH' }),
      `Aprobaste ${name}. Quien paga ya recibió el aviso.`,
      'aprobar el anticipo',
    );

  const reject = () => {
    if (reason.trim().length < 3) {
      setReasonError('Escribe el motivo: le llega a quien lo pidió.');
      return;
    }
    setReasonError('');
    return run(
      () =>
        api<Advance>(`/finance/advances/${advance.id}/reject`, {
          method: 'PATCH',
          body: JSON.stringify({ reason: reason.trim() }),
        }),
      `Rechazaste ${name}. Se le avisó a quien lo pidió.`,
      'rechazar el anticipo',
    );
  };

  const markPaid = () =>
    run(
      async () => {
        const proofUrl = proof[0] && advance.eventId ? await uploadFile(proof[0], advance.eventId) : undefined;
        return api<Advance>(`/finance/advances/${advance.id}/paid`, {
          method: 'PATCH',
          body: JSON.stringify({ proofUrl }),
        });
      },
      proof[0] ? `Registraste el pago de ${name} con su comprobante.` : `Registraste el pago de ${name}.`,
      'registrar el pago',
    );

  let footer: ReactNode = undefined;
  if (mayDecide && mode === 'idle') {
    footer = (
      <>
        <button className="btn ghost" type="button" disabled={busy} onClick={() => setMode('reject')}>
          Rechazar
        </button>
        <button className="btn" type="button" disabled={busy} onClick={approve}>
          {busy ? 'Aprobando…' : 'Aprobar'}
        </button>
      </>
    );
  } else if (mayDecide && mode === 'reject') {
    footer = (
      <>
        <button className="btn ghost" type="button" disabled={busy} onClick={() => setMode('idle')}>
          Cancelar
        </button>
        <button className="btn danger" type="button" disabled={busy} onClick={reject}>
          {busy ? 'Rechazando…' : 'Rechazar anticipo'}
        </button>
      </>
    );
  } else if (mayPay && mode === 'idle') {
    footer = (
      <button className="btn" type="button" disabled={busy} onClick={() => setMode('pay')}>
        Registrar pago
      </button>
    );
  } else if (mayPay && mode === 'pay') {
    footer = (
      <>
        <button className="btn ghost" type="button" disabled={busy} onClick={() => setMode('idle')}>
          Cancelar
        </button>
        <button className="btn" type="button" disabled={busy} onClick={markPaid}>
          {busy ? 'Guardando…' : 'Confirmar pago'}
        </button>
      </>
    );
  }

  const files = [
    advance.fileUrl ? { href: advance.fileUrl, label: 'Archivo de la solicitud' } : null,
    advance.paidProofUrl ? { href: advance.paidProofUrl, label: 'Comprobante de pago' } : null,
  ].filter((f): f is { href: string; label: string } => !!f);

  return (
    <Modal open title={titleOf(advance)} onClose={onClose} busy={busy} footer={footer} className="adv-detail oc-layer">
      <div className="adv-detail__hero">
        <span className={`adv-status adv-status--${status.toLowerCase()}`}>{STATUS_LABEL[status]}</span>
        <span className="adv-detail__amount t-money">
          {advance.amount != null ? mxn(amountOf(advance)) : 'Sin monto'}
        </span>
      </div>

      <dl className="adv-detail__facts">
        {advance.event ? (
          <div>
            <dt>Evento</dt>
            <dd>
              <Link href={`/events/${advance.event.id}?tab=finance`}>{advance.event.name}</Link>
            </dd>
          </div>
        ) : null}
        <div>
          <dt>Pidió</dt>
          <dd>
            {advance.uploadedBy?.fullName || 'Alguien del equipo'}, {shortDateTime(advance.createdAt)}
          </dd>
        </div>
        {advance.note ? (
          <div>
            <dt>Para qué es</dt>
            <dd className="adv-detail__note">{advance.note}</dd>
          </div>
        ) : null}
        {advance.decidedBy || advance.decidedAt ? (
          <div>
            <dt>{status === 'REJECTED' ? 'Rechazó' : 'Aprobó'}</dt>
            <dd>
              {advance.decidedBy?.fullName || 'Alguien del equipo'}
              {advance.decidedAt ? `, ${shortDateTime(advance.decidedAt)}` : ''}
            </dd>
          </div>
        ) : null}
        {status === 'REJECTED' && advance.rejectReason ? (
          <div>
            <dt>Motivo</dt>
            <dd className="adv-detail__reason">{advance.rejectReason}</dd>
          </div>
        ) : null}
        {status === 'PAID' && (advance.paidBy || advance.paidAt) ? (
          <div>
            <dt>Pagó</dt>
            <dd>
              {advance.paidBy?.fullName || 'Alguien del equipo'}
              {advance.paidAt ? `, ${shortDateTime(advance.paidAt)}` : ''}
            </dd>
          </div>
        ) : null}
      </dl>

      {files.length ? (
        <ul className="adv-files">
          {files.map((f) => (
            <li key={f.href}>
              <a className="adv-file" href={f.href} target="_blank" rel="noreferrer">
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden focusable="false">
                  <path
                    d="M4 1.5h5l3.5 3.5v9.5H4z M9 1.5V5h3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>{f.label}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}

      {status === 'PENDING' && mineRequest && canApprove ? (
        <p className="adv-detail__hint">Es tu solicitud: la aprueba otra persona que autoriza órdenes.</p>
      ) : null}

      {mayDecide && mode === 'reject' ? (
        <Field label="Motivo del rechazo" hint="Le llega a quien lo pidió." error={reasonError}>
          <textarea
            className="field"
            rows={3}
            value={reason}
            data-autofocus
            autoFocus
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
      ) : null}
      {mayPay && mode === 'pay' ? (
        <FilePick
          label="Comprobante de pago (opcional)"
          hint="Transferencia o recibo, en PDF o imagen."
          accept=".pdf,image/*"
          files={proof}
          onChange={setProof}
        />
      ) : null}

      {error ? (
        <p className="adv-form__error" role="alert">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}
