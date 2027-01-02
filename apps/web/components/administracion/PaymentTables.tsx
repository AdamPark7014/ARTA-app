'use client';

import Link from 'next/link';
import { groupAccount } from '@/components/events/EventAdendumPanel';
import type { Po } from '@/components/events/event-detail.types';
import { EmptyLite, Pill } from '@/components/ui/Lite';
import { ErrorState, Skeleton, useLoad } from '@/components/ui/LoadState';
import { api } from '@/lib/api';
import { isAdendum, poDateShort, poMethod, poPaymentLabel, poStatePill, poStateView } from '@/lib/po-payment';
import { mxn } from '@/lib/price-list';
import { type PaymentRow, type PaymentsData } from './types';

export function Empty({ title, text }: { title: string; text?: string }) {
  return (
    <div className="surface">
      <EmptyLite icon="$" title={title} text={text} />
    </div>
  );
}

/** Pagos: qué, de qué evento, a quién, de qué caja y si ya se entregó. Tocar un renglón lo completa. */
/** `ofEvent`: dentro de un evento no se repite su nombre en cada renglón. */
export function PaymentsTable({
  rows,
  data,
  onOpen,
  ofEvent = false,
}: {
  rows: PaymentRow[];
  data: PaymentsData;
  onOpen: (r: PaymentRow) => void;
  ofEvent?: boolean;
}) {
  const boxes = new Map(data.cashBoxes.map((b) => [b.key, b.label]));
  return (
    <div className="surface fin-list">
      <div className="dtable-wrap">
        <table className="dtable dtable--cards adm-table adm-pays">
          <thead>
            <tr>
              <th>Concepto</th>
              <th>A quién se le debe</th>
              <th>Caja</th>
              <th>Entrega</th>
              <th className="num">Monto</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.source}-${r.id}`} className="fin-row adm-row" onClick={() => onOpen(r)}>
                <td className="card-full fin-cell-who">
                  <div className="fin-who">
                    <button
                      type="button"
                      className="fin-who__name adm-open"
                      title={r.concept}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpen(r);
                      }}
                    >
                      {r.concept}
                    </button>
                    <span className="fin-who__sub">
                      {ofEvent
                        ? { ADDENDUM: 'Addendum', ORDEN: 'Orden de compra', MANUAL: 'Registrado en Administración' }[r.source]
                        : `${r.source === 'ADDENDUM' ? 'Addendum, ' : ''}${r.event?.name ?? 'Gasto general'}`}
                    </span>
                  </div>
                </td>
                <td className="adm-cell-who" data-label="A quién">
                  {r.owedTo || '—'}
                </td>
                <td data-label="Caja">{r.cashBox ? boxes.get(r.cashBox) : <span className="t-muted">Sin caja</span>}</td>
                <td data-label="Entrega">
                  {r.deliveredAt ? (
                    <span className="adm-when">
                      {poDateShort(r.deliveredAt)}
                      <span className="fin-who__sub">{r.deliveredBy}</span>
                    </span>
                  ) : r.paid ? (
                    <Pill>Pagada, falta la caja</Pill>
                  ) : (
                    <Pill tone="warn">Por entregar</Pill>
                  )}
                </td>
                <td data-label="Monto" className="num fin-cell-amount">
                  {mxn(r.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Addendums de un evento, solo de consulta: se crean y se corrigen en el evento. */
export function AdendumsTable({ eventId }: { eventId: string }) {
  const load = useLoad(() => api<Po[]>(`/purchase-orders/event/${eventId}`), [eventId]);
  if (load.status === 'error') return <ErrorState title="No pudimos cargar los addendums" error={load.error} onRetry={load.reload} />;
  if (load.status === 'loading') return <Skeleton shape="table" label="Cargando addendums" />;
  const rows = (load.data ?? []).filter(isAdendum);
  if (!rows.length) return <Empty title="Este evento no tiene addendums" />;
  return (
    <div className="surface fin-list">
      <div className="dtable-wrap">
        <table className="dtable dtable--cards adm-table adm-adendums">
          <thead>
            <tr>
              <th>Persona</th>
              <th>Pago</th>
              <th>Estado</th>
              <th className="num">Monto</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((po) => {
              const pill = poStatePill(poStateView(po));
              return (
                <tr key={po.id} className="fin-row is-link" data-href={`/purchase-orders/${po.id}`}>
                  <td className="card-full fin-cell-who">
                    <div className="fin-who">
                      <Link className="fin-who__name" href={`/purchase-orders/${po.id}`}>
                        {po.adendumPerson || po.vendorName || 'Sin nombre'}
                      </Link>
                      {po.lines?.[0]?.concept ? <span className="fin-who__sub">{po.lines[0].concept}</span> : null}
                    </div>
                  </td>
                  <td data-label="Pago">
                    <span className="adm-when">
                      {poPaymentLabel(poMethod(po))}
                      {po.adendumAccount ? (
                        <span className="fin-who__sub fin-account">
                          {[po.payBank, groupAccount(po.adendumAccount)].filter(Boolean).join(', ')}
                        </span>
                      ) : null}
                    </span>
                  </td>
                  <td data-label="Estado">
                    <Pill tone={pill.tone}>{pill.label}</Pill>
                  </td>
                  <td data-label="Monto" className="num fin-cell-amount">
                    {mxn(Number(po.amount || 0))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
