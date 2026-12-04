'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { money } from '@/components/charts/SparkBars';
import { FigureStrip } from '@/components/ui/FigureStrip';
import { EmptyLite } from '@/components/ui/Lite';
import { ErrorState, Skeleton, useLoad } from '@/components/ui/LoadState';
import { FieldSearch, PageHeader } from '@/components/ui/PageChrome';
import { api } from '@/lib/api';
import { useUser } from '@/lib/user-context';
import { userHasPermission } from '@/lib/access-matrix';
import { shortDate } from '@/lib/format';

type FinanceRow = {
  eventId: string;
  name: string;
  artist?: string | null;
  status: string;
  startsAt?: string | null;
  income: number;
  expense: number;
  net: number;
  marginPct: number | null;
  locked: boolean;
  title?: string | null;
  /** Pagado en órdenes de compra de este evento (un API viejo no lo manda). */
  poPaid?: number;
  poPaidCount?: number;
};

type FinanceAnalytics = {
  totals: {
    income: number;
    expense: number;
    net: number;
    locked: number;
    open: number;
    lossMaking: number;
    poPaid?: number;
    poWithoutExpense?: number;
  };
  byStatus: Record<string, { income: number; expense: number; net: number; count: number }>;
  ranking: FinanceRow[];
  rows: FinanceRow[];
  alerts: Array<{ severity: string; message: string }>;
};

/** La pérdida se escribe «−$34,000», con el signo antes del peso. */
const signed = (v: number) => (v < 0 ? `−${money(Math.abs(v))}` : money(v));

const pct = (v: number | null) => (v == null ? '—' : `${String(v).replace('-', '−')} %`);

const isPoGap = (r: FinanceRow) => (r.poPaid ?? 0) > 0 && r.expense === 0;

const hasRun = (r: FinanceRow) => r.income > 0 || r.expense > 0;

/**
 * Corridas: ingresos, egresos y utilidad de cada evento, según su corrida. No es «Finanzas» (esa es
 * de pagos): así se llama en el menú y así se titula. El renglón entero abre la corrida del evento.
 */
export default function FinancePage() {
  const { entity, user } = useUser();
  const router = useRouter();
  // Sin permiso de corrida no se pide nada: se dice claro en vez de «Algo salió mal».
  const canView = !!user && userHasPermission(user.roleKey, user.permissions, ['corrida.view', 'everything']);
  const load = useLoad(
    () => (canView ? api<FinanceAnalytics>(`/analytics/finance?entity=${entity}`) : Promise.resolve(null)),
    [entity, canView],
  );
  const data = load.status === 'ok' ? load.data ?? null : null;
  const [q, setQ] = useState('');
  const [onlyLoss, setOnlyLoss] = useState(false);
  const [onlyPoGap, setOnlyPoGap] = useState(false);

  const canEdit = !!user && userHasPermission(user.roleKey, user.permissions, ['corrida.edit', 'everything']);

  const all = useMemo(() => data?.ranking || [], [data]);
  const rows = useMemo(() => {
    let list = all;
    if (onlyLoss) list = list.filter((r) => r.net < 0);
    if (onlyPoGap) list = list.filter(isPoGap);
    if (q.trim()) {
      const n = q.toLowerCase();
      list = list.filter((r) => r.name.toLowerCase().includes(n) || (r.artist || '').toLowerCase().includes(n));
    }
    return list;
  }, [all, q, onlyLoss, onlyPoGap]);

  const t = data?.totals;
  const filterActive = onlyLoss || onlyPoGap || !!q.trim();

  function clearFilters() {
    setOnlyLoss(false);
    setOnlyPoGap(false);
    setQ('');
  }

  const withData = all.filter(hasRun);
  const winning = withData.filter((r) => r.net >= 0).length;
  const losing = withData.filter((r) => r.net < 0).length;
  const gaps = all.filter(isPoGap).length;

  /** La frase del encabezado, solo cuando hay corridas: el vacío ya lo explica abajo. */
  const lead =
    data && withData.length ? (
      <>
        <strong>
          {winning} de {withData.length} {withData.length === 1 ? 'evento va' : 'eventos van'} con utilidad.
        </strong>
        {losing ? ` ${losing} ${losing === 1 ? 'va' : 'van'} en pérdida.` : ''}
        {gaps ? (
          <>
            {' '}
            {gaps} {gaps === 1 ? 'pagó' : 'pagaron'} órdenes sin egresos en su corrida.{' '}
            <button
              type="button"
              className="fin-lead__link fin-lead__btn"
              aria-pressed={onlyPoGap}
              onClick={() => setOnlyPoGap((v) => !v)}
            >
              {onlyPoGap ? 'Ver todos' : gaps === 1 ? 'Ver cuál' : 'Ver cuáles'}
            </button>
          </>
        ) : null}
        {canEdit ? '' : ' Solo lectura.'}
      </>
    ) : null;

  /** Las dos barras de cada renglón se miden contra la cifra más grande de la lista. */
  const barMax = Math.max(1, ...rows.map((r) => Math.max(r.income, r.expense)));
  const marginTotal = t && t.income > 0 ? Math.round((t.net / t.income) * 100) : null;
  const sum = rows.reduce(
    (acc, r) => ({ income: acc.income + r.income, expense: acc.expense + r.expense, net: acc.net + r.net }),
    { income: 0, expense: 0, net: 0 },
  );

  const open = (id: string) => router.push(`/events/${id}?tab=finance`);
  /** Toda la fila abre; los enlaces de dentro siguen funcionando solos. */
  function rowClick(e: MouseEvent<HTMLTableRowElement>, id: string) {
    if ((e.target as HTMLElement).closest('a, button')) return;
    open(id);
  }
  function rowKey(e: KeyboardEvent<HTMLTableRowElement>, id: string) {
    if (e.key === 'Enter' && e.target === e.currentTarget) open(id);
  }

  return (
    <AppShell title="Corridas">
      <div className="stack page-workspace fin-page">
        <PageHeader
          title="Corridas"
          pending={load.status === 'loading'}
          lead={lead}
          description={
            load.status === 'error' || load.status === 'empty' || (data && !withData.length)
              ? 'Ingresos, egresos y utilidad de cada evento.'
              : undefined
          }
        />

        {load.status === 'loading' ? (
          <>
            <Skeleton shape="figs" count={4} label="Cargando corridas" />
            <Skeleton shape="table" label="Cargando corridas" />
          </>
        ) : null}

        {user && !canView ? (
          <ErrorState
            title="No tienes acceso a Corridas"
            detail="Las corridas las ven dirección y administración. Pídele acceso a dirección si lo necesitas."
          />
        ) : null}

        {load.status === 'error' ? (
          <ErrorState title="No pudimos cargar las corridas" error={load.error} onRetry={load.reload} />
        ) : null}

        {canView && (load.status === 'empty' || (data && !all.length)) ? (
          <div className="surface fin-empty">
            <EmptyLite icon="≡" title="Aún no hay corridas" text="Se llenan dentro de cada evento, en la pestaña Corrida.">
              <Link className="btn" href="/events?scope=active">
                Abrir eventos activos
              </Link>
            </EmptyLite>
          </div>
        ) : null}

        {data && t && all.length ? (
          <>
            <FigureStrip
              label="Cifras de las corridas"
              items={[
                {
                  label: 'Utilidad',
                  value: signed(t.net),
                  tone: t.net < 0 ? 'danger' : undefined,
                  sub: marginTotal == null ? 'Sin ingresos capturados' : `Margen de ${marginTotal} %`,
                },
                {
                  label: 'Ingresos',
                  value: money(t.income),
                  sub: `${t.open + t.locked} ${t.open + t.locked === 1 ? 'corrida' : 'corridas'} · ${t.locked} ${
                    t.locked === 1 ? 'cerrada' : 'cerradas'
                  }`,
                },
                {
                  label: 'Egresos',
                  value: money(t.expense),
                  sub: t.poPaid ? `Aparte, ${money(t.poPaid)} pagados en OC` : 'Sin contar las órdenes de compra',
                },
                {
                  label: 'En pérdida',
                  value: t.lossMaking,
                  tone: t.lossMaking ? 'danger' : undefined,
                  sub: onlyLoss ? 'Mostrando solo estos' : t.lossMaking ? 'Toca para ver solo estos' : 'Ningún evento',
                  onClick: t.lossMaking || onlyLoss ? () => setOnlyLoss(!onlyLoss) : undefined,
                  pressed: onlyLoss,
                },
              ]}
            />

            <section className="surface fin-board" aria-label="Corridas por evento">
              <div className="fin-board__head">
                <FieldSearch value={q} onChange={setQ} placeholder="Buscar evento o artista…" label="Buscar corrida" maxWidth={320} />
                <span className="fin-legend">
                  <span className="fin-legend__k is-in" aria-hidden /> Ingresos
                  <span className="fin-legend__k is-out" aria-hidden /> Egresos
                  <span className="fin-legend__n">
                    {rows.length} {rows.length === 1 ? 'corrida' : 'corridas'}
                  </span>
                </span>
              </div>

              <div className="dtable-wrap">
                <table className="dtable fin-table dtable--cards">
                  <thead>
                    <tr>
                      <th>Evento</th>
                      <th className="num">Ingresos</th>
                      <th className="num">Egresos</th>
                      <th className="fin-hide-sm">Comparación</th>
                      <th className="num">Utilidad</th>
                      <th className="num fin-hide-sm">Margen</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((e) => {
                      const has = hasRun(e);
                      const loss = e.net < 0;
                      const meta = [shortDate(e.startsAt), e.artist, e.locked ? 'Corrida cerrada' : null].filter(Boolean).join(' · ');
                      return (
                        <tr
                          key={e.eventId}
                          className="fin-row is-link"
                          tabIndex={0}
                          onClick={(ev) => rowClick(ev, e.eventId)}
                          onKeyDown={(ev) => rowKey(ev, e.eventId)}
                        >
                          <td className="card-full fin-cell-who">
                            <Link className="fin-table__name" href={`/events/${e.eventId}?tab=finance`}>
                              {e.name}
                            </Link>
                            {meta ? <div className="fin-table__meta">{meta}</div> : null}
                            {has ? (
                              <span className="fin-bars fin-bars--sm" aria-hidden>
                                <span className="fin-bars__in" style={{ width: `${Math.max(2, (e.income / barMax) * 100)}%` }} />
                                <span className="fin-bars__out" style={{ width: `${Math.max(2, (e.expense / barMax) * 100)}%` }} />
                              </span>
                            ) : null}
                            {isPoGap(e) ? (
                              <div className="fin-table__gap">Pagó {money(e.poPaid ?? 0)} en OC y su corrida no tiene egresos</div>
                            ) : e.poPaid ? (
                              <div className="fin-table__meta">OC pagadas: {money(e.poPaid)}</div>
                            ) : null}
                          </td>
                          <td className="num fin-cell-in" data-label="Ingresos">
                            {has ? money(e.income) : <span className="t-muted">—</span>}
                          </td>
                          <td className="num fin-cell-out" data-label="Egresos">
                            {has ? money(e.expense) : <span className="t-muted">—</span>}
                          </td>
                          <td className="fin-hide-sm">
                            {has ? (
                              <span
                                className="fin-bars"
                                role="img"
                                aria-label={`Ingresos ${money(e.income)}, egresos ${money(e.expense)}`}
                              >
                                <span className="fin-bars__in" style={{ width: `${Math.max(2, (e.income / barMax) * 100)}%` }} />
                                <span className="fin-bars__out" style={{ width: `${Math.max(2, (e.expense / barMax) * 100)}%` }} />
                              </span>
                            ) : (
                              <span className="t-muted t-small">Sin corrida capturada</span>
                            )}
                          </td>
                          <td className={`num fin-table__net fin-cell-net ${loss ? 'is-loss' : ''}`} data-label="Utilidad">
                            {has ? signed(e.net) : <span className="t-muted">Sin corrida</span>}
                            {has ? <span className="fin-cell-net__pct">{pct(e.marginPct)}</span> : null}
                          </td>
                          <td className={`num fin-hide-sm ${loss ? 'fin-table__loss' : 't-muted'}`}>{pct(e.marginPct)}</td>
                        </tr>
                      );
                    })}
                    {rows.length > 1 ? (
                      <tr className="fin-table__total">
                        <td className="card-full">Total</td>
                        <td className="num fin-cell-in" data-label="Ingresos">
                          {money(sum.income)}
                        </td>
                        <td className="num fin-cell-out" data-label="Egresos">
                          {money(sum.expense)}
                        </td>
                        <td className="fin-hide-sm" />
                        <td className={`num fin-cell-net ${sum.net < 0 ? 'is-loss' : ''}`} data-label="Utilidad">
                          {signed(sum.net)}
                        </td>
                        <td className="num fin-hide-sm">{sum.income > 0 ? `${Math.round((sum.net / sum.income) * 100)} %` : '—'}</td>
                      </tr>
                    ) : null}
                    {!rows.length ? (
                      <tr className="fin-none">
                        <td colSpan={6}>
                          <EmptyLite icon="≡" title="Ningún evento coincide" text={filterActive ? 'Cambia la búsqueda o quita el filtro.' : undefined}>
                            {filterActive ? (
                              <button type="button" className="btn ghost btn-sm" onClick={clearFilters}>
                                Quitar filtro
                              </button>
                            ) : null}
                          </EmptyLite>
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
