'use client';

import Link from 'next/link';
import { Fragment, Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell/AppShell';
import { FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { EmptyLite, Pill } from '@/components/ui/Lite';
import { FigureStrip } from '@/components/ui/FigureStrip';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { UploadButton } from '@/components/ui/UploadButton';
import { askConfirm } from '@/components/ui/AskDialog';
import { PayDaysNote, safePoWindow } from '@/components/purchase-orders/PoWindowBanner';
import { PoStateChips } from '@/components/purchase-orders/PoStateChips';
import { uploadPoProof } from '@/components/purchase-orders/PoProofsBlock';
import { NewOrderPicker } from '@/components/purchase-orders/NewOrderPicker';
import { PoDetail } from '@/components/events/EventPurchaseOrdersPanel';
import type { Po } from '@/components/events/event-detail.types';
import { api, userMessage } from '@/lib/api';
import { mxn } from '@/lib/price-list';
import { payBlockedLabel, payDaysLabel, usePoWindow } from '@/lib/po-window';
import {
  isPoStateKey,
  poInSection,
  poIsPending,
  poNeedsProof,
  poSectionOfState,
  poSectionStats,
  poStateChips,
  poStatePill,
  poStateView,
  type PoSection,
  type PoStateKey,
  type PoStateView,
} from '@/lib/po-payment';
import { poRubroLabel } from '@/lib/po-rubro';
import { useUser } from '@/lib/user-context';
import { userHasPermission } from '@/lib/access-matrix';
import { moneyKpi } from '@/lib/format';

/** Fila de `GET /analytics/purchase-orders` → `orders[]`. */
type PoRow = {
  id: string;
  eventId: string;
  eventName: string;
  eventStatus?: string;
  rubro: string;
  vendorName?: string | null;
  paymentMethod?: string | null;
  payeeType?: string | null;
  withIva?: boolean | null;
  proofCount?: number;
  status: string;
  /** Qué le falta (API `po-state.ts`): «Por pagar sin comprobante» (la etiqueta sale de PO_STATE_LABELS). */
  state?: PoStateView | null;
  amount: number;
  ageDays: number;
  createdAt?: string;
  createdBy?: string | null;
};

type PoAnalytics = { orders?: PoRow[] };

const CLOSED_EVENT = new Set(['CLOSED', 'CANCELLED']);
/** Más de una semana esperando se marca, sin alarmar. */
const LATE_DAYS = 7;

const EMPTY_SECTION: Record<PoSection, string> = {
  auth: 'Nada por autorizar. Lo nuevo aparece aquí en cuanto compras lo pide.',
  pay: 'Nada por pagar. Lo que autorices pasa aquí.',
  paid: 'Aún no hay órdenes pagadas.',
  all: 'Sin órdenes.',
};

const plural = (n: number) => `${n} ${n === 1 ? 'orden' : 'órdenes'}`;
const days = (n: number) => (n === 0 ? 'hoy' : `${n} ${n === 1 ? 'día' : 'días'}`);
const vendorOf = (r: PoRow) => r.vendorName?.trim() || 'sin proveedor';

/** `?seccion=pay`: la liga del inicio abre la torre en una sección. */
const PO_SECTIONS: readonly PoSection[] = ['auth', 'pay', 'paid', 'all'];
function isPoSection(v: unknown): v is PoSection {
  return typeof v === 'string' && (PO_SECTIONS as readonly string[]).includes(v);
}

/** `useSearchParams` (las ligas `?estado=`, `?seccion=` y `?po=`) pide Suspense en el build. */
export default function PurchaseOrdersPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Órdenes de compra">
          <div className="sx-stack page-workspace oc-page">
            <Skeleton shape="table" label="Cargando órdenes" />
          </div>
        </AppShell>
      }
    >
      <PurchaseOrdersPageInner />
    </Suspense>
  );
}

type Notice = { text: string; tone: 'ok' | 'error' };

/**
 * Todas las órdenes de la entidad: qué falta autorizar, qué falta pagar y qué ya
 * salió. Megapasada 22: los tres mosaicos SON el filtro (la tinta sigue a la sección
 * elegida), la tabla dice solo lo que la sección no dice ya, cada fila trae su acción
 * en contorno y la pantalla tiene un solo botón relleno («Nueva orden»).
 */
function PurchaseOrdersPageInner() {
  const { entity, user } = useUser();
  const searchParams = useSearchParams();
  /** Una cadena y no el objeto: cambia solo cuando cambia la URL, y con eso se vuelve a leer. */
  const paramsKey = searchParams.toString();
  const roleKey = user?.roleKey || '';
  const perms = user?.permissions || [];
  const canAuthorize = userHasPermission(roleKey, perms, ['po.authorize', 'everything']);
  const canMarkPaid = userHasPermission(roleKey, perms, ['po.mark_paid', 'everything']);
  const canCreate = userHasPermission(roleKey, perms, ['po.edit', 'everything']);
  // Un dato auxiliar con forma rara no tumba la pantalla (rendimiento-09).
  const win = safePoWindow(usePoWindow());
  const blocked = payBlockedLabel(win);

  const [rows, setRows] = useState<PoRow[] | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [section, setSection] = useState<PoSection | null>(null);
  /** Filtro por estado preciso (chips); `?estado=no_proof` lo trae puesto desde el inicio. */
  const [stateFilter, setStateFilter] = useState<PoStateKey | null>(null);
  /** `?po=<id>`: el aviso lleva a la orden; se abre en cuanto carga la lista. */
  const [linkedPo, setLinkedPo] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, Po>>({});
  const [detailError, setDetailError] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [picking, setPicking] = useState(false);

  /** Cambiar de sección quita el chip si ese estado no vive en ella. */
  function pickSection(k: PoSection) {
    setSection(k);
    setOpenId(null);
    setStateFilter((cur) => (cur && k !== 'all' && poSectionOfState(cur) !== k ? null : cur));
  }

  /** `quiet`: recarga de fondo tras una acción; si falla, se quedan los datos que ya hay. */
  async function load(quiet = false) {
    try {
      const data = await api<PoAnalytics>(`/analytics/purchase-orders?entity=${entity}`);
      setRows(Array.isArray(data?.orders) ? data.orders : []);
      setLoadError(null);
    } catch (e) {
      if (!quiet) setLoadError(e);
    }
  }

  useEffect(() => {
    setRows(null);
    setLoadError(null);
    setSection(null);
    setOpenId(null);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity]);

  // La URL se vuelve a leer cada vez que cambia (una segunda liga a esta misma página) y al
  // cambiar de entidad, porque arriba se acaba de limpiar la sección.
  useEffect(() => {
    const params = new URLSearchParams(paramsKey);
    const estado = params.get('estado');
    const seccion = params.get('seccion');
    if (isPoStateKey(estado)) {
      setStateFilter(estado);
      setSection(poSectionOfState(estado));
    } else {
      setStateFilter(null);
      if (isPoSection(seccion)) setSection(seccion);
    }
    setLinkedPo(params.get('po'));
    if (params.get('nueva') === '1' && canCreate) setPicking(true);
  }, [paramsKey, entity, canCreate]);

  useEffect(() => {
    if (!linkedPo || !rows) return;
    const row = rows.find((r) => r.id === linkedPo);
    setLinkedPo(null);
    if (!row) return;
    setStateFilter(null);
    setSection('all');
    void openDetail(row);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedPo, rows]);

  const stats = useMemo(() => poSectionStats(rows ?? []), [rows]);
  const current: PoSection = section ?? (stats.auth.count > 0 ? 'auth' : stats.pay.count > 0 ? 'pay' : 'all');

  const inSection = useMemo(() => (rows ?? []).filter((r) => poInSection(r.status, current)), [rows, current]);
  /** Chips: qué le falta a las órdenes de esta sección, con cuántas hay en cada estado. */
  const chips = useMemo(() => poStateChips(inSection.map((r) => poStateView(r))), [inSection]);
  /** La columna Estado solo informa cuando en la sección conviven estados distintos. */
  const showState = current === 'all' || chips.length > 1;
  const cols = showState ? 5 : 4;

  const visible = useMemo(() => {
    const n = q.trim().toLowerCase();
    return inSection
      .filter((r) => !stateFilter || poStateView(r).key === stateFilter)
      .filter(
        (r) =>
          !n ||
          r.eventName.toLowerCase().includes(n) ||
          (r.vendorName || '').toLowerCase().includes(n) ||
          poRubroLabel(r.rubro).toLowerCase().includes(n),
      );
  }, [inSection, stateFilter, q]);

  /** Las órdenes visibles, agrupadas por evento: el nombre del show sale una vez, con su suma. */
  const groups = useMemo(() => {
    const map = new Map<string, { eventId: string; eventName: string; rows: PoRow[]; sum: number; oldest: number }>();
    for (const r of visible) {
      const g = map.get(r.eventId) ?? { eventId: r.eventId, eventName: r.eventName, rows: [], sum: 0, oldest: 0 };
      g.rows.push(r);
      g.sum += r.amount;
      g.oldest = Math.max(g.oldest, r.ageDays);
      map.set(r.eventId, g);
    }
    // Primero el evento con la orden que más lleva esperando.
    return [...map.values()].sort((a, b) => b.oldest - a.oldest || b.sum - a.sum);
  }, [visible]);

  /** Las que se pueden autorizar de un jalón: pendientes, visibles y de eventos abiertos. */
  const authorizable = useMemo(
    () =>
      canAuthorize && current === 'auth'
        ? visible.filter((r) => poIsPending(r.status) && !(r.eventStatus && CLOSED_EVENT.has(r.eventStatus)))
        : [],
    [visible, current, canAuthorize],
  );

  /** La frase del encabezado: qué pasa hoy con las órdenes. */
  const lead = useMemo(() => {
    if (!rows?.length) return null;
    const late = rows.filter((r) => poIsPending(r.status) && r.ageDays > LATE_DAYS).length;
    const lateText = late ? ` ${late} ${late === 1 ? 'lleva' : 'llevan'} más de ${LATE_DAYS} días.` : '';
    if (stats.auth.count) {
      return (
        <>
          <strong>
            {stats.auth.count} {stats.auth.count === 1 ? 'espera' : 'esperan'} {canAuthorize ? 'tu autorización' : 'autorización'}.
          </strong>
          {lateText}
        </>
      );
    }
    if (stats.pay.count) {
      return (
        <>
          <strong>Nada por autorizar.</strong> {plural(stats.pay.count)} por pagar.
        </>
      );
    }
    return <strong>Todo autorizado y pagado.</strong>;
  }, [rows, stats, canAuthorize]);

  const authEvents = useMemo(
    () => new Set((rows ?? []).filter((r) => poIsPending(r.status)).map((r) => r.eventId)).size,
    [rows],
  );

  /** Trae las órdenes del evento (con partidas y comprobantes) y las guarda por id. */
  async function fetchEventOrders(eventId: string) {
    const list = await api<Po[]>(`/purchase-orders/event/${eventId}`);
    setDetails((prev) => {
      const next = { ...prev };
      for (const po of list) next[po.id] = po;
      return next;
    });
  }

  async function openDetail(row: PoRow) {
    setOpenId(row.id);
    if (details[row.id]) return;
    setDetailError((prev) => ({ ...prev, [row.id]: '' }));
    try {
      await fetchEventOrders(row.eventId);
    } catch (e) {
      setDetailError((prev) => ({ ...prev, [row.id]: userMessage(e, 'abrir el detalle') }));
    }
  }

  function toggle(row: PoRow) {
    if (openId === row.id) setOpenId(null);
    else void openDetail(row);
  }

  /** Cambia la fila en su lugar (sin recargar toda la lista ni perder la que se miraba). */
  function patchRow(id: string, patch: Partial<PoRow>) {
    // `state` venía del API con el estatus viejo: se descarta y se arma con el nuevo.
    setRows((prev) => (prev ? prev.map((r) => (r.id === id ? { ...r, ...patch, state: null } : r)) : prev));
  }

  async function patchStatus(row: PoRow, status: 'AUTHORIZED' | 'PAID') {
    await api(`/purchase-orders/${row.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
    patchRow(row.id, { status });
  }

  async function setStatus(row: PoRow, status: 'AUTHORIZED' | 'PAID') {
    setBusy(row.id);
    setNotice(null);
    try {
      await patchStatus(row, status);
      const payDays = payDaysLabel(win);
      setNotice({
        tone: 'ok',
        text:
          status === 'PAID'
            ? `Registraste el pago de ${vendorOf(row)} por ${mxn(row.amount)}. Ya está en «Pagadas».`
            : `Autorizaste la orden de ${vendorOf(row)}. Ya está en «Por pagar»${payDays ? `; se paga ${payDays}` : ''}.`,
      });
      void Promise.all([load(true), details[row.id] ? fetchEventOrders(row.eventId).catch(() => undefined) : null]);
    } catch (e) {
      setNotice({ tone: 'error', text: userMessage(e, status === 'PAID' ? 'registrar el pago' : 'autorizar la orden') });
    } finally {
      setBusy(null);
    }
  }

  async function authorizeAll() {
    const list = authorizable;
    if (!list.length) return;
    const total = list.reduce((s, r) => s + r.amount, 0);
    const ok = await askConfirm({
      title: `¿Autorizar las ${list.length} órdenes?`,
      body: `Suman ${mxn(total)}. Pasan a «Por pagar» y quien las pidió recibe el aviso.`,
      confirmLabel: `Autorizar ${list.length}`,
    });
    if (!ok) return;
    setBusy('all');
    setNotice(null);
    let done = 0;
    let doneAmount = 0;
    let firstError: unknown = null;
    // En serie: el API registra quién autorizó cada una y avisa una por una.
    for (const r of list) {
      try {
        await patchStatus(r, 'AUTHORIZED');
        done += 1;
        doneAmount += r.amount;
      } catch (e) {
        firstError ??= e;
      }
    }
    setBusy(null);
    if (firstError) {
      setNotice({
        tone: 'error',
        text: done
          ? `Autorizaste ${plural(done)} por ${mxn(doneAmount)}; ${list.length - done} no se pudieron. ${userMessage(firstError)}`
          : userMessage(firstError, 'autorizar las órdenes'),
      });
    } else {
      setNotice({ tone: 'ok', text: `Autorizaste ${plural(done)} por ${mxn(doneAmount)}. Ya están en «Por pagar».` });
    }
    void load(true);
  }

  async function uploadProof(row: PoRow, file: File) {
    setNotice(null);
    try {
      await uploadPoProof({ poId: row.id, eventId: row.eventId, amount: row.amount, file });
      patchRow(row.id, { proofCount: (row.proofCount ?? 0) + 1 });
      setNotice({
        tone: 'ok',
        text: blocked
          ? `Subiste el comprobante de ${vendorOf(row)}. Se marca pagada en día de cobro (${blocked.replace(/^Cobro /, '')}).`
          : `Subiste el comprobante de ${vendorOf(row)}. Ya puedes marcarla pagada.`,
      });
      void Promise.all([load(true), details[row.id] ? fetchEventOrders(row.eventId).catch(() => undefined) : null]);
    } catch (e) {
      setNotice({ tone: 'error', text: userMessage(e, 'subir el comprobante') });
    }
  }

  async function refreshRow(row: PoRow) {
    await Promise.all([fetchEventOrders(row.eventId).catch(() => undefined), load(true)]);
  }

  async function downloadPdf(po: Po, row: PoRow) {
    setBusy(`pdf-${row.id}`);
    try {
      const { downloadPurchaseOrderPdf } = await import('@/lib/po-pdf');
      await downloadPurchaseOrderPdf({ po, event: { name: row.eventName }, payDaysLabel: payDaysLabel(win) });
    } catch (e) {
      console.error(e);
      setNotice({ tone: 'error', text: 'No se pudo generar el PDF. Intenta de nuevo.' });
    } finally {
      setBusy(null);
    }
  }

  /** La acción de la fila, en contorno: el relleno es solo «Nueva orden». */
  function action(row: PoRow) {
    if (row.eventStatus && CLOSED_EVENT.has(row.eventStatus)) return null;
    const rowBusy = busy === row.id || busy === 'all';
    const who = vendorOf(row);
    if (poIsPending(row.status) && canAuthorize) {
      return (
        <button
          type="button"
          className="btn ghost btn-sm"
          disabled={rowBusy}
          aria-label={`Autorizar la orden de ${who}`}
          onClick={() => setStatus(row, 'AUTHORIZED')}
        >
          {busy === row.id ? 'Autorizando…' : 'Autorizar'}
        </button>
      );
    }
    if (row.status === 'AUTHORIZED' && canMarkPaid) {
      const d = details[row.id];
      const method = d?.paymentMethod || row.paymentMethod || 'TRANSFERENCIA';
      const proofs = d?.proofs?.length ?? row.proofCount ?? 0;
      if (poNeedsProof(method) && proofs === 0) {
        return (
          <UploadButton
            accept=".pdf,image/*"
            size="sm"
            aria-label={`Subir comprobante de la orden de ${who}`}
            onPick={([f]) => uploadProof(row, f)}
          >
            Subir comprobante
          </UploadButton>
        );
      }
      if (blocked) {
        return (
          <span className="oc-wait" title="Los pagos se registran solo en días de cobro">
            {blocked}
          </span>
        );
      }
      return (
        <button
          type="button"
          className="btn ghost btn-sm"
          disabled={rowBusy}
          aria-label={`Marcar pagada la orden de ${who}`}
          onClick={() => setStatus(row, 'PAID')}
        >
          {busy === row.id ? 'Guardando…' : 'Marcar pagada'}
        </button>
      );
    }
    return null;
  }

  const figs = rows
    ? [
        {
          label: 'Por autorizar',
          value: moneyKpi(stats.auth.amount),
          sub: stats.auth.count
            ? `${plural(stats.auth.count)} en ${authEvents} ${authEvents === 1 ? 'evento' : 'eventos'}`
            : 'Nada pendiente',
          onClick: () => pickSection('auth'),
          pressed: current === 'auth',
        },
        {
          label: 'Por pagar',
          value: moneyKpi(stats.pay.amount),
          sub: stats.pay.count ? plural(stats.pay.count) : 'Nada pendiente',
          onClick: () => pickSection('pay'),
          pressed: current === 'pay',
        },
        {
          label: 'Pagadas',
          value: moneyKpi(stats.paid.amount),
          sub: plural(stats.paid.count),
          onClick: () => pickSection('paid'),
          pressed: current === 'paid',
        },
      ]
    : [];

  return (
    <AppShell title="Órdenes de compra">
      <div className="sx-stack page-workspace oc-page">
        <PageHeader
          title="Órdenes de compra"
          pending={!rows && !loadError}
          lead={lead}
          description={
            win?.config.enabled ? (
              <span className="oc-paydays-line">
                <PayDaysNote state={win} />
                {win.canEdit ? (
                  <Link className="oc-paydays__edit" href="/settings#dias-de-cobro">
                    Cambiar días
                  </Link>
                ) : null}
              </span>
            ) : undefined
          }
        >
          {canCreate ? (
            // En el teléfono lo hace el «+» de arriba (lleva a `?nueva=1`): un solo botón relleno a la vista.
            <button type="button" className="btn btn-sm oc-new" onClick={() => setPicking(true)}>
              Nueva orden
            </button>
          ) : null}
        </PageHeader>

        {!rows && loadError ? (
          <ErrorState title="No pudimos cargar las órdenes de compra" error={loadError} onRetry={() => load()} />
        ) : null}

        {!rows && !loadError ? (
          <>
            <Skeleton shape="figs" count={3} label="Cargando cifras" />
            <Skeleton shape="table" label="Cargando órdenes" />
          </>
        ) : null}

        {rows && !rows.length ? (
          <div className="oc-empty">
            <EmptyLite
              icon="$"
              title="Sin órdenes de compra"
              text="Compras las pide desde cada evento; aquí ves qué falta autorizar, pagar y comprobar."
            >
              {canCreate ? (
                <button type="button" className="btn ghost btn-sm" onClick={() => setPicking(true)}>
                  Pedir la primera orden
                </button>
              ) : (
                <Link className="btn ghost btn-sm" href="/events">
                  Ver eventos
                </Link>
              )}
            </EmptyLite>
          </div>
        ) : null}

        {rows && rows.length ? (
          <>
            <div className="oc-figs">
              <FigureStrip label="Secciones de órdenes de compra" items={figs} />
            </div>

            <div className="oc-toolbar">
              <input
                type="search"
                className="oc-search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar evento, proveedor o rubro"
                aria-label="Buscar órdenes"
              />
              <div className="oc-toolbar__end">
                {authorizable.length > 1 ? (
                  <button type="button" className="btn ghost btn-sm oc-bulk" disabled={busy === 'all'} onClick={authorizeAll}>
                    {busy === 'all' ? 'Autorizando…' : `Autorizar las ${authorizable.length}`}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={`btn-quiet oc-all ${current === 'all' ? 'is-on' : ''}`}
                  aria-pressed={current === 'all'}
                  onClick={() => pickSection(current === 'all' ? (stats.auth.count ? 'auth' : 'pay') : 'all')}
                >
                  Ver todas <span className="count">{stats.all.count}</span>
                </button>
              </div>
            </div>

            {chips.length > 1 ? <PoStateChips chips={chips} value={stateFilter} onChange={setStateFilter} /> : null}

            <div className="dtable-wrap oc-wrap">
              <table className="dtable oc-table dtable--cards">
                <thead>
                  <tr>
                    <th>Evento y proveedor</th>
                    <th className="num">Total</th>
                    <th className="oc-hide-sm oc-col-wait">Días en espera</th>
                    {showState ? <th>Estado</th> : null}
                    <th className="col-act">
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => (
                    <Fragment key={g.eventId}>
                      <tr className="grp-row">
                        <td className="grp-row__cell">
                          <div className="grp-row__in">
                            <Link
                              className="grp-row__name oc-event"
                              href={`/events/${g.eventId}?tab=ocs${g.rows.length === 1 ? `&po=${g.rows[0].id}` : ''}`}
                            >
                              {g.eventName}
                            </Link>
                            {g.rows.length > 1 ? <span className="grp-row__meta">{plural(g.rows.length)}</span> : null}
                          </div>
                        </td>
                        <td className="num oc-grp-sum">
                          {g.rows.length > 1 ? (
                            <>
                              <span className="sr-only">Suma del evento: </span>
                              {mxn(g.sum)}
                            </>
                          ) : null}
                        </td>
                        <td colSpan={cols - 2} className="oc-grp-rest" aria-hidden />
                      </tr>
                      {g.rows.map((row) => {
                        const open = openId === row.id;
                        const state = poStateView(row);
                        const pill = poStatePill(state);
                        const waiting = poIsPending(row.status) || row.status === 'AUTHORIZED';
                        const late = waiting && row.ageDays > LATE_DAYS;
                        const detail = details[row.id];
                        const closedEvent = !!row.eventStatus && CLOSED_EVENT.has(row.eventStatus);
                        const act = action(row);
                        return (
                          <Fragment key={row.id}>
                            <tr className={`oc-row ${open ? 'is-open' : ''}`} onClick={() => toggle(row)}>
                              <td className="oc-cell-vendor">
                                <button
                                  type="button"
                                  className="oc-vendor"
                                  aria-expanded={open}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggle(row);
                                  }}
                                >
                                  <span className="oc-vendor__name" title={row.vendorName || undefined}>
                                    {row.vendorName || 'Sin proveedor'}
                                  </span>
                                  <span className="oc-vendor__sub">
                                    <span>{poRubroLabel(row.rubro)}</span>
                                    {waiting ? (
                                      <span className={`oc-vendor__age ${late ? 'is-late' : ''}`}>
                                        {row.ageDays === 0 ? 'pedida hoy' : `${days(row.ageDays)} en espera`}
                                      </span>
                                    ) : null}
                                  </span>
                                </button>
                              </td>
                              <td className="num t-money oc-amount">{mxn(row.amount)}</td>
                              <td className="oc-hide-sm oc-col-wait">
                                {waiting ? (
                                  late ? (
                                    <Pill tone="danger">{days(row.ageDays)}</Pill>
                                  ) : (
                                    <span className="oc-age">{days(row.ageDays)}</span>
                                  )
                                ) : (
                                  <span className="t-muted" aria-label="No aplica">
                                    —
                                  </span>
                                )}
                              </td>
                              {showState ? (
                                <td className="oc-cell-state" title={state.hint || undefined}>
                                  <Pill tone={pill.tone}>{pill.label}</Pill>
                                </td>
                              ) : null}
                              <td className={`col-act ${act ? '' : 'card-empty'}`} onClick={(e) => e.stopPropagation()}>
                                <div className="oc-actions">{act}</div>
                              </td>
                            </tr>
                            {open ? (
                              <tr className="oc-detail-row">
                                <td className="dtable__detail" colSpan={cols}>
                                  {detail ? (
                                    <PoDetail
                                      po={detail}
                                      eventId={row.eventId}
                                      closed={closedEvent}
                                      onProofsChange={() => refreshRow(row)}
                                    >
                                      <button
                                        type="button"
                                        className="btn-quiet"
                                        disabled={busy === `pdf-${row.id}`}
                                        onClick={() => downloadPdf(detail, row)}
                                      >
                                        Descargar PDF
                                      </button>
                                      <Link className="btn-quiet" href={`/events/${row.eventId}?tab=ocs&po=${row.id}`}>
                                        Abrir en el evento
                                      </Link>
                                    </PoDetail>
                                  ) : detailError[row.id] ? (
                                    <ErrorState
                                      compact
                                      title="No pudimos abrir el detalle"
                                      detail={detailError[row.id]}
                                      onRetry={() => openDetail(row)}
                                    />
                                  ) : (
                                    <Skeleton shape="text" count={3} label="Cargando el detalle" />
                                  )}
                                </td>
                              </tr>
                            ) : null}
                          </Fragment>
                        );
                      })}
                    </Fragment>
                  ))}
                  {!visible.length ? (
                    <tr>
                      <td colSpan={cols} className="oc-empty-row">
                        {q.trim()
                          ? 'Nada coincide con la búsqueda.'
                          : stateFilter
                            ? 'Ninguna orden de esta sección está en ese estado.'
                            : EMPTY_SECTION[current]}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
      </div>

      {notice ? (
        <FlashMessage variant={notice.tone === 'error' ? 'error' : 'success'} onDismiss={() => setNotice(null)}>
          {notice.text}
        </FlashMessage>
      ) : null}

      {canCreate ? <NewOrderPicker open={picking} entity={entity} onClose={() => setPicking(false)} /> : null}
    </AppShell>
  );
}
