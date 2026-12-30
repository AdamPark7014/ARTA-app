'use client';

import { askConfirm } from '@/components/ui/AskDialog';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Fragment,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, userMessage } from '@/lib/api';
import { openGeneratedTab } from '@/lib/open-tab';
import { clearDraft, poHandoffKey, readDraft } from '@/lib/draft-store';
import { EmptyLite, Pill, quietTone, SectionHead, Seg } from '@/components/ui/Lite';
import { FigureStrip } from '@/components/ui/FigureStrip';
import { UploadButton } from '@/components/ui/UploadButton';
import { TaskMenu, type TaskMenuItem } from '@/components/tasks/TaskMenu';
import { PayDaysNote } from '@/components/purchase-orders/PoWindowBanner';
import { PoStateChips } from '@/components/purchase-orders/PoStateChips';
import { PoProofsBlock, uploadPoProof } from '@/components/purchase-orders/PoProofsBlock';
import type { EventPanelProps, Po } from '@/components/events/event-detail.types';
import { draftFromPo, draftPayload, draftTotal, emptyDraft, PoForm, type PoDraft } from '@/components/events/PoForm';
import { groupAccount } from '@/components/events/EventAdendumPanel';
import { mxn } from '@/lib/price-list';
import { payBlockedLabel, payDaysLabel, usePoWindow } from '@/lib/po-window';
import {
  PO_PAYEE_LABELS,
  isAdendum,
  poDateShort,
  poInSection,
  poIsPending,
  poLineTotal,
  poMethod,
  poNeedsProof,
  poPaymentLabel,
  poQtyLabel,
  poSavedTotals,
  poSectionOf,
  poSectionOptions,
  poSectionStats,
  poStateChips,
  poStatePill,
  poStateView,
  type PoStateKey,
  splitPoDescription,
  type PoSection,
} from '@/lib/po-payment';
import { poRubroLabel } from '@/lib/po-rubro';
import { moneyKpi } from '@/lib/format';

/**
 * Órdenes de compra del evento (revisión 11-09-2026).
 *
 * Una lista por secciones —por autorizar, por pagar, pagadas, todas— y la
 * solicitud de pago firmada (`PoForm`). El panel es autónomo: guarda por su
 * cuenta, avisa con `flash` y pide recargar con `onChanged`.
 */

/**
 * Rubro legible. El catálogo ya trae su etiqueta; un rubro escrito a mano o guardado sin acento
 * («produccion») se muestra con mayúscula y acento, nunca como sale de la base.
 */
const RUBRO_FIX: Record<string, string> = {
  produccion: 'Producción',
  'producción': 'Producción',
  logistica: 'Logística',
  musicos: 'Músicos',
  tecnico: 'Técnico',
  promocion: 'Promoción',
  difusion: 'Difusión',
  iluminacion: 'Iluminación',
  escenografia: 'Escenografía',
  seguridad: 'Seguridad',
  staff: 'Staff',
};

function rubroText(rubro?: string | null): string {
  const label = poRubroLabel(rubro);
  const key = label.trim().toLowerCase();
  if (RUBRO_FIX[key]) return RUBRO_FIX[key];
  return label ? label.charAt(0).toLocaleUpperCase('es-MX') + label.slice(1) : 'Sin rubro';
}

/**
 * «Autorizada · sin comprobante»: en el teléfono, junto al botón que ya nombra lo que falta
 * («Comprobante»), basta la primera parte; el resto queda para lector y escritorio.
 */
function pillText(label: string): ReactNode {
  const at = label.indexOf(' · ');
  if (at < 0) return label;
  return (
    <>
      {label.slice(0, at)}
      <span className="oc-pill__rest">{label.slice(at)}</span>
    </>
  );
}

/** Rechazada o cancelada no está vencida: píldora neutra (el rojo es solo para lo vencido). */
function stateTone(key: string, tone: string) {
  return key === 'rejected' || key === 'cancelled' ? 'quiet' : tone;
}

/* ── Detalle de una orden (lo comparte la torre de OC) ──────────────────── */

export function PoDetail({
  po,
  eventId,
  closed,
  onProofsChange,
  hideTrail = false,
  hideProofUpload = false,
  children,
}: {
  po: Po;
  eventId: string;
  closed: boolean;
  onProofsChange: () => void | Promise<void>;
  /** La página propia de la orden ya enseña quién, cuándo y cómo se paga en «Datos». */
  hideTrail?: boolean;
  /** La acción «Subir comprobante» ya está arriba como la acción de la página: no se repite abajo. */
  hideProofUpload?: boolean;
  /** Acciones secundarias al pie (Rechazar, PDF…). */
  children?: ReactNode;
}) {
  const { description, paymentOther } = splitPoDescription(po.description);
  const method = poMethod(po);
  const adendum = isAdendum(po);
  const account = adendum ? po.adendumAccount : po.payAccount;
  const needsProof = poNeedsProof(method);
  const hasProof = !!po.proofs?.length;
  const lines = po.lines ?? [];
  const t = poSavedTotals(po);
  const payee = po.payeeType === 'OTRO' ? 'OTRO' : 'PROVEEDOR';

  const trail = [
    po.createdBy?.fullName
      ? `Solicitó ${po.createdBy.fullName}${po.createdAt ? `, ${poDateShort(po.createdAt)}` : ''}`
      : po.createdAt
        ? `Solicitada ${poDateShort(po.createdAt)}`
        : '',
    po.authorizedBy?.fullName
      ? `Autorizó ${po.authorizedBy.fullName}${po.authorizedAt ? `, ${poDateShort(po.authorizedAt)}` : ''}`
      : '',
    po.paidAt ? `Pagada ${poDateShort(po.paidAt)}` : '',
    po.signature ? `Firmó de entregado ${po.signature.signerName}, ${poDateShort(po.signature.signedAt)}` : '',
    `Se paga a ${PO_PAYEE_LABELS[payee].toLowerCase()}, ${poPaymentLabel(method, paymentOther).toLowerCase()}${needsProof ? '' : ', sin comprobante'}`,
  ].filter(Boolean);

  const showProofs = needsProof && (po.status === 'AUTHORIZED' || po.status === 'PAID' || hasProof);
  const state = poStateView(po);

  return (
    <div className="oc-detail">
      {state.hint ? (
        <p className={`oc-next ${state.missing ? 'is-missing' : ''}`}>
          <span className="oc-next__label">{state.label}</span>
          <span>{state.hint}</span>
        </p>
      ) : null}
      {lines.length ? (
        <table className="oc-mini">
          <thead>
            <tr>
              <th className="num">Cant.</th>
              <th>Descripción</th>
              <th className="num">Precio</th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const price = Number(l.unitPrice);
              const lt = poLineTotal(l);
              return (
                <tr key={l.id || i}>
                  <td className="num">{poQtyLabel(l.qty) || '—'}</td>
                  <td>
                    <span className="oc-mini__concept">{l.concept}</span>
                    {Number.isFinite(price) && price > 0 ? (
                      <span className="oc-mini__each">
                        {poQtyLabel(l.qty) || '1'} × {mxn(price)}
                      </span>
                    ) : null}
                  </td>
                  <td className="num">{Number.isFinite(price) && price > 0 ? mxn(price) : '—'}</td>
                  <td className="num">{lt !== null && lt > 0 ? mxn(lt) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            {po.withIva ? (
              <>
                <tr>
                  <td colSpan={3}>Subtotal</td>
                  <td className="num">{mxn(t.subtotal)}</td>
                </tr>
                <tr>
                  <td colSpan={3}>IVA 16 %</td>
                  <td className="num">{mxn(t.iva)}</td>
                </tr>
              </>
            ) : null}
            <tr className="is-total">
              <td colSpan={3}>Total</td>
              <td className="num">{mxn(t.total)}</td>
            </tr>
          </tfoot>
        </table>
      ) : null}

      {description ? (
        <p className="oc-notes">
          <span>Observaciones</span>
          {description}
        </p>
      ) : null}

      {adendum || account || po.payBank ? (
        <dl className="ev-facts oc-adendum-facts">
          {adendum ? (
            <div>
              <dt>Persona</dt>
              <dd>{po.adendumPerson || '—'}</dd>
            </div>
          ) : null}
          <div>
            <dt>Forma de pago</dt>
            <dd>{poPaymentLabel(method, paymentOther)}</dd>
          </div>
          {account ? (
            <div>
              <dt>{method === 'TRANSFERENCIA' ? 'CLABE' : 'Cuenta'}</dt>
              <dd className="oc-account">{groupAccount(account)}</dd>
            </div>
          ) : null}
          {po.payBank ? (
            <div>
              <dt>Banco</dt>
              <dd>{po.payBank}</dd>
            </div>
          ) : null}
          {po.payReference ? (
            <div>
              <dt>Concepto de la transferencia</dt>
              <dd>{po.payReference}</dd>
            </div>
          ) : null}
          {po.adendumFileUrl ? (
            <div>
              <dt>Carátula o carta</dt>
              <dd>
                <a href={po.adendumFileUrl} target="_blank" rel="noreferrer">
                  {po.adendumFileName || 'Ver archivo'}
                </a>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {po.signature?.imageDataUrl ? (
        <figure className="po-signed">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={po.signature.imageDataUrl} alt={`Firma de ${po.signature.signerName}`} />
          <figcaption>
            Entregado, {po.signature.signerName}, {poDateShort(po.signature.signedAt)}
          </figcaption>
        </figure>
      ) : null}

      {hideTrail ? null : (
      <p className="oc-trail">
        {trail.map((f, i) => (
          <span key={i}>{f}</span>
        ))}
      </p>
      )}

      {showProofs ? (
        <PoProofsBlock
          poId={po.id}
          eventId={eventId}
          poAmount={Number(po.amount)}
          proofs={po.proofs}
          canUpload={!closed && po.status === 'AUTHORIZED' && !hideProofUpload}
          required={po.status === 'AUTHORIZED'}
          onChange={onProofsChange}
        />
      ) : null}

      {children ? <div className="oc-detail__foot">{children}</div> : null}
    </div>
  );
}

/* ── Panel ───────────────────────────────────────────────────────────────── */

const EMPTY_SECTION: Record<PoSection, string> = {
  auth: 'Nada por autorizar.',
  pay: 'Nada por pagar.',
  paid: 'Aún no hay órdenes pagadas.',
  all: 'Sin órdenes.',
};

export function EventPurchaseOrdersPanel({
  event,
  closed,
  canCreate,
  canAuthorize,
  canMarkPaid,
  currentUserName,
  onChanged,
  flash,
}: EventPanelProps & {
  canCreate: boolean;
  canAuthorize: boolean;
  canMarkPaid: boolean;
  currentUserName: string;
}) {
  const orders = useMemo(
    () =>
      // Los addendums tienen su propio apartado (Adam, 30-12-2026).
      (event.purchaseOrders ?? [])
        .filter((po) => !isAdendum(po))
        .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')),
    [event.purchaseOrders],
  );
  const stats = useMemo(() => poSectionStats(orders), [orders]);
  const win = usePoWindow();
  const blocked = payBlockedLabel(win);
  const editable = canCreate && !closed;

  // Abre en lo que toca hacer: autorizar, luego pagar; «Todas» solo si no hay nada pendiente.
  const [section, setSection] = useState<PoSection>(() =>
    stats.auth.count > 0 ? 'auth' : stats.pay.count > 0 ? 'pay' : 'all',
  );
  // Desde Campaña: «Crear OC» deja las partidas listas y abre el formulario.
  type Handoff = NonNullable<Parameters<typeof emptyDraft>[0]>;
  const [handoff] = useState<Handoff | null>(() =>
    editable ? readDraft<Handoff>(poHandoffKey(event.id)) : null,
  );
  // `?nueva=1` (el selector de evento de la torre) abre solo el formulario de la orden nueva (flujos-11).
  const searchParams = useSearchParams();
  const [creating, setCreating] = useState(() => !!handoff || (editable && searchParams?.get('nueva') === '1'));
  useEffect(() => {
    clearDraft(poHandoffKey(event.id));
  }, [event.id]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  /** 'create' · id de la orden · `pdf-<id>` */
  const [busy, setBusy] = useState<string | null>(null);

  /** Chip de estado preciso; se quita al cambiar de sección. */
  const [stateFilter, setStateFilter] = useState<PoStateKey | null>(null);

  // El aviso de una OC (`?po=`) la abre aquí, a la vista, sin filtros que la escondan.
  const focusPo = searchParams?.get('po') ?? null;
  const router = useRouter();
  // Las ligas viejas de un addendum apuntaban aquí: su página lo enseña completo.
  const strayAdendum = !!focusPo && (event.purchaseOrders ?? []).some((o) => o.id === focusPo && isAdendum(o));
  useEffect(() => {
    if (strayAdendum && searchParams?.get('tab') === 'ocs') router.replace(`/purchase-orders/${focusPo}`);
  }, [strayAdendum, focusPo, router, searchParams]);
  useEffect(() => {
    if (!focusPo || !orders.some((o) => o.id === focusPo)) return;
    setSection('all');
    setStateFilter(null);
    setCreating(false);
    setEditingId(null);
    setOpenId(focusPo);
    const t = window.setTimeout(
      () => document.getElementById(`po-${focusPo}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
      80,
    );
    return () => window.clearTimeout(t);
  }, [focusPo, orders]);
  const inSection = orders.filter((po) => poInSection(po.status, section));
  // En «Todas» la lista va agrupada por sección: una segunda tira de chips repetiría el segmentado.
  const chips = section === 'all' ? [] : poStateChips(inSection.map((po) => poStateView(po)));
  const visible = inSection.filter((po) => !stateFilter || poStateView(po).key === stateFilter);
  const groups: Array<{ key: string; label: string; list: Po[] }> =
    section === 'all'
      ? [
          { key: 'auth', label: 'Por autorizar', list: visible.filter((po) => poSectionOf(po.status) === 'auth') },
          { key: 'pay', label: 'Por pagar', list: visible.filter((po) => poSectionOf(po.status) === 'pay') },
          { key: 'paid', label: 'Pagadas', list: visible.filter((po) => poSectionOf(po.status) === 'paid') },
          { key: 'closed', label: 'No autorizadas', list: visible.filter((po) => poSectionOf(po.status) === null) },
        ].filter((g) => g.list.length)
      : [{ key: section, label: '', list: visible }];
  const editingPo = editingId ? orders.find((o) => o.id === editingId && poIsPending(o.status)) ?? null : null;

  /** Por pagar = autorizadas sin pagar (lo mismo que en Finanzas); a cuántas les falta el comprobante. */
  const payNoProof = orders.filter(
    (po) => po.status === 'AUTHORIZED' && poNeedsProof(poMethod(po)) && !po.proofs?.length,
  ).length;

  async function run(
    key: string,
    work: () => Promise<unknown>,
    ok: string,
    action: string,
    next?: { label: string; href: string },
  ) {
    setBusy(key);
    try {
      await work();
    } catch (e) {
      flash(userMessage(e, action), 'error');
      setBusy(null);
      return false;
    }
    flash(ok, 'success', next);
    try {
      await onChanged();
    } finally {
      setBusy(null);
    }
    return true;
  }

  function openCreate() {
    setCreating(true);
    setEditingId(null);
  }

  function toggle(id: string) {
    setOpenId((cur) => (cur === id ? null : id));
  }

  function startEdit(po: Po) {
    setCreating(false);
    setEditingId(po.id);
  }

  async function createPo(d: PoDraft) {
    const p = draftPayload(d);
    const total = draftTotal(d);
    const ok = await run(
      'create',
      () =>
        api('/purchase-orders', {
          method: 'POST',
          body: JSON.stringify({
            eventId: event.id,
            ...p,
            vendorName: p.vendorName || undefined,
            description: p.description || undefined,
          }),
        }),
      `Orden de ${p.vendorName} por ${mxn(total)} enviada a autorizar. Dirección ya tiene el aviso.`,
      'crear la orden',
    );
    if (ok) {
      setCreating(false);
      setSection('auth');
      setStateFilter(null);
    }
  }

  async function saveEdit(po: Po, d: PoDraft) {
    const ok = await run(
      po.id,
      () => api(`/purchase-orders/${po.id}`, { method: 'PATCH', body: JSON.stringify(draftPayload(d, draftFromPo(po))) }),
      `Orden de ${d.vendorName.trim() || 'este proveedor'} actualizada`,
      'guardar la orden',
    );
    if (ok) setEditingId(null);
  }

  /** Cada aviso dice qué pasó con qué orden y qué sigue, como en la torre (flujos-12, flujos-14). */
  function setStatus(po: Po, status: 'AUTHORIZED' | 'PAID' | 'REJECTED') {
    const who = po.vendorName || 'este proveedor';
    const payDays = payDaysLabel(win);
    const asker = po.createdBy?.fullName?.split(' ')[0] || 'quien la pidió';
    const ok = {
      AUTHORIZED: `Autorizaste la orden de ${who}. Ya está en «Por pagar»${payDays ? `; se paga ${payDays}` : ''}.`,
      PAID: `Registraste el pago de ${who} por ${mxn(Number(po.amount || 0))}. Ya está en «Pagadas».`,
      REJECTED: `Orden no autorizada: queda registrada así. Dile a ${asker} qué cambiar.`,
    }[status];
    const next =
      status === 'REJECTED' && po.createdById
        ? { label: 'Escribirle', href: `/chat?with=dm:${encodeURIComponent(po.createdById)}` }
        : undefined;
    return run(
      po.id,
      () => api(`/purchase-orders/${po.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
      ok,
      'cambiar el estado de la orden',
      next,
    );
  }

  /** El comprobante se sube desde la fila; de paso se abre el detalle para ver qué falta (formularios-30). */
  async function uploadProof(po: Po, file: File) {
    await run(
      po.id,
      () => uploadPoProof({ poId: po.id, eventId: event.id, amount: Number(po.amount || 0), file }),
      `Comprobante de ${po.vendorName || 'la orden'} subido. Ya se puede marcar como pagada.`,
      'subir el comprobante',
    );
  }

  async function rejectPo(po: Po) {
    if (!(await askConfirm({ title: `¿Marcar como no autorizada la orden de ${po.vendorName || 'este proveedor'}?`, confirmLabel: 'No autorizar', danger: true }))) return;
    await setStatus(po, 'REJECTED');
  }

  async function removePo(po: Po) {
    if (!(await askConfirm({ title: `¿Eliminar la orden de ${po.vendorName || 'este proveedor'}?`, body: 'No se puede deshacer.', danger: true }))) {
      return;
    }
    const ok = await run(
      po.id,
      () => api(`/purchase-orders/${po.id}`, { method: 'DELETE' }),
      `Orden de ${po.vendorName || 'este proveedor'} eliminada`,
      'eliminar la orden',
    );
    if (ok && openId === po.id) setOpenId(null);
  }

  async function downloadPdf(po: Po) {
    setBusy(`pdf-${po.id}`);
    try {
      // Safari: la pestaña se abre dentro del clic, no después del await.
      await openGeneratedTab(
        async () =>
          (await api<{ url: string }>(`/purchase-orders/${po.id}/export`, { method: 'POST', body: JSON.stringify({}) }))
            .url,
      );
    } catch (e) {
      flash(userMessage(e, 'generar el PDF'), 'error');
    } finally {
      setBusy(null);
    }
  }

  /**
   * La acción que le toca a la orden, en contorno: el único relleno de la pantalla es «Nueva orden de
   * compra» (o «Autorizar» dentro del detalle abierto).
   */
  function primaryAction(po: Po): ReactNode {
    if (closed) return null;
    const rowBusy = busy === po.id;
    const who = po.vendorName || 'este proveedor';
    if (poIsPending(po.status) && canAuthorize) {
      return (
        <button
          type="button"
          className="btn ghost btn-sm"
          disabled={rowBusy}
          aria-label={`Autorizar la orden de ${who}`}
          onClick={() => setStatus(po, 'AUTHORIZED')}
        >
          Autorizar
        </button>
      );
    }
    if (po.status === 'AUTHORIZED' && canMarkPaid) {
      if (poNeedsProof(poMethod(po)) && !po.proofs?.length) {
        return (
          <span className="oc-upload" onClickCapture={() => setOpenId(po.id)}>
            <UploadButton
              size="sm"
              accept="image/*,application/pdf"
              busy={rowBusy}
              aria-label={`Subir comprobante de ${who}`}
              onPick={([file]) => uploadProof(po, file)}
            >
              Subir comprobante
            </UploadButton>
          </span>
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
        <button type="button" className="btn ghost btn-sm" disabled={rowBusy} onClick={() => setStatus(po, 'PAID')}>
          Marcar pagada
        </button>
      );
    }
    return null;
  }

  function menuOf(po: Po): TaskMenuItem[] {
    const items: TaskMenuItem[] = [{ label: 'Descargar PDF', onSelect: () => void downloadPdf(po) }];
    if (editable && poIsPending(po.status) && busy !== po.id) {
      items.push({ label: 'Editar', onSelect: () => startEdit(po) });
      items.push({ label: 'Eliminar', danger: true, onSelect: () => void removePo(po) });
    }
    return items;
  }

  function renderRow(po: Po): ReactNode {
    const open = openId === po.id;
    const pending = poIsPending(po.status);
    const state = poStateView(po);
    const pill = poStatePill(state);
    const method = poMethod(po);
    const { paymentOther } = splitPoDescription(po.description);
    const rowBusy = busy === po.id;
    // Un solo relleno por fila: si hay botón de acción, el estado va en contorno.
    const act = primaryAction(po);
    const tone = stateTone(state.key, act ? quietTone(pill.tone) : pill.tone);
    return (
      <Fragment key={po.id}>
        <tr id={`po-${po.id}`} className={`oc-row ${open ? 'is-open' : ''}`} onClick={() => toggle(po.id)}>
          <td className="oc-cell-vendor">
            <button
              type="button"
              className="oc-vendor"
              aria-expanded={open}
              onClick={(e) => {
                e.stopPropagation();
                toggle(po.id);
              }}
            >
              <span className="oc-vendor__name" title={po.vendorName || undefined}>
                {po.vendorName || 'Sin proveedor'}
              </span>
              <span className="oc-vendor__sub" title={`${rubroText(po.rubro)} · ${poDateShort(po.createdAt)}`}>
                {rubroText(po.rubro)}
                <span className="oc-vendor__when"> · {poDateShort(po.createdAt)}</span>
              </span>
            </button>
          </td>
          <td className="oc-hide-sm t-muted t-small">{poDateShort(po.createdAt)}</td>
          <td className="oc-hide-sm t-small">{poPaymentLabel(method, paymentOther)}</td>
          <td className="num t-money oc-amount">{mxn(Number(po.amount))}</td>
          <td className={`oc-cell-state ${act ? 'has-act' : ''}`} title={state.hint || undefined}>
            <Pill tone={tone}>{pillText(pill.label)}</Pill>
          </td>
          <td className="col-act" onClick={(e) => e.stopPropagation()}>
            <div className="oc-actions">
              {act}
              <TaskMenu label={`Más acciones de la orden de ${po.vendorName || 'este proveedor'}`} items={menuOf(po)} />
            </div>
          </td>
        </tr>
        {open ? (
          <tr className="oc-detail-row">
            <td className="dtable__detail" colSpan={6}>
              <PoDetail po={po} eventId={event.id} closed={closed} onProofsChange={onChanged}>
                {!closed && canAuthorize && pending ? (
                  <>
                    <button
                      type="button"
                      className="btn ghost oc-reject"
                      disabled={rowBusy}
                      onClick={() => rejectPo(po)}
                    >
                      No autorizar
                    </button>
                    <button type="button" className="btn" disabled={rowBusy} onClick={() => setStatus(po, 'AUTHORIZED')}>
                      Autorizar {mxn(Number(po.amount))}
                    </button>
                  </>
                ) : null}
                <Link className="btn-quiet oc-full" href={`/purchase-orders/${po.id}`}>
                  Ver orden completa
                </Link>
              </PoDetail>
            </td>
          </tr>
        ) : null}
      </Fragment>
    );
  }

  const newButton = (big: boolean) => (
    <button type="button" className={`${big ? 'btn' : 'btn btn-sm'} oc-new`} aria-label="Solicitar orden de compra" onClick={openCreate}>
      <span className="oc-new__long">Solicitar orden de compra</span>
      <span className="oc-new__short" aria-hidden>
        Solicitar OC
      </span>
    </button>
  );

  return (
    <div className="sx-stack oc-panel">
      <SectionHead title="Órdenes de compra" sub={<PayDaysNote state={win} />}>
        {/* Adam (12-12-2026): sin «Pedir anticipo» aparte; el anticipo se registra dentro de la orden. */}
        {editable && orders.length > 0 ? newButton(false) : null}
      </SectionHead>

      {creating && editable ? (
        <PoForm
          mode="create"
          initial={emptyDraft(handoff ?? {})}
          eventName={event.name}
          signerName={currentUserName}
          busy={busy === 'create'}
          onCancel={() => setCreating(false)}
          onSubmit={createPo}
        />
      ) : null}

      {editingPo && editable ? (
        <PoForm
          key={`edit-${editingPo.id}`}
          mode="edit"
          initial={draftFromPo(editingPo)}
          eventName={event.name}
          signerName={currentUserName}
          signedBefore={!!editingPo.signature}
          busy={busy === editingPo.id}
          onCancel={() => setEditingId(null)}
          onSubmit={(d) => saveEdit(editingPo, d)}
        />
      ) : null}

      {!orders.length ? (
        <div className="surface oc-empty">
          <EmptyLite
            icon="$"
            title="Sin órdenes de compra"
            text={editable ? 'Pide aquí lo que el evento necesita comprar; dirección la autoriza y luego se paga.' : 'Cuando alguien pida una, aparecerá aquí.'}
          >
            {editable ? newButton(true) : null}
          </EmptyLite>
        </div>
      ) : null}

      {orders.length ? (
        <>
          <FigureStrip
            label="Dinero de las órdenes del evento"
            items={[
              {
                label: 'Por pagar',
                value: moneyKpi(stats.pay.amount),
                sub: stats.pay.count
                  ? `${stats.pay.count} ${stats.pay.count === 1 ? 'autorizada' : 'autorizadas'} sin pagar${payNoProof ? ` · ${payNoProof} sin comprobante` : ''}`
                  : 'Nada autorizado pendiente',
              },
              {
                label: 'Por autorizar',
                value: moneyKpi(stats.auth.amount),
                sub: stats.auth.count ? `${stats.auth.count} ${stats.auth.count === 1 ? 'orden' : 'órdenes'}` : 'Ninguna',
              },
              {
                label: 'Pagado',
                value: moneyKpi(stats.paid.amount),
                sub: `${stats.paid.count} ${stats.paid.count === 1 ? 'orden' : 'órdenes'}`,
              },
            ]}
          />
          <Seg
            label="Secciones de órdenes de compra"
            value={section}
            options={poSectionOptions(stats)}
            onChange={(k) => {
              setSection(k);
              setStateFilter(null);
            }}
          />
          {chips.length > 1 || stateFilter ? (
            <PoStateChips chips={chips} value={stateFilter} onChange={setStateFilter} />
          ) : null}
          <div className="dtable-wrap oc-list">
            <table className={`dtable oc-table dtable--cards oc-table--event oc-table--${section}`}>
              <thead>
                <tr>
                  <th>Proveedor</th>
                  <th className="oc-hide-sm">Solicitud</th>
                  <th className="oc-hide-sm">Pago</th>
                  <th className="num">Total</th>
                  <th>Estado</th>
                  <th className="col-act">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <Fragment key={g.key}>
                    {g.label ? (
                      <tr className="grp-row oc-grp">
                        <td colSpan={6}>
                          <span className="grp-row__name">{g.label}</span>
                          <span className="grp-row__meta">
                            {g.list.length} · {moneyKpi(g.list.reduce((sum, po) => sum + Number(po.amount || 0), 0))}
                          </span>
                        </td>
                      </tr>
                    ) : null}
                    {g.list.map((po) => renderRow(po))}
                  </Fragment>
                ))}
                {!visible.length ? (
                  <tr>
                    <td colSpan={6} className="oc-empty-row">
                      {stateFilter ? 'Ninguna orden de esta sección está en ese estado.' : EMPTY_SECTION[section]}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
