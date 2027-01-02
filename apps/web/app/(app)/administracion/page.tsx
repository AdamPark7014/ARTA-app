'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { canSeeAdministracion } from '@arta/rbac';
import { EventsWall } from '@/components/administracion/EventsWall';
import { ExcelPanel } from '@/components/administracion/ExcelPanel';
import { PaymentForm } from '@/components/administracion/PaymentForm';
import { AdendumsTable, Empty, PaymentsTable } from '@/components/administracion/PaymentTables';
import { ProofsPanel } from '@/components/administracion/ProofsPanel';
import { isSettled, sumOf, type PaymentRow, type PaymentsData } from '@/components/administracion/types';
import { AppShell } from '@/components/app-shell/AppShell';
import { CartelArt, CartelDate } from '@/components/events/Cartel';
import { NoAccess } from '@/components/ui/EmptyState';
import { FigureStrip } from '@/components/ui/FigureStrip';
import { Seg } from '@/components/ui/Lite';
import { ErrorState, Skeleton, useLoad } from '@/components/ui/LoadState';
import { FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { api } from '@/lib/api';
import { moneyKpi } from '@/lib/format';
import { useUser } from '@/lib/user-context';

/** Lo de todos los eventos (`/administracion?vista=`). */
const VIEWS = ['eventos', 'pagos', 'comprobantes', 'excel'] as const;
/** Lo de un evento (`/administracion?evento=&vista=`). */
const EVENT_VIEWS = ['pagos', 'adendums', 'comprobantes'] as const;
const pick = <T extends string>(list: readonly T[], v: string | null) => list.find((x) => x === v) ?? list[0];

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
 * Administración (minuta del 14-12-2026; Adam, 30-12-2026 y 01-01-2027): abre con el arte de todos los eventos y,
 * al tocar uno, lo suyo: qué se debe, a quién, de qué caja salió, quién lo entregó y cuándo, y sus addendums. La
 * ven solo contabilidad y dirección general. Lo autorizado en cada evento llega solo.
 */
function Administracion() {
  const { entity, user } = useUser();
  const router = useRouter();
  const params = useSearchParams();
  const [state, setState] = useState<'debe' | 'entregado'>('debe');
  /** `null` = cerrado; `row: null` = pago nuevo. */
  const [form, setForm] = useState<{ row: PaymentRow | null } | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const allowed = canSeeAdministracion((user?.roleKey || '') as never);
  const denied = !!user && !allowed;
  const load = useLoad(() => api<PaymentsData>(`/administracion/pagos?entity=${entity}`), [entity], { enabled: !!user && allowed });
  const data = load.data ?? null;
  // Al cambiar de negocio, el evento abierto puede no existir en el otro: se ve la cartelera.
  const event = data?.events.find((e) => e.id === params.get('evento')) ?? null;
  const view = pick(VIEWS, params.get('vista'));
  const eventView = pick(EVENT_VIEWS, params.get('vista'));
  const rows = (data?.rows ?? []).filter((r) => !event || r.event?.id === event.id);
  const owed = rows.filter((r) => !isSettled(r));
  const delivered = rows.filter(isSettled);
  const shown = state === 'debe' ? owed : delivered;
  const boxes = (data?.cashBoxes ?? [])
    .map((b) => ({ ...b, amount: sumOf(delivered.filter((r) => r.cashBox === b.key)) }))
    .filter((b) => b.amount > 0);
  const notify = (tone: 'success' | 'error', text: string) => setNotice({ tone, text });
  const go = (vista: string) => {
    const q = new URLSearchParams(event ? { evento: event.id, vista } : { vista });
    router.replace(`/administracion?${q}`, { scroll: false });
  };

  const payments = data ? (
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
        <PaymentsTable rows={shown} data={data} ofEvent={!!event} onOpen={(row) => setForm({ row })} />
      ) : (
        <Empty
          title={state === 'debe' ? 'Nada por entregar' : 'Todavía no hay entregas'}
          text="Las órdenes y addendums autorizados llegan solos. Lo demás se captura con «Registrar pago»."
        />
      )}
    </>
  ) : null;

  return (
    <AppShell title="Administración">
      <div className="stack page-workspace fin-pagos adm-page">
        {event ? (
          <Link className="adm-back" href="/administracion">
            <span aria-hidden>‹</span> Todos los eventos
          </Link>
        ) : null}
        <div className={event ? 'adm-event' : undefined}>
          {event ? (
            <span className="adm-event__art" aria-hidden>
              <CartelArt event={event} />
            </span>
          ) : null}
          <PageHeader
            title={event?.name ?? 'Administración'}
            pending={!denied && !data && load.status !== 'error'}
            description={event ? <CartelDate event={event} /> : null}
            lead={
              // En Pagos la cifra ya va en la tarjeta de abajo: aquí solo se dice donde esa tarjeta no está.
              data && (event ? eventView : view) !== 'pagos' ? (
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
            {data && (event ? eventView === 'pagos' : view === 'pagos') ? (
              <button type="button" className="btn btn-sm" onClick={() => setForm({ row: null })}>
                Registrar pago
              </button>
            ) : null}
            {event ? (
              <Link className="btn ghost btn-sm" href={`/events/${event.id}`}>
                Abrir evento
              </Link>
            ) : null}
          </PageHeader>
        </div>

        {denied ? (
          <div className="surface">
            <NoAccess what="Administración" ask="La ven solo contabilidad y dirección general." />
          </div>
        ) : null}
        {allowed && load.status === 'error' ? (
          <ErrorState title="No pudimos cargar Administración" error={load.error} onRetry={load.reload} />
        ) : null}
        {!denied && load.status === 'loading' && !data ? <Skeleton shape="list" count={6} label="Cargando eventos" /> : null}
        {notice ? (
          <FlashMessage variant={notice.tone} onDismiss={() => setNotice(null)}>
            {notice.text}
          </FlashMessage>
        ) : null}

        {allowed && data && event ? (
          <>
            <Seg
              label="Secciones del evento"
              value={eventView}
              onChange={go}
              options={[
                { key: 'pagos', label: 'Pagos' },
                { key: 'adendums', label: 'Addendums' },
                { key: 'comprobantes', label: 'Comprobantes' },
              ]}
            />
            {eventView === 'pagos' ? payments : null}
            {eventView === 'adendums' ? <AdendumsTable eventId={event.id} /> : null}
            {eventView === 'comprobantes' ? <ProofsPanel entity={entity} notify={notify} eventId={event.id} /> : null}
          </>
        ) : null}
        {allowed && data && !event ? (
          <>
            <Seg
              label="Secciones de Administración"
              value={view}
              onChange={go}
              options={[
                { key: 'eventos', label: 'Eventos' },
                { key: 'pagos', label: 'Todos los pagos' },
                { key: 'comprobantes', label: 'Comprobantes' },
                { key: 'excel', label: 'Excel' },
              ]}
            />
            {view === 'eventos' ? <EventsWall events={data.events} rows={data.rows} /> : null}
            {view === 'pagos' ? payments : null}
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
            defaultEventId={event?.id ?? ''}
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
