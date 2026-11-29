'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { FigureStrip, type Figure } from '@/components/ui/FigureStrip';
import { EmptyLite } from '@/components/ui/Lite';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { PageHeader } from '@/components/ui/PageChrome';
import { api, userMessage } from '@/lib/api';
import { useUser } from '@/lib/user-context';
import { RISK_LABEL, RISK_PLURAL, type RiskLevel } from '@/lib/risk-labels';

const MODULES: Array<{ key: string; label: string; href: string; keys: string }> = [
  { key: 'hospitality', label: 'Hospedaje', href: '/hospitality', keys: 'HOSPEDAJE' },
  { key: 'transport', label: 'Transportación', href: '/transport', keys: 'TRANSPORTACION' },
  { key: 'catering', label: 'Catering', href: '/catering', keys: 'CATERING' },
  { key: 'press', label: 'Rueda de prensa', href: '/press', keys: 'RUEDA_PRENSA' },
  { key: 'arts', label: 'Artes', href: '/arts', keys: 'ARTES_SHOWS' },
  { key: 'pendones', label: 'Pendones', href: '/pendones', keys: 'PENDONES' },
];

type OpsRow = {
  templateKey: string;
  progressPct: number;
  deliveredAt?: string | null;
  authorizedAt?: string | null;
  risk: RiskLevel;
};

type ModuleRow = {
  key: string;
  label: string;
  href: string;
  total: number;
  critical: number;
  watch: number;
  healthy: number;
  incomplete: number;
  pendingAuth: number;
  avgProgress: number;
};

/** Qué áreas se enseñan: todas, o solo las que tienen críticos, incompletos o firmas pendientes. */
type View = 'all' | 'critical' | 'incomplete' | 'pendingAuth';

const VIEW_LABEL: Record<View, string> = {
  all: 'formatos',
  critical: 'críticos',
  incomplete: 'incompletos',
  pendingAuth: 'firmas pendientes',
};

function matchesView(r: ModuleRow, view: View) {
  if (view === 'all') return true;
  if (view === 'critical') return r.critical > 0;
  if (view === 'incomplete') return r.incomplete > 0;
  return r.pendingAuth > 0;
}

/**
 * La fila lleva al módulo filtrado en lo mismo que se está mirando: críticos (`?riesgo=`), firmas
 * o incompletos (`?estado=`). Sin filtro la fila enseña totales, así que el módulo abre completo.
 */
function moduleHref(r: ModuleRow, view: View) {
  if (view === 'critical' && r.critical > 0) return `${r.href}?riesgo=critical`;
  if (view === 'pendingAuth' && r.pendingAuth > 0) return `${r.href}?estado=firma`;
  if (view === 'incomplete' && r.incomplete > 0) return `${r.href}?estado=incompletos`;
  return r.href;
}

/** Cifras por área con las mismas reglas que el API (`opsDiscipline`), a partir de sus filas. */
function summarize(rows: OpsRow[]): ModuleRow[] {
  return MODULES.map((m) => {
    const mine = rows.filter((r) => r.templateKey === m.keys);
    return {
      key: m.key,
      label: m.label,
      href: m.href,
      total: mine.length,
      critical: mine.filter((r) => r.risk === 'critical').length,
      watch: mine.filter((r) => r.risk === 'watch').length,
      healthy: mine.filter((r) => r.risk === 'healthy').length,
      incomplete: mine.filter((r) => r.progressPct < 100).length,
      pendingAuth: mine.filter((r) => r.deliveredAt && !r.authorizedAt).length,
      avgProgress: mine.length ? Math.round(mine.reduce((s, r) => s + r.progressPct, 0) / mine.length) : 0,
    };
  });
}

export default function RiskWorkspacePage() {
  const { entity, user } = useUser();
  const [rows, setRows] = useState<ModuleRow[] | null>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState<View>('all');

  // Una sola llamada con las seis plantillas (antes, una por área): la pantalla espera un viaje, no seis.
  const load = useCallback(async () => {
    setError('');
    const res = await api<{ rows?: OpsRow[] }>(
      `/analytics/ops?entity=${entity}&keys=${encodeURIComponent(MODULES.map((m) => m.keys).join(','))}`,
    );
    return summarize(Array.isArray(res?.rows) ? res.rows : []);
  }, [entity]);

  const reload = useCallback(async () => {
    try {
      setRows(await load());
    } catch (e) {
      setError(userMessage(e));
    }
  }, [load]);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    setRows(null);
    setError('');
    load()
      .then((r) => alive && setRows(r))
      .catch((e) => alive && setError(userMessage(e)));
    return () => {
      alive = false;
    };
  }, [user, load]);

  const totals = useMemo(
    () =>
      (rows ?? []).reduce(
        (acc, r) => ({
          critical: acc.critical + r.critical,
          incomplete: acc.incomplete + r.incomplete,
          pendingAuth: acc.pendingAuth + r.pendingAuth,
          total: acc.total + r.total,
          criticalAreas: acc.criticalAreas + (r.critical ? 1 : 0),
        }),
        { critical: 0, incomplete: 0, pendingAuth: 0, total: 0, criticalAreas: 0 },
      ),
    [rows],
  );

  const ranked = useMemo(
    () => [...(rows ?? [])].filter((r) => r.total > 0).sort((a, b) => b.critical - a.critical || a.avgProgress - b.avgProgress),
    [rows],
  );
  const visible = useMemo(() => ranked.filter((r) => matchesView(r, view)), [ranked, view]);

  /** Una cifra se toca para filtrar y otra vez para quitar el filtro. */
  const toggleView = (next: View) => setView((cur) => (cur === next ? 'all' : next));
  const pressedSub = (v: View, fallback: string) => (view === v ? 'Mostrando solo estas áreas' : fallback);

  return (
    <AppShell title="Riesgo">
      <div className="stack page-workspace op-risk">
        <PageHeader
          title="Riesgo"
          description="Riesgo operativo por área, a partir del avance de los formatos de cada evento."
          pending={!rows && !error}
          lead={
            rows && totals.total ? (
              <>
                <strong>
                  {totals.critical} {totals.critical === 1 ? 'formato crítico' : 'formatos críticos'}
                </strong>{' '}
                de {totals.total}.
              </>
            ) : undefined
          }
        >
          <Link className="btn ghost" href="/events">
            Ver eventos
          </Link>
        </PageHeader>

        {error ? (
          <ErrorState title="No pudimos calcular el riesgo" detail={error} onRetry={reload} />
        ) : !rows ? (
          <>
            <Skeleton shape="figs" count={3} label="Calculando el riesgo" />
            <Skeleton shape="list" count={6} label="Cargando áreas" />
          </>
        ) : !totals.total ? (
          <div className="eq-tile">
            <EmptyLite
              icon="▤"
              title="Aún no hay formatos que medir"
              text="Se crean solos con cada evento; en cuanto haya uno verás aquí qué área va atrasada."
            >
              <Link className="btn ghost" href="/events">
                Ir a Eventos
              </Link>
            </EmptyLite>
          </div>
        ) : (
          <>
            <FigureStrip
              label="Cifras de riesgo"
              items={
                [
                  {
                    label: 'Críticos',
                    value: totals.critical,
                    ink: true,
                    sub: pressedSub(
                      'critical',
                      totals.critical ? `en ${totals.criticalAreas} ${totals.criticalAreas === 1 ? 'área' : 'áreas'}` : 'Nada crítico',
                    ),
                    onClick: () => toggleView('critical'),
                    pressed: view === 'critical',
                  },
                  {
                    label: 'Incompletos',
                    value: totals.incomplete,
                    sub: pressedSub('incomplete', 'bajo 100 %'),
                    onClick: () => toggleView('incomplete'),
                    pressed: view === 'incomplete',
                  },
                  {
                    label: 'Firmas pendientes',
                    value: totals.pendingAuth,
                    sub: pressedSub('pendingAuth', 'entregados sin autorizar'),
                    onClick: () => toggleView('pendingAuth'),
                    pressed: view === 'pendingAuth',
                  },
                ] satisfies Figure[]
              }
            />

            <section className="eq-tile op-areas" aria-label="Riesgo por área">
              {!visible.length ? (
                <EmptyLite icon="✓" title={`Ningún área tiene ${VIEW_LABEL[view]}`} text="Nada en ese estado ahora.">
                  <button className="btn ghost" type="button" onClick={() => setView('all')}>
                    Ver todas las áreas
                  </button>
                </EmptyLite>
              ) : (
                <ul className="op-list">
                  {visible.map((r) => (
                    <li key={r.key}>
                      <Link className="op-area" href={moduleHref(r, view)}>
                        <span className="op-area__main">
                          <span className="op-area__name">{r.label}</span>
                          <span className="op-area__meta">
                            {r.critical ? (
                              <strong>
                                {r.critical} {r.critical === 1 ? 'crítico' : 'críticos'}
                              </strong>
                            ) : (
                              'Nada crítico'
                            )}{' '}
                            de {r.total} · {r.incomplete} {r.incomplete === 1 ? 'incompleto' : 'incompletos'}
                            {r.pendingAuth ? ` · ${r.pendingAuth} por autorizar` : ''}
                          </span>
                        </span>
                        <span
                          className="op-split"
                          role="img"
                          aria-label={`${r.critical} ${RISK_PLURAL.critical}, ${r.watch} ${RISK_PLURAL.watch} y ${r.healthy} ${RISK_PLURAL.healthy}`}
                        >
                          {r.critical ? <i className="op-split__crit" style={{ flexGrow: r.critical }} /> : null}
                          {r.watch ? <i className="op-split__watch" style={{ flexGrow: r.watch }} /> : null}
                          {r.healthy ? <i className="op-split__ok" style={{ flexGrow: r.healthy }} /> : null}
                        </span>
                        <span className="op-area__pct">
                          <strong>{r.avgProgress} %</strong>
                          <span>avance</span>
                        </span>
                        <span className="op-area__go" aria-hidden>
                          <svg viewBox="0 0 24 24" width="16" height="16">
                            <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <p className="op-legend" aria-hidden>
              <span>
                <i className="op-split__crit" /> {RISK_LABEL.critical}
              </span>
              <span>
                <i className="op-split__watch" /> {RISK_LABEL.watch}
              </span>
              <span>
                <i className="op-split__ok" /> {RISK_LABEL.healthy}
              </span>
            </p>
          </>
        )}
      </div>
    </AppShell>
  );
}
