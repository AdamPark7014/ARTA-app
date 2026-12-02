'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { uploadPoProof } from '@/components/purchase-orders/PoProofsBlock';
import { NoAccess } from '@/components/ui/EmptyState';
import { FigureStrip } from '@/components/ui/FigureStrip';
import { EmptyLite, Pill, Seg } from '@/components/ui/Lite';
import { ErrorState, Skeleton, useLoad } from '@/components/ui/LoadState';
import { FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { UploadButton } from '@/components/ui/UploadButton';
import { userHasPermission } from '@/lib/access-matrix';
import { api, userMessage } from '@/lib/api';
import { moneyKpi } from '@/lib/format';
import { mxn } from '@/lib/price-list';
import { useUser } from '@/lib/user-context';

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
  adendum?: { person?: string | null; account?: string | null; fileUrl?: string | null; fileName?: string | null } | null;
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

type EventRow = { id: string; name: string; entity: string; toPay: number; paid: number; total?: number };

type Summary = {
  period: { from: string; to: string };
  kpis: {
    toPay: { amount: number; count: number };
    transfers: { count: number };
    paid: { amount: number; count: number };
    pendingAuth: { amount: number; count: number };
    advancesToPay: { amount: number; count: number };
    missingProof: { count: number };
  };
  toPay: OrderRow[];
  paid: OrderRow[];
  adendums: OrderRow[];
  advances: AdvanceRow[];
  byEvent: EventRow[];
};

type View = 'pay' | 'paid' | 'adendum' | 'advances' | 'events';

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

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Finanzas: lo contable de los dos negocios. Lo lleva Paula y se lo rinde a Chacho y Arturo, así que
 * abre en lo que falta pagar y cada renglón lleva a su orden. La corrida no entra aquí (es «Corridas»).
 *
 * «Por pagar» significa lo mismo en todo el panel: órdenes AUTORIZADAS que aún no se pagan, de cualquier
 * fecha (el periodo solo acota lo pagado). Es la misma cifra que «Por pagar» en las OC del evento.
 */
export default function FinanzasPage() {
  const { entity, user } = useUser();
  const [preset, setPreset] = useState<Preset>('month');
  const [custom, setCustom] = useState(() => presetRange('month'));
  const range = preset === 'custom' ? custom : presetRange(preset);
  const { from, to } = range;
  const [view, setView] = useState<View>('pay');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const allowed = userHasPermission(user?.roleKey || '', user?.permissions || [], ['finanzas.view', 'everything']);
  /** Sin sesión todavía no se sabe si puede: se pinta la carga, nunca «sin acceso» por un instante. */
  const denied = !!user && !allowed;
  const query = `entity=${entity}&from=${from}&to=${to}`;
  const load = useLoad(() => api<Summary>(`/finanzas/resumen?${query}`), [query], { enabled: !!user && allowed });
  const data = load.status === 'ok' || load.status === 'empty' ? load.data ?? null : null;
  const k = data?.kpis;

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
    setNotice(null);
    try {
      await uploadPoProof({ poId: o.id, eventId: o.event.id, amount: o.amount, file });
      setNotice({ tone: 'success', text: `Comprobante de ${o.vendorName || 'la orden'} arriba. Ya se puede marcar pagada.` });
      await load.reload();
    } catch (e) {
      setNotice({ tone: 'error', text: userMessage(e, 'subir el comprobante') });
    }
  }

  const missingToPay = data ? data.toPay.filter((o) => o.needsProof && !o.proofs.length).length : 0;
  const toPayAdendums = data ? data.toPay.filter((o) => o.paymentMethod === 'ADENDUM').length : 0;

  /** La frase del encabezado: qué falta pagar, con la cifra, y lo que espera en otro lado. */
  const lead =
    data && k ? (
      <>
        {k.toPay.count ? (
          <>
            <strong>{moneyKpi(k.toPay.amount)} por pagar</strong> en {plural(k.toPay.count, 'orden autorizada', 'órdenes autorizadas')}
            {missingToPay ? `; a ${missingToPay} ${missingToPay === 1 ? 'le falta' : 'les falta'} el comprobante.` : '.'}
          </>
        ) : (
          <strong>Nada por pagar.</strong>
        )}
        {k.pendingAuth.count ? (
          <>
            {' '}
            <Link className="fin-lead__link" href="/purchase-orders?estado=unauthorized">
              {plural(k.pendingAuth.count, 'orden espera', 'órdenes esperan')} autorización ({moneyKpi(k.pendingAuth.amount)})
            </Link>
            .
          </>
        ) : null}
        {k.missingProof.count ? (
          <>
            {' '}
            <Link className="fin-lead__link" href="/purchase-orders?estado=paid_no_proof">
              {plural(k.missingProof.count, 'pagada sin comprobante', 'pagadas sin comprobante')}
            </Link>
            .
          </>
        ) : null}
      </>
    ) : null;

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
      <a className="btn ghost btn-sm" href={`/api/finanzas/pagos.csv?${query}`} download={`pagos-${from}-a-${to}.csv`}>
        Exportar pagos
      </a>
    </div>
  );

  return (
    <AppShell title="Finanzas">
      <div className="stack page-workspace fin-pagos">
        <PageHeader
          title="Finanzas"
          pending={!denied && !data && load.status !== 'error'}
          lead={allowed ? lead : null}
          description={allowed && load.status === 'error' ? 'Pagos, comprobantes y adendums de cada evento.' : undefined}
          below={
            allowed && preset === 'custom' ? (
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
            ) : null
          }
        >
          {allowed ? periodControl : null}
        </PageHeader>

        {denied ? (
          <div className="surface">
            <NoAccess what="Finanzas" ask="La ven Paula, Chacho y Arturo. Si la necesitas, pídela a dirección." />
          </div>
        ) : null}

        {allowed && load.status === 'error' ? (
          <ErrorState title="No pudimos cargar los pagos de este periodo" error={load.error} onRetry={load.reload} />
        ) : null}

        {!denied && load.status === 'loading' ? (
          <>
            <Skeleton shape="figs" count={3} label="Cargando Finanzas" />
            <Skeleton shape="table" label="Cargando pagos" />
          </>
        ) : null}

        {notice ? (
          <FlashMessage variant={notice.tone} onDismiss={() => setNotice(null)}>
            {notice.text}
          </FlashMessage>
        ) : null}

        {allowed && data && k ? (
          <>
            <FigureStrip
              label="Cifras de Finanzas"
              items={[
                {
                  label: 'Por pagar',
                  value: moneyKpi(k.toPay.amount),
                  // Marcar pagada se hace en Órdenes: la tinta lleva ahí, a la misma sección.
                  href: k.toPay.count ? '/purchase-orders?seccion=pay' : undefined,
                  // El periodo no acota «Por pagar»: se rotula para que no se lea como «del mes».
                  sub: k.toPay.count
                    ? `${plural(k.toPay.count, 'orden autorizada', 'órdenes autorizadas')} sin pagar, de cualquier fecha${
                        toPayAdendums ? ` (incluye ${plural(toPayAdendums, 'adendum', 'adendums')})` : ''
                      }`
                    : 'Nada autorizado pendiente',
                },
                {
                  label: 'Pagado en el periodo',
                  value: moneyKpi(k.paid.amount),
                  sub: `${plural(k.paid.count, 'orden', 'órdenes')} · ${rangeLabel(from, to)}`,
                },
                {
                  label: 'Anticipos por pagar',
                  value: moneyKpi(k.advancesToPay.amount),
                  sub: k.advancesToPay.count ? plural(k.advancesToPay.count, 'anticipo aprobado', 'anticipos aprobados') : 'Ninguno',
                },
              ]}
            />

            <Seg
              label="Vista de Finanzas"
              value={view}
              onChange={setView}
              options={[
                { key: 'pay', label: 'Por pagar', count: data.toPay.length },
                { key: 'paid', label: 'Pagado', count: data.paid.length },
                { key: 'adendum', label: 'Adendums', count: data.adendums.length },
                { key: 'advances', label: 'Anticipos', count: data.advances.length },
                { key: 'events', label: 'Por evento', count: data.byEvent.length },
              ]}
            />

            {view === 'pay' ? (
              <OrdersTable
                rows={data.toPay}
                empty="Nada por pagar"
                emptyText="Cuando se autorice una orden, aparece aquí hasta que se pague."
                dateOf={(o) => o.authorizedAt}
                dateLabel="Autorizada"
                onUpload={uploadProof}
              />
            ) : null}
            {view === 'paid' ? (
              <OrdersTable
                rows={data.paid}
                empty="Sin pagos en este periodo"
                emptyText="Prueba con otro periodo arriba."
                dateOf={(o) => o.paidAt}
                dateLabel="Pagada"
              />
            ) : null}
            {view === 'adendum' ? <AdendumTable rows={data.adendums} /> : null}
            {view === 'advances' ? <AdvancesTable rows={data.advances} /> : null}
            {view === 'events' ? <EventsTable rows={data.byEvent} /> : null}
          </>
        ) : null}
      </div>
    </AppShell>
  );
}

function Empty({ title, text }: { title: string; text?: string }) {
  return (
    <div className="surface">
      <EmptyLite icon="$" title={title} text={text} />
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

function EventLink({ id, name, po }: { id: string; name: string; po?: string }) {
  return (
    <Link className="fin-event" href={`/events/${id}?tab=ocs${po ? `&po=${po}` : ''}`} title={name}>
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
  /** Solo en «Por pagar»: sube el comprobante sin salir de Finanzas. */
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
                    <EventLink id={o.event.id} name={o.event.name} po={o.id} />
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

/** CLABE en grupos de 4 («0121 8000 1234 5678 90»): se lee y se dicta sin perderse. */
function account(v?: string | null) {
  if (!v) return '—';
  const digits = v.replace(/\s+/g, '');
  return /^\d{10,}$/.test(digits) ? digits.replace(/(\d{4})(?=\d)/g, '$1 ') : v;
}

function AdendumTable({ rows }: { rows: OrderRow[] }) {
  if (!rows.length) return <Empty title="Sin adendums" text="Los adendums se crean en cada evento, como orden de compra." />;
  return (
    <div className="surface fin-list">
      <div className="dtable-wrap">
        <table className="dtable dtable--cards fin-adendums">
          <thead>
            <tr>
              <th>Persona</th>
              <th>Cuenta</th>
              <th>Evento</th>
              <th className="num">Monto</th>
              <th>Archivo</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id} className="fin-row is-link" data-href={`/purchase-orders/${o.id}`}>
                <td className="card-full fin-cell-who">
                  <div className="fin-who">
                    <Link className="fin-who__name" href={`/purchase-orders/${o.id}`}>
                      {o.adendum?.person || o.vendorName || '—'}
                    </Link>
                  </div>
                </td>
                <td className="fin-cell-meta fin-account" data-label="Cuenta">
                  {account(o.adendum?.account)}
                </td>
                <td className="fin-cell-event" data-label="Evento">
                  <EventLink id={o.event.id} name={o.event.name} po={o.id} />
                </td>
                <td data-label="Monto" className="num fin-cell-amount">
                  {mxn(o.amount)}
                </td>
                <td className="fin-cell-proof" data-label="Archivo">
                  {o.adendum?.fileUrl ? (
                    <a className="btn-quiet fin-file" href={o.adendum.fileUrl} target="_blank" rel="noreferrer">
                      {o.adendum.fileName || 'Ver archivo'}
                    </a>
                  ) : (
                    <span className="t-small muted">Sin archivo</span>
                  )}
                </td>
              </tr>
            ))}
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

function EventsTable({ rows }: { rows: EventRow[] }) {
  if (!rows.length) return <Empty title="Sin movimientos" text="Ningún evento tiene órdenes por pagar ni pagadas en el periodo." />;
  return (
    <div className="surface fin-list">
      <div className="dtable-wrap">
        <table className="dtable dtable--cards fin-by-event">
          <thead>
            <tr>
              <th>Evento</th>
              <th className="num">Por pagar</th>
              <th className="num">Pagado en el periodo</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id} className="fin-row is-link" data-href={`/events/${e.id}?tab=ocs`}>
                <td className="card-full fin-cell-who" data-label="Evento">
                  <div className="fin-who">
                    <Link className="fin-who__name" href={`/events/${e.id}?tab=ocs`} title={e.name}>
                      {e.name}
                    </Link>
                  </div>
                </td>
                <td data-label="Por pagar" className="num fin-cell-amount">
                  {mxn(e.toPay)}
                </td>
                <td data-label="Pagado" className="num fin-cell-paid">
                  {mxn(e.paid)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
