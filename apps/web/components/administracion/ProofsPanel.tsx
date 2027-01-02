'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { uploadPoProof } from '@/components/purchase-orders/PoProofsBlock';
import { Pill, Seg } from '@/components/ui/Lite';
import { ErrorState, Skeleton, useLoad } from '@/components/ui/LoadState';
import { UploadButton } from '@/components/ui/UploadButton';
import { api, userMessage } from '@/lib/api';
import { mxn } from '@/lib/price-list';
import { Empty } from './PaymentTables';
import type { Notify } from './types';

type OrderRow = {
  id: string;
  rubro: string;
  vendorName?: string | null;
  amount: number;
  status: string;
  paymentMethod: string;
  paymentLabel: string;
  authorizedAt?: string | null;
  paidAt?: string | null;
  requestedBy?: string | null;
  event: { id: string; name: string; entity: string; startsAt?: string | null };
  proofs: Array<{ id: string; fileUrl: string; label?: string | null }>;
  needsProof: boolean;
};

type AdvanceRow = {
  id: string;
  label: string;
  amount: number;
  status: 'APPROVED' | 'PAID';
  event?: { id: string; name?: string | null } | null;
  requestedBy?: string | null;
  paidAt?: string | null;
  proofUrl?: string | null;
};

type Summary = { toPay: OrderRow[]; paid: OrderRow[]; advances: AdvanceRow[] };

/** Periodo: atajos en un solo control; «Otro periodo» abre las dos fechas. */
type Preset = 'month' | 'prev' | '30' | 'year' | 'custom';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function isoDay(d: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseDay(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function presetRange(p: Exclude<Preset, 'custom'>, now = new Date()): { from: string; to: string } {
  const y = now.getFullYear();
  const m = now.getMonth();
  if (p === 'prev') return { from: isoDay(new Date(y, m - 1, 1)), to: isoDay(new Date(y, m, 0)) };
  if (p === '30') return { from: isoDay(new Date(y, m, now.getDate() - 29)), to: isoDay(now) };
  if (p === 'year') return { from: isoDay(new Date(y, 0, 1)), to: isoDay(now) };
  return { from: isoDay(new Date(y, m, 1)), to: isoDay(now) };
}

/** «1 – 22 nov», «28 oct – 22 nov», «1 dic 2025 – 22 nov 2026»: día y mes en español, nunca mm/dd. */
function rangeLabel(from: string, to: string) {
  const a = parseDay(from);
  const b = parseDay(to);
  const year = new Date().getFullYear();
  const sameYear = a.getFullYear() === b.getFullYear();
  const tail = (d: Date) => (d.getFullYear() === year && sameYear ? '' : ` ${d.getFullYear()}`);
  if (sameYear && a.getMonth() === b.getMonth()) return `${a.getDate()} – ${b.getDate()} ${MONTHS[b.getMonth()]}${tail(b)}`;
  return `${a.getDate()} ${MONTHS[a.getMonth()]}${sameYear ? '' : tail(a)} – ${b.getDate()} ${MONTHS[b.getMonth()]}${tail(b)}`;
}

function dayLabel(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/**
 * Comprobantes: lo autorizado sin pagar (de cualquier fecha), lo pagado en el periodo y los anticipos, con su
 * comprobante y la exportación para el contador. Era la pantalla «Finanzas»; desde el 30-12-2026 vive aquí.
 */
/** Con `eventId`, solo los de ese evento. */
export function ProofsPanel({ entity, notify, eventId }: { entity: string; notify: Notify; eventId?: string }) {
  const [preset, setPreset] = useState<Preset>('month');
  const [custom, setCustom] = useState(() => presetRange('month'));
  const range = preset === 'custom' ? custom : presetRange(preset);
  const { from, to } = range;
  const [view, setView] = useState<'pay' | 'paid' | 'advances'>('pay');
  const query = `entity=${entity}&from=${from}&to=${to}`;
  const load = useLoad(() => api<Summary>(`/finanzas/resumen?${query}`), [query]);
  const all = load.data ?? null;
  const mine = <T extends { event?: { id: string } | null }>(list: T[]) => list.filter((r) => !eventId || r.event?.id === eventId);
  const data = all && { toPay: mine(all.toPay), paid: mine(all.paid), advances: mine(all.advances) };

  const presets = useMemo(
    () =>
      (['month', 'prev', '30', 'year'] as const).map((p) => {
        const r = presetRange(p);
        const name = { month: 'Este mes', prev: 'Mes pasado', '30': 'Últimos 30 días', year: 'Este año' }[p];
        return { key: p, label: `${name} · ${rangeLabel(r.from, r.to)}` };
      }),
    [],
  );

  async function uploadProof(o: OrderRow, file: File) {
    try {
      await uploadPoProof({ poId: o.id, eventId: o.event.id, amount: o.amount, file });
      notify('success', `Comprobante de ${o.vendorName || 'la orden'} arriba. Ya se puede marcar pagada.`);
      await load.reload();
    } catch (e) {
      notify('error', userMessage(e, 'subir el comprobante'));
    }
  }

  const periodControl = (
    <div className="fin-period">
      <label className="fin-period__pick">
        <span className="sr-only">Periodo</span>
        <select
          value={preset}
          onChange={(e) => {
            const next = e.target.value as Preset;
            if (next === 'custom') setCustom(range);
            setPreset(next);
          }}
        >
          {presets.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
          <option value="custom">{preset === 'custom' ? `Otro periodo · ${rangeLabel(from, to)}` : 'Otro periodo…'}</option>
        </select>
      </label>
      {eventId ? null : (
        <a className="btn ghost btn-sm" href={`/api/finanzas/pagos.csv?${query}`} download={`pagos-${from}-a-${to}.csv`}>
          Exportar pagos
        </a>
      )}
    </div>
  );

  return (
    <div className="stack">
      <div className="adm-proofs__bar">
        <Seg
          label="Comprobantes"
          value={view}
          onChange={setView}
          options={[
            { key: 'pay', label: 'Por pagar', count: data?.toPay.length },
            { key: 'paid', label: 'Pagado', count: data?.paid.length },
            { key: 'advances', label: 'Anticipos', count: data?.advances.length },
          ]}
        />
        {periodControl}
      </div>
      {preset === 'custom' ? (
      <div className="fin-custom">
        <label>
          <span>Desde</span>
          <input
            type="date"
            lang="es-MX"
            value={custom.from}
            max={custom.to}
            onChange={(e) => e.target.value && setCustom((c) => ({ ...c, from: e.target.value }))}
          />
        </label>
        <label>
          <span>Hasta</span>
          <input
            type="date"
            lang="es-MX"
            value={custom.to}
            min={custom.from}
            onChange={(e) => e.target.value && setCustom((c) => ({ ...c, to: e.target.value }))}
          />
        </label>
      </div>
      ) : null}
      {load.status === 'error' ? (
        <ErrorState title="No pudimos cargar los pagos de este periodo" error={load.error} onRetry={load.reload} />
      ) : null}
      {load.status === 'loading' ? <Skeleton shape="table" label="Cargando pagos" /> : null}
      {data && view === 'pay' ? (
        <OrdersTable
          rows={data.toPay}
          empty="Nada por pagar"
          emptyText="Cuando se autorice una orden, aparece aquí hasta que se pague."
          dateOf={(o) => o.authorizedAt}
          dateLabel="Autorizada"
          onUpload={uploadProof}
        />
      ) : null}
      {data && view === 'paid' ? (
        <OrdersTable
          rows={data.paid}
          empty="Sin pagos en este periodo"
          emptyText="Prueba con otro periodo arriba."
          dateOf={(o) => o.paidAt}
          dateLabel="Pagada"
        />
      ) : null}
      {data && view === 'advances' ? <AdvancesTable rows={data.advances} /> : null}
    </div>
  );
}

/** Orden en dos renglones fijos: proveedor (enlace a la orden) y quien la pidió. */
function OrderName({ o }: { o: OrderRow }) {
  return (
    <div className="fin-who">
      <Link className="fin-who__name" href={`/purchase-orders/${o.id}`}>
        {o.vendorName || o.rubro}
      </Link>
      {o.requestedBy ? <span className="fin-who__sub">Pidió {o.requestedBy}</span> : null}
    </div>
  );
}

function EventLink({ id, name, tab }: { id: string; name: string; tab: string }) {
  return (
    <Link className="fin-event" href={`/events/${id}?tab=${tab}`} title={name}>
      {name}
    </Link>
  );
}

function OrdersTable({
  rows,
  empty,
  emptyText,
  dateOf,
  dateLabel,
  onUpload,
}: {
  rows: OrderRow[];
  empty: string;
  emptyText?: string;
  dateOf: (o: OrderRow) => string | null | undefined;
  dateLabel: string;
  /** Solo en «Por pagar»: sube el comprobante sin salir de aquí. */
  onUpload?: (o: OrderRow, file: File) => Promise<void>;
}) {
  if (!rows.length) return <Empty title={empty} text={emptyText} />;
  return (
    <div className="surface fin-list">
      <div className="dtable-wrap">
        <table className="dtable dtable--cards fin-orders">
          <thead>
            <tr>
              <th>Orden</th>
              <th>Evento</th>
              <th>Forma de pago</th>
              <th>{dateLabel}</th>
              <th className="num">Monto</th>
              <th>Comprobante</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => {
              const missing = o.needsProof && !o.proofs.length;
              return (
                <tr key={o.id} className="fin-row is-link" data-href={`/purchase-orders/${o.id}`}>
                  <td className="card-full fin-cell-who">
                    <OrderName o={o} />
                  </td>
                  <td className="fin-cell-event" data-label="Evento">
                    <EventLink id={o.event.id} name={o.event.name} tab={o.paymentMethod === 'ADENDUM' ? 'adendum' : 'ocs'} />
                  </td>
                  <td className="fin-cell-meta" data-label="Forma de pago">
                    {o.paymentLabel}
                  </td>
                  <td className="fin-cell-date" data-label={dateLabel}>
                    {dayLabel(dateOf(o))}
                  </td>
                  <td data-label="Monto" className="num fin-cell-amount">
                    {mxn(o.amount)}
                  </td>
                  <td className="fin-cell-proof" data-label="Comprobante">
                    {o.proofs.length ? (
                      <a className="btn-quiet" href={o.proofs[0].fileUrl} target="_blank" rel="noreferrer">
                        {o.proofs.length > 1 ? `Ver (${o.proofs.length})` : 'Ver'}
                      </a>
                    ) : missing ? (
                      <span className="fin-proof">
                        <Pill tone="warn">Falta</Pill>
                        {onUpload ? (
                          <UploadButton
                            accept=".pdf,image/*"
                            size="sm"
                            variant="quiet"
                            className="fin-proof__up"
                            aria-label={`Subir comprobante de la orden de ${o.vendorName || o.rubro}`}
                            onPick={([f]) => onUpload(o, f)}
                          >
                            Subir
                          </UploadButton>
                        ) : null}
                      </span>
                    ) : (
                      <span className="t-small muted">No aplica</span>
                    )}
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

function AdvancesTable({ rows }: { rows: AdvanceRow[] }) {
  if (!rows.length) return <Empty title="Sin anticipos en el periodo" text="Aquí salen los aprobados por pagar y los pagados." />;
  return (
    <div className="surface fin-list">
      <div className="dtable-wrap">
        <table className="dtable dtable--cards fin-advances">
          <thead>
            <tr>
              <th>Anticipo</th>
              <th>Evento</th>
              <th>Estado</th>
              <th className="num">Monto</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="fin-row is-link" data-href={`/advances?advance=${a.id}`}>
                <td className="card-full fin-cell-who">
                  <div className="fin-who">
                    <Link className="fin-who__name" href={`/advances?advance=${a.id}`}>
                      {a.label}
                    </Link>
                    {a.requestedBy ? <span className="fin-who__sub">Pidió {a.requestedBy}</span> : null}
                  </div>
                </td>
                <td className="fin-cell-event" data-label="Evento">
                  {a.event?.id ? (
                    <Link className="fin-event" href={`/events/${a.event.id}`} title={a.event.name || undefined}>
                      {a.event.name || 'Evento'}
                    </Link>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="fin-cell-proof" data-label="Estado">
                  <Pill tone={a.status === 'PAID' ? 'ok' : 'warn'}>
                    {a.status === 'PAID' ? `Pagado ${dayLabel(a.paidAt)}` : 'Por pagar'}
                  </Pill>
                </td>
                <td data-label="Monto" className="num fin-cell-amount">
                  {mxn(a.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
