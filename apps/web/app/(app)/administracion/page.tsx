'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { canSeeAdministracion } from '@arta/rbac';
import { ExcelPanel } from '@/components/administracion/ExcelPanel';
import { PaymentForm } from '@/components/administracion/PaymentForm';
import { AdendumsTable, Empty, EventsTable, PaymentsTable } from '@/components/administracion/PaymentTables';
import { ProofsPanel } from '@/components/administracion/ProofsPanel';
import { isSettled, sumOf, type PaymentRow, type PaymentsData } from '@/components/administracion/types';
import { AppShell } from '@/components/app-shell/AppShell';
import { NoAccess } from '@/components/ui/EmptyState';
import { FigureStrip } from '@/components/ui/FigureStrip';
import { Seg } from '@/components/ui/Lite';
import { ErrorState, Skeleton, useLoad } from '@/components/ui/LoadState';
import { FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { api } from '@/lib/api';
import { moneyKpi } from '@/lib/format';
import { useUser } from '@/lib/user-context';

const VIEWS = ['pagos', 'eventos', 'adendums', 'comprobantes', 'excel'] as const;
type View = (typeof VIEWS)[number];
const isView = (v: string | null): v is View => !!v && (VIEWS as readonly string[]).includes(v);

const plural = (n: number) => `${n} ${n === 1 ? 'pago' : 'pagos'}`;

export default function AdministracionPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Administración">
          <Skeleton shape="table" label="Cargando Administración" />
        </AppShell>
      }
    >
      <Administracion />
    </Suspense>
  );
}

/**
 * Administración (minuta del 14-12-2026 y Adam, 30-12-2026): lo financiero de todos los eventos. La ven solo
 * contabilidad y dirección general. Lo autorizado en cada evento llega solo; aquí se dice de qué caja salió,
 * quién lo entregó y cuándo.
 */
function Administracion() {
  const { entity, user } = useUser();
  const params = useSearchParams();
  const asked = params.get('vista');
  const [view, setView] = useState<View>(isView(asked) ? asked : 'pagos');
  const [eventId, setEventId] = useState(params.get('evento') ?? '');
  const [state, setState] = useState<'debe' | 'entregado'>('debe');
  /** `null` = cerrado; `row: null` = pago nuevo. */
  const [form, setForm] = useState<{ row: PaymentRow | null } | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const allowed = canSeeAdministracion((user?.roleKey || '') as never);
  const denied = !!user && !allowed;
  const load = useLoad(() => api<PaymentsData>(`/administracion/pagos?entity=${entity}`), [entity], { enabled: !!user && allowed });
  const data = load.data ?? null;
  // Al cambiar de negocio, el evento elegido puede no existir en el otro.
  const picked = data?.events.some((e) => e.id === eventId) ? eventId : '';
  const rows = (data?.rows ?? []).filter((r) => !picked || r.event?.id === picked);
  const owed = rows.filter((r) => !isSettled(r));
  const delivered = rows.filter(isSettled);
  const shown = state === 'debe' ? owed : delivered;
  const boxes = (data?.cashBoxes ?? [])
    .map((b) => ({ ...b, amount: sumOf(delivered.filter((r) => r.cashBox === b.key)) }))
    .filter((b) => b.amount > 0);
  const notify = (tone: 'success' | 'error', text: string) => setNotice({ tone, text });

  return (
    <AppShell title="Administración">
      <div className="stack page-workspace fin-pagos adm-page">
        <PageHeader
          title="Administración"
          pending={!denied && !data && load.status !== 'error'}
          lead={
            data ? (
              owed.length ? (
                <>
                  <strong>{moneyKpi(sumOf(owed))} por entregar</strong> en {plural(owed.length)}.
                </>
              ) : (
                <strong>Nada por entregar.</strong>
              )
            ) : null
          }
        >
          {data && view === 'pagos' ? (
            <button type="button" className="btn btn-sm" onClick={() => setForm({ row: null })}>
              Registrar pago
            </button>
          ) : null}
        </PageHeader>

        {denied ? (
          <div className="surface">
            <NoAccess what="Administración" ask="La ven solo contabilidad y dirección general." />
          </div>
        ) : null}
        {allowed && load.status === 'error' ? (
          <ErrorState title="No pudimos cargar Administración" error={load.error} onRetry={load.reload} />
        ) : null}
        {!denied && load.status === 'loading' && !data ? (
          <>
            <Skeleton shape="figs" count={3} label="Cargando cifras" />
            <Skeleton shape="table" label="Cargando pagos" />
          </>
        ) : null}
        {notice ? (
          <FlashMessage variant={notice.tone} onDismiss={() => setNotice(null)}>
            {notice.text}
          </FlashMessage>
        ) : null}

        {allowed && data ? (
          <>
            <Seg
              label="Secciones de Administración"
              value={view}
              onChange={setView}
              options={[
                { key: 'pagos', label: 'Pagos' },
                { key: 'eventos', label: 'Por evento' },
                { key: 'adendums', label: 'Addendums' },
                { key: 'comprobantes', label: 'Comprobantes' },
                { key: 'excel', label: 'Excel' },
              ]}
            />
            {view === 'pagos' || view === 'adendums' ? (
              <div className="adm-filters">
                <select value={picked} onChange={(e) => setEventId(e.target.value)} aria-label="Evento">
                  <option value="">{view === 'pagos' ? 'Todos los eventos' : 'Elige un evento'}</option>
                  {data.events.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {view === 'pagos' ? (
              <>
                <FigureStrip
                  label="Dinero por entregar y entregado"
                  items={[
                    {
                      label: 'Por entregar',
                      value: moneyKpi(sumOf(owed)),
                      sub: owed.length ? plural(owed.length) : 'Nada pendiente',
                      onClick: () => setState('debe'),
                      pressed: state === 'debe',
                    },
                    {
                      label: 'Entregado',
                      value: moneyKpi(sumOf(delivered)),
                      sub: boxes.length ? boxes.map((b) => `${b.label} ${moneyKpi(b.amount)}`).join(', ') : 'Todavía nada',
                      onClick: () => setState('entregado'),
                      pressed: state === 'entregado',
                    },
                  ]}
                />
                {shown.length ? (
                  <PaymentsTable rows={shown} data={data} onOpen={(row) => setForm({ row })} />
                ) : (
                  <Empty
                    title={state === 'debe' ? 'Nada por entregar' : 'Todavía no hay entregas'}
                    text="Las órdenes y addendums autorizados llegan solos. Lo demás se captura con «Registrar pago»."
                  />
                )}
              </>
            ) : null}
            {view === 'eventos' ? (
              <EventsTable
                rows={data.rows}
                onPick={(id) => {
                  setEventId(id);
                  setState('debe');
                  setView('pagos');
                }}
              />
            ) : null}
            {view === 'adendums' ? <AdendumsTable eventId={picked} /> : null}
            {view === 'comprobantes' ? <ProofsPanel entity={entity} notify={notify} /> : null}
            {view === 'excel' ? <ExcelPanel notify={notify} /> : null}
          </>
        ) : null}

        {form && data ? (
          <PaymentForm
            key={form.row?.id ?? 'nuevo'}
            row={form.row}
            data={data}
            entity={entity}
            defaultEventId={picked}
            signerName={user?.fullName ?? ''}
            onClose={() => setForm(null)}
            onSaved={(text) => {
              setForm(null);
              notify('success', text);
              void load.reload();
            }}
          />
        ) : null}
      </div>
    </AppShell>
  );
}
