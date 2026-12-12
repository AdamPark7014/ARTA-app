'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AdendumForm } from './AdendumForm';
import { EmptyLite, Pill, SectionHead, Tile } from '@/components/ui/Lite';
import { moneyKpi } from '@/lib/format';
import { mxn } from '@/lib/price-list';
import { poDateShort, poIsPending, poNeedsProof, poStatePill, poStateView } from '@/lib/po-payment';
import type { EventPanelProps } from './event-detail.types';

/** CLABE en grupos de 4 («0121 8000 1234 5678 90»): se lee y se dicta sin partirse a media cifra. */
export function groupAccount(v?: string | null): string {
  if (!v) return '';
  const digits = v.replace(/\s+/g, '');
  return /^\d{10,}$/.test(digits) ? digits.replace(/(\d{4})(?=\d)/g, '$1 ') : v;
}

function IconCopy() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden focusable="false">
      <path
        d="M9 9h10v11H9zM5 15V4h10"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Minuta del 09-12-2026 (Arturo): el adendum es la solicitud a la boletera para que pague a un artista u
 * otro tercero con lo recaudado, en lugar de que salga de ARTA. Para el cierre hay que saber cuánto se pidió
 * pagar y a quién: por eso arriba va la suma por persona. PROPUESTA de formato (falta el visto bueno de Adam
 * y Arturo): persona o empresa, cuenta/CLABE, monto, concepto y la carta firmada (imagen o PDF).
 *
 * Los adendums del evento en un solo lugar: a quién, a qué cuenta, cuánto y su archivo. Un adendum es
 * una orden de compra con esa forma de pago, así que se crea y se autoriza como cualquier OC.
 *
 * «Por pagar» aquí es lo mismo que en Órdenes de compra y en Finanzas: autorizado y aún sin pagar. Lo que
 * espera autorización se dice aparte.
 */
export function EventAdendumPanel({
  event,
  closed,
  canCreate,
  onChanged,
  flash,
}: EventPanelProps & { canCreate: boolean; onCreate?: () => void }) {
  const [creating, setCreating] = useState(false);
  const rows = useMemo(
    () =>
      (event.purchaseOrders ?? [])
        .filter((p) => p.paymentMethod === 'ADENDUM')
        .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')),
    [event.purchaseOrders],
  );
  const live = rows.filter((p) => p.status !== 'REJECTED' && p.status !== 'CANCELLED');
  const sum = (list: typeof rows) => list.reduce((s, p) => s + Number(p.amount || 0), 0);
  // Lo no autorizado y lo cancelado no cuenta para el cierre.
  const byPerson = [
    ...live
      .reduce((m, p) => {
        const who = (p.adendumPerson || p.vendorName || 'Sin nombre').trim();
        return m.set(who, (m.get(who) ?? 0) + Number(p.amount || 0));
      }, new Map<string, number>())
      .entries(),
  ].sort((a, b) => b[1] - a[1]);
  const toPay = live.filter((p) => p.status === 'AUTHORIZED');
  const toAuth = live.filter((p) => poIsPending(p.status));
  const paid = live.filter((p) => p.status === 'PAID');
  const noProofList = toPay.filter((p) => poNeedsProof('ADENDUM') && !p.proofs?.length);
  const noProof = noProofList.length;
  const canAdd = canCreate && !closed;

  // Adam (12-12-2026): el adendum se crea aquí mismo, en su ventana, sin pasar por Órdenes de compra.
  function start() {
    setCreating(true);
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      flash('Cuenta copiada', 'success');
    } catch {
      flash('No se pudo copiar: selecciona la cuenta y cópiala a mano.', 'error');
    }
  }

  /** El dato que manda: lo que falta pagar; si ya no falta nada, lo pagado. */
  const ink = toPay.length
    ? {
        label: 'Por pagar en adendums',
        value: moneyKpi(sum(toPay)),
        sub: [
          `${toPay.length} ${toPay.length === 1 ? 'adendum autorizado' : 'adendums autorizados'}`,
          noProof ? `${noProof} sin comprobante` : null,
        ]
          .filter(Boolean)
          .join(' · '),
      }
    : toAuth.length
      ? {
          label: 'Por autorizar',
          value: moneyKpi(sum(toAuth)),
          sub: `${toAuth.length} ${toAuth.length === 1 ? 'adendum espera' : 'adendums esperan'} autorización`,
        }
      : { label: 'Pagado', value: moneyKpi(sum(paid)), sub: paid.length ? 'Todos los adendums están pagados' : 'Sin adendums vigentes' };

  const rest = [
    toPay.length && toAuth.length ? `${moneyKpi(sum(toAuth))} por autorizar` : null,
    (toPay.length || toAuth.length) && paid.length ? `${moneyKpi(sum(paid))} pagado` : null,
  ].filter(Boolean);

  return (
    <div className="sx-stack ad-panel">
      {creating ? (
        <AdendumForm
          eventId={event.id}
          eventName={event.name}
          onClose={() => setCreating(false)}
          onCreated={(text) => {
            setCreating(false);
            flash(text, 'success');
            void onChanged();
          }}
        />
      ) : null}
      <SectionHead
        title="Adendums"
        sub="Lo que se le pide a la boletera que pague a un tercero con lo recaudado. Se autoriza como orden de compra."
      >
        {canAdd && rows.length ? (
          <button className="btn btn-sm" type="button" onClick={start}>
            Nuevo adendum
          </button>
        ) : null}
      </SectionHead>

      {!rows.length ? (
        <div className="surface">
          <EmptyLite
            icon="$"
            title="Sin adendums"
            text={
              canAdd
                ? 'Un adendum lleva a quién se le paga, su cuenta, el monto y la carta para la boletera (imagen o PDF).'
                : 'Cuando se haga uno, aparecerá aquí.'
            }
          >
            {canAdd ? (
              <button className="btn" type="button" onClick={start}>
                Nuevo adendum
              </button>
            ) : null}
          </EmptyLite>
        </div>
      ) : (
        <>
          <div className={`tiles ad-tiles ${noProof && !closed ? 'has-act' : ''}`}>
            <Tile
              label={ink.label}
              value={ink.value}
              sub={
                <>
                  {ink.sub}
                  {rest.length ? <span className="ad-tiles__rest"> · {rest.join(' · ')}</span> : null}
                </>
              }
            />
            {noProof && !closed ? (
              // La tarea que sigue, dentro de la tinta: abre la orden con el bloque de comprobantes.
              <Link className="ad-ink__act" href={`/events/${event.id}?tab=ocs&po=${noProofList[0].id}`}>
                {noProof === 1 ? 'Subir comprobante' : `Subir comprobantes (${noProof})`}
              </Link>
            ) : null}
          </div>

          {/* Para el cierre: cuánto se pidió pagar y a quién, en barras (la gente es visual, Adam 12-12-2026). */}
          <section className="surface ad-bars" aria-labelledby="ad-by-title">
            <div className="surface__head">
              <h3 className="surface__title" id="ad-by-title">
                A quién le paga la boletera
              </h3>
              <span className="ad-bars__total">{mxn(sum(live))}</span>
            </div>
            <ul className="ad-bars__list">
              {byPerson.map(([who, amount]) => {
                const total = sum(live) || 1;
                const pct = Math.max(2, Math.round((amount / total) * 100));
                return (
                  <li key={who} className="ad-bars__row">
                    <span className="ad-bars__who">{who}</span>
                    <span className="ad-bars__track" aria-hidden>
                      <span className="ad-bars__fill" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="ad-bars__amount">
                      {mxn(amount)}
                      <span className="ad-bars__pct"> · {Math.round((amount / total) * 100)} %</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          <div className="surface ad-list">
            <div className="dtable-wrap">
              <table className="dtable dtable--cards ad-table">
                <thead>
                  <tr>
                    <th>Persona</th>
                    <th>Cuenta</th>
                    <th className="num">Monto</th>
                    <th>Estado</th>
                    <th>Archivo</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((po) => {
                    const state = poStateView(po);
                    const pill = poStatePill(state);
                    const tone = state.key === 'rejected' || state.key === 'cancelled' ? 'quiet' : pill.tone;
                    const acct = groupAccount(po.adendumAccount);
                    const who = po.adendumPerson || po.vendorName || 'Sin nombre';
                    return (
                      <tr key={po.id} className="ad-row is-link" data-href={`/purchase-orders/${po.id}`}>
                        <td className="card-full ad-cell-who">
                          <Link className="ad-who" href={`/purchase-orders/${po.id}`}>
                            {who}
                          </Link>
                          {po.createdAt ? <span className="ad-who__sub">Pedido {poDateShort(po.createdAt)}</span> : null}
                        </td>
                        <td className="ad-cell-acct" data-label="Cuenta">
                          {acct ? (
                            <span className="ad-acct">
                              <span className="ad-acct__num">{acct}</span>
                              <button
                                type="button"
                                className="icon-btn ad-acct__copy"
                                aria-label={`Copiar la cuenta de ${who}`}
                                title="Copiar cuenta"
                                onClick={() => void copy((po.adendumAccount || '').replace(/\s+/g, ''))}
                              >
                                <IconCopy />
                              </button>
                            </span>
                          ) : (
                            <span className="t-muted">Sin cuenta</span>
                          )}
                        </td>
                        <td data-label="Monto" className="num ad-cell-amount">
                          {mxn(Number(po.amount || 0))}
                        </td>
                        <td className="ad-cell-state" data-label="Estado" title={state.hint || undefined}>
                          <Pill tone={tone}>{pill.label}</Pill>
                        </td>
                        <td className="ad-cell-file" data-label="Archivo">
                          {po.adendumFileUrl ? (
                            <a className="btn-quiet ad-file" href={po.adendumFileUrl} target="_blank" rel="noreferrer">
                              {po.adendumFileName || 'Ver archivo'}
                            </a>
                          ) : (
                            <span className="t-muted">Sin archivo</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
