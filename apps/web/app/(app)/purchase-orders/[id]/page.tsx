'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { AppShell } from '@/components/app-shell/AppShell';
import { FlashMessage } from '@/components/ui/PageChrome';
import { Pill } from '@/components/ui/Lite';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { UploadButton } from '@/components/ui/UploadButton';
import { askConfirm } from '@/components/ui/AskDialog';
import { uploadPoProof } from '@/components/purchase-orders/PoProofsBlock';
import { PoDetail } from '@/components/events/EventPurchaseOrdersPanel';
import type { Po } from '@/components/events/event-detail.types';
import { ApiError, api, userMessage } from '@/lib/api';
import { mxn } from '@/lib/price-list';
import { payBlockedLabel, payDaysLabel, usePoWindow } from '@/lib/po-window';
import { safePoWindow } from '@/components/purchase-orders/PoWindowBanner';
import {
  isAdendum,
  poDateShort,
  poIsPending,
  poMethod,
  poNeedsProof,
  poPaymentLabel,
  poStatePill,
  poStateView,
  splitPoDescription,
} from '@/lib/po-payment';
import { groupAccount } from '@/components/events/EventAdendumPanel';
import { openGeneratedTab } from '@/lib/open-tab';
import { poRubroLabel } from '@/lib/po-rubro';
import { useUser } from '@/lib/user-context';
import { userHasPermission } from '@/lib/access-matrix';

/** `GET /purchase-orders/:id`: la orden con su evento. */
type PoFull = Po & {
  eventId: string;
  event?: { id: string; name: string; entity?: string; status?: string } | null;
};

/** `GET /purchase-orders/:id/history`. */
type HistoryRow = {
  id: string;
  action: string;
  at: string;
  user?: { id: string; fullName: string } | null;
  meta?: {
    from?: string;
    to?: string;
    amount?: number;
    amountBefore?: number;
    amountAfter?: number;
    paymentMethod?: string;
  };
};

const CLOSED_EVENT = new Set(['CLOSED', 'CANCELLED']);

const STATUS_WORD: Record<string, string> = {
  DRAFT: 'borrador',
  PENDING_AUTH: 'por autorizar',
  AUTHORIZED: 'autorizada',
  PAID: 'pagada',
  REJECTED: 'no autorizada',
  CANCELLED: 'cancelada',
};

/** Qué pasó, en una frase corta (el quién va aparte). */
function historyText(h: HistoryRow): string {
  const m = h.meta ?? {};
  switch (h.action) {
    case 'po.create':
      return m.amount != null ? `Pidió la orden por ${mxn(Number(m.amount))}` : 'Pidió la orden';
    case 'po.update':
      return m.amountBefore != null && m.amountAfter != null && m.amountBefore !== m.amountAfter
        ? `Editó la orden: ${mxn(Number(m.amountBefore))} → ${mxn(Number(m.amountAfter))}`
        : 'Editó la orden';
    case 'po.authorize':
      return 'Autorizó la orden';
    case 'po.pay':
      return m.paymentMethod ? `Registró el pago (${poPaymentLabel(m.paymentMethod).toLowerCase()})` : 'Registró el pago';
    case 'po.proof.add':
      return 'Subió un comprobante';
    case 'po.payment_method.cash_at_payment':
      return 'Cambió la forma de pago a efectivo al pagar';
    case 'po.status':
      return m.to ? `Cambió el estado a ${STATUS_WORD[m.to] || 'otro'}` : 'Cambió el estado';
    case 'po.export':
      return 'Exportó el formato';
    default:
      return 'Movimiento en la orden';
  }
}

function dateTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

type Notice = { text: string; tone: 'ok' | 'error' };

/**
 * Una orden de compra en su propia página (02-12-2026). Pedido de Adam: «le pico a una
 * orden de compra y no se ve solo esa orden… las notificaciones te llevan a todas las
 * órdenes, no a la específica». Aquí está todo de una: quién la pidió y a quién se paga,
 * partidas, comprobantes, el historial completo y la acción que toca. Cada aviso, el
 * buscador, Finanzas y Auditoría llegan aquí (`/purchase-orders/<id>`).
 */
export default function PurchaseOrderPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(String(params?.id ?? ''));
  const router = useRouter();
  const { user } = useUser();
  const roleKey = user?.roleKey || '';
  const perms = user?.permissions || [];
  const canAuthorize = userHasPermission(roleKey, perms, ['po.authorize', 'everything']);
  const canEdit = userHasPermission(roleKey, perms, ['po.edit', 'everything']);
  const canMarkPaid = userHasPermission(roleKey, perms, ['po.mark_paid', 'everything']);
  const win = safePoWindow(usePoWindow());
  const blocked = payBlockedLabel(win);

  const [po, setPo] = useState<PoFull | null>(null);
  const [siblings, setSiblings] = useState<Po[] | null>(null);
  /** En el teléfono «Datos» enseña tres renglones; el resto con «Ver todos los datos» (como «Mostrar más» de iOS). */
  const [allFacts, setAllFacts] = useState(false);
  const [history, setHistory] = useState<HistoryRow[] | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  async function load(quiet = false) {
    try {
      const one = await api<PoFull>(`/purchase-orders/${encodeURIComponent(id)}`);
      setPo(one);
      setLoadError(null);
      const eventId = one.eventId || one.event?.id;
      void Promise.all([
        eventId
          ? api<Po[]>(`/purchase-orders/event/${eventId}`)
              .then((list) => setSiblings(Array.isArray(list) ? list : []))
              .catch(() => setSiblings((cur) => cur ?? []))
          : null,
        api<HistoryRow[]>(`/purchase-orders/${encodeURIComponent(id)}/history`)
          .then((rows) => setHistory(Array.isArray(rows) ? rows : []))
          .catch(() => setHistory((cur) => cur ?? [])),
      ]);
    } catch (e) {
      if (!quiet) setLoadError(e);
    }
  }

  useEffect(() => {
    setPo(null);
    setSiblings(null);
    setHistory(null);
    setLoadError(null);
    setNotice(null);
    if (id) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const eventId = po?.eventId || po?.event?.id || '';
  const eventName = po?.event?.name || 'Evento';
  const closed = !!po?.event?.status && CLOSED_EVENT.has(po.event.status);
  const vendor = po?.vendorName?.trim() || 'Sin proveedor';
  const amount = Number(po?.amount || 0);
  const adendum = !!po && isAdendum(po);
  const thing = adendum ? 'el addendum' : 'la orden';

  /** Las otras órdenes del mismo evento, en el orden del evento, para saltar entre ellas. */
  const nav = useMemo(() => {
    const list = (siblings ?? []).filter((o) => isAdendum(o) === adendum);
    const i = list.findIndex((o) => o.id === id);
    return {
      others: list.filter((o) => o.id !== id),
      prev: i > 0 ? list[i - 1] : null,
      next: i >= 0 && i < list.length - 1 ? list[i + 1] : null,
      index: i,
      total: list.length,
    };
  }, [siblings, id, adendum]);

  // ← y → (o j y k, como en Linear) saltan a la orden anterior o siguiente del evento.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName || '')) return;
      // Con una hoja o diálogo a la vista, las flechas son suyas.
      const layers = document.querySelectorAll('dialog[open], [role="dialog"], [aria-modal="true"]');
      if (Array.from(layers).some((l) => l.getClientRects().length > 0)) return;
      const to = e.key === 'ArrowLeft' || e.key === 'k' ? nav.prev : e.key === 'ArrowRight' || e.key === 'j' ? nav.next : null;
      if (!to) return;
      e.preventDefault();
      router.push(`/purchase-orders/${to.id}`);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nav, router]);

  async function setStatus(status: 'AUTHORIZED' | 'PAID' | 'REJECTED') {
    if (!po) return;
    if (status === 'REJECTED') {
      const ok = await askConfirm({
        title: adendum ? `¿No autorizar el addendum de ${vendor}?` : `¿Marcar como no autorizada la orden de ${vendor}?`,
        body: 'Quien la pidió recibe el aviso para corregirla.',
        confirmLabel: 'No autorizar',
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(status);
    setNotice(null);
    try {
      await api(`/purchase-orders/${po.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      const payDays = payDaysLabel(win);
      setNotice({
        tone: 'ok',
        text:
          status === 'PAID'
            ? `Registraste el pago de ${vendor} por ${mxn(amount)}.`
            : status === 'AUTHORIZED'
              ? `Autorizaste ${thing} de ${vendor}${payDays ? `; se paga ${payDays}` : ''}.`
              : adendum
                ? `No autorizaste el addendum de ${vendor}.`
                : `Marcaste como no autorizada la orden de ${vendor}.`,
      });
      await load(true);
    } catch (e) {
      setNotice({
        tone: 'error',
        text: userMessage(e, status === 'PAID' ? 'registrar el pago' : status === 'AUTHORIZED' ? 'autorizar la orden' : 'marcar la orden como no autorizada'),
      });
    } finally {
      setBusy(null);
    }
  }

  async function uploadProof(file: File) {
    if (!po) return;
    setNotice(null);
    try {
      await uploadPoProof({ poId: po.id, eventId, amount, file });
      setNotice({
        tone: 'ok',
        text: blocked
          ? `Subiste el comprobante. Se marca pagada en día de cobro (${blocked.replace(/^Cobro /, '')}).`
          : 'Subiste el comprobante. Ya puedes marcarla pagada.',
      });
      await load(true);
    } catch (e) {
      setNotice({ tone: 'error', text: userMessage(e, 'subir el comprobante') });
    }
  }

  async function downloadPdf() {
    if (!po) return;
    setBusy('pdf');
    try {
      await openGeneratedTab(
        async () =>
          (await api<{ url: string }>(`/purchase-orders/${po.id}/export`, { method: 'POST', body: JSON.stringify({}) })).url,
      );
    } catch (e) {
      setNotice({ tone: 'error', text: userMessage(e, 'descargar el PDF') });
    } finally {
      setBusy(null);
    }
  }

  /** La acción que toca ahora, una sola en relleno; lo demás en contorno. */
  function primary() {
    if (!po || closed) return null;
    if (poIsPending(po.status) && canAuthorize) {
      return (
        <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => setStatus('AUTHORIZED')}>
          {busy === 'AUTHORIZED' ? 'Autorizando…' : 'Autorizar'}
        </button>
      );
    }
    if (po.status === 'AUTHORIZED' && canMarkPaid) {
      const method = poMethod(po);
      if (poNeedsProof(method) && !po.proofs?.length) {
        return (
          <UploadButton accept=".pdf,image/*" size="sm" onPick={([f]) => uploadProof(f)}>
            Subir comprobante
          </UploadButton>
        );
      }
      if (blocked) {
        return (
          <span className="ocd-wait" title="Los pagos se registran solo en días de cobro">
            {blocked}
          </span>
        );
      }
      return (
        <button type="button" className="btn btn-sm" disabled={!!busy} onClick={() => setStatus('PAID')}>
          {busy === 'PAID' ? 'Guardando…' : 'Marcar pagada'}
        </button>
      );
    }
    return null;
  }

  const backTo = { href: '/purchase-orders', label: 'Órdenes' /* corto, como el botón de regreso de iOS: el largo llegaba a la lupa en el teléfono */ };

  if (!po) {
    const notFound = loadError instanceof ApiError && (loadError.status === 404 || loadError.status === 403);
    return (
      <AppShell title="Orden de compra" backTo={backTo}>
        <div className="sx-stack page-workspace ocd">
          {loadError ? (
            <ErrorState
              title={notFound ? 'No encontramos esta orden' : 'No pudimos abrir la orden'}
              error={loadError}
              detail={notFound ? 'Puede que la hayan eliminado o que no esté a tu alcance.' : undefined}
              onRetry={notFound ? undefined : () => load()}
            >
              <Link className="btn ghost btn-sm" href="/purchase-orders">
                Ver todas las órdenes
              </Link>
            </ErrorState>
          ) : (
            <>
              <Skeleton shape="text" count={2} label="Cargando la orden" />
              <Skeleton shape="table" label="Cargando partidas" />
            </>
          )}
        </div>
      </AppShell>
    );
  }

  const state = poStateView(po);
  const pill = poStatePill(state);
  const { paymentOther } = splitPoDescription(po.description);
  const method = poMethod(po);
  const account = adendum ? po.adendumAccount : po.payAccount;
  const act = primary();
  const uploadIsPrimary =
    !closed && po.status === 'AUTHORIZED' && canMarkPaid && poNeedsProof(method) && !po.proofs?.length;
  const askerChat = po.createdById && po.createdById !== user?.id ? `/chat?with=dm:${encodeURIComponent(po.createdById)}` : null;

  return (
    <AppShell title={`${adendum ? 'Addendum' : 'OC'} · ${vendor}`} backTo={backTo}>
      <div className="sx-stack page-workspace ocd">
        <header className="ocd-head">
          <p className="ocd-crumbs">
            <span>{adendum ? 'Addendum' : 'Orden de compra'}</span>
            <span aria-hidden>·</span>
            <Link href={`/events/${eventId}`}>{eventName}</Link>
          </p>
          <div className="ocd-head__row">
            <div className="ocd-head__copy">
              <h1 className="ocd-title">{vendor}</h1>
              <p className="ocd-sub">
                <Pill tone={pill.tone}>{pill.label}</Pill>
                {adendum ? null : <span>{poRubroLabel(po.rubro)}</span>}
                {po.createdAt ? <span>{adendum ? 'Pedido' : 'Pedida'} {poDateShort(po.createdAt)}</span> : null}
                {closed ? <span>Evento cerrado</span> : null}
              </p>
            </div>
            <div className="ocd-amount">
              <span className="ocd-amount__label">Total</span>
              <strong className="t-money">{mxn(amount)}</strong>
            </div>
          </div>
          <div className="ocd-actions">
            {act}
            {poIsPending(po.status) && canAuthorize && !closed ? (
              <button type="button" className="btn ghost btn-sm" disabled={!!busy} onClick={() => setStatus('REJECTED')}>
                {busy === 'REJECTED' ? 'Guardando…' : 'No autorizar'}
              </button>
            ) : null}
            <button type="button" className="btn ghost btn-sm" disabled={busy === 'pdf'} onClick={downloadPdf}>
              {busy === 'pdf' ? 'Generando…' : adendum ? 'Ver carta en PDF' : 'Descargar PDF'}
            </button>
            <Link className="btn ghost btn-sm" href={
                adendum
                  ? `/events/${eventId}?tab=adendum${!closed && canEdit && poIsPending(po.status) ? `&po=${po.id}&editar=1` : ''}`
                  : `/events/${eventId}?tab=ocs&po=${po.id}`
              }>
              {closed || !canEdit || !poIsPending(po.status) ? 'Ver en el evento' : 'Editar en el evento'}
            </Link>
            {askerChat ? (
              <Link className="btn ghost btn-sm" href={askerChat}>
                Escribir a {po.createdBy?.fullName?.split(' ')[0] || 'quien la pidió'}
              </Link>
            ) : null}
            {nav.total > 1 ? (
              <span className="ocd-step" aria-label="Otras órdenes del evento">
                <Link
                  className={`icon-btn ocd-step__btn ${nav.prev ? '' : 'is-off'}`}
                  href={nav.prev ? `/purchase-orders/${nav.prev.id}` : '#'}
                  aria-disabled={!nav.prev}
                  tabIndex={nav.prev ? undefined : -1}
                  aria-label="Orden anterior del evento"
                  title="Orden anterior (←)"
                >
                  ‹
                </Link>
                <span className="ocd-step__n">
                  {nav.index + 1} de {nav.total}
                </span>
                <Link
                  className={`icon-btn ocd-step__btn ${nav.next ? '' : 'is-off'}`}
                  href={nav.next ? `/purchase-orders/${nav.next.id}` : '#'}
                  aria-disabled={!nav.next}
                  tabIndex={nav.next ? undefined : -1}
                  aria-label="Orden siguiente del evento"
                  title="Orden siguiente (→)"
                >
                  ›
                </Link>
              </span>
            ) : null}
          </div>
        </header>

        {notice ? (
          <FlashMessage variant={notice.tone === 'error' ? 'error' : 'success'} onDismiss={() => setNotice(null)}>
            {notice.text}
          </FlashMessage>
        ) : null}

        <div className="ocd-grid">
          <section className="surface ocd-card ocd-main" aria-label="Partidas y comprobantes">
            <h2 className="ocd-card__title">Detalle</h2>
            <PoDetail
              po={po}
              eventId={eventId}
              closed={closed}
              hideTrail
              hideProofUpload={uploadIsPrimary}
              onProofsChange={() => load(true)} />
          </section>

          <aside className="ocd-side">
            <section className="surface ocd-card" aria-label="Datos de la orden">
              <h2 className="ocd-card__title">Datos</h2>
              <dl className={`ocd-facts${allFacts ? ' is-all' : ''}`} id="ocd-facts">
                <div>
                  <dt>{adendum ? 'Persona' : 'Se le paga a'}</dt>
                  <dd>{vendor}</dd>
                </div>
                {adendum ? null : (
                  <div>
                    <dt>Rubro</dt>
                    <dd>{poRubroLabel(po.rubro)}</dd>
                  </div>
                )}
                <div>
                  <dt>Evento</dt>
                  <dd>
                    <Link className="op-link" href={`/events/${eventId}`}>
                      {eventName}
                    </Link>
                  </dd>
                </div>
                <div>
                  <dt>Forma de pago</dt>
                  <dd>{poPaymentLabel(method, paymentOther)}</dd>
                </div>
                {account ? (
                  <div>
                    <dt>{method === 'TRANSFERENCIA' ? 'CLABE' : 'Cuenta'}</dt>
                    <dd>
                      {groupAccount(account)}
                      {po.payBank ? <span className="ocd-facts__when">{po.payBank}</span> : null}
                    </dd>
                  </div>
                ) : null}
                {po.signature ? (
                  <div>
                    <dt>Firmó de entregado</dt>
                    <dd>
                      {po.signature.signerName}
                      <span className="ocd-facts__when">{poDateShort(po.signature.signedAt)}</span>
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt>Pidió</dt>
                  <dd>
                    {po.createdBy?.fullName || '—'}
                    {po.createdAt ? <span className="ocd-facts__when">{poDateShort(po.createdAt)}</span> : null}
                  </dd>
                </div>
                <div>
                  <dt>Autorizó</dt>
                  <dd>
                    {po.authorizedBy?.fullName || '—'}
                    {po.authorizedAt ? <span className="ocd-facts__when">{poDateShort(po.authorizedAt)}</span> : null}
                  </dd>
                </div>
                <div>
                  <dt>Pagada</dt>
                  <dd>{po.paidAt ? poDateShort(po.paidAt) : '—'}</dd>
                </div>
                <div>
                  <dt>Comprobantes</dt>
                  <dd>{poNeedsProof(method) ? po.proofs?.length || 0 : 'No aplica (efectivo)'}</dd>
                </div>
              </dl>
              {allFacts ? null : (
                <button
                  type="button"
                  className="btn-quiet ocd-facts__more"
                  aria-controls="ocd-facts"
                  aria-expanded={false}
                  onClick={() => setAllFacts(true)}
                >
                  Ver todos los datos
                </button>
              )}
            </section>

            <section className="surface ocd-card" aria-label="Historial">
              <h2 className="ocd-card__title">Historial</h2>
              {history === null ? (
                <Skeleton shape="text" count={3} label="Cargando historial" />
              ) : history.length ? (
                <ol className="ocd-log">
                  {history.map((h) => (
                    <li key={h.id}>
                      <span className="ocd-log__what">{historyText(h)}</span>
                      <span className="ocd-log__who">
                        {h.user?.fullName || 'Sistema'} · <time dateTime={h.at}>{dateTime(h.at)}</time>
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="ocd-empty">Sin movimientos registrados todavía.</p>
              )}
            </section>

            {nav.others.length ? (
              <section className="surface ocd-card" aria-label={adendum ? 'Otros addendums del evento' : 'Otras órdenes del evento'}>
                <h2 className="ocd-card__title">{adendum ? 'Otros addendums de' : 'Otras órdenes de'} {eventName}</h2>
                <ul className="ocd-others">
                  {nav.others.map((o) => {
                    const p = poStatePill(poStateView(o));
                    return (
                      <li key={o.id} data-href={`/purchase-orders/${o.id}`}>
                        <Link href={`/purchase-orders/${o.id}`} className="ocd-others__name">
                          {o.vendorName?.trim() || 'Sin proveedor'}
                        </Link>
                        <span className="ocd-others__meta">{adendum ? poPaymentLabel(poMethod(o)) : poRubroLabel(o.rubro)}</span>
                        <span className="ocd-others__amt t-money">{mxn(Number(o.amount || 0))}</span>
                        <Pill tone={p.tone}>{p.label}</Pill>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
