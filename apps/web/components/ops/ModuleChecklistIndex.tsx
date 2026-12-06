'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { canEditEventInfo } from '@arta/rbac';
import { AppShell } from '@/components/app-shell/AppShell';
import { FigureStrip, type Figure } from '@/components/ui/FigureStrip';
import { EmptyLite } from '@/components/ui/Lite';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { FieldCheck, FieldSearch, FieldSelect, PageHeader } from '@/components/ui/PageChrome';
import { api, userMessage } from '@/lib/api';
import { useStickyState } from '@/lib/use-sticky-state';
import { useUser } from '@/lib/user-context';
import { RISK_LABEL } from '@/lib/risk-labels';

type ChecklistData = {
  sections?: Array<{
    id: string;
    items: Array<{ id: string; label: string; value?: string | number | null; done?: boolean }>;
  }>;
};

type OpsRow = {
  checklistId: string;
  title: string;
  progressPct: number;
  templateKey: string;
  deliveredAt?: string | null;
  authorizedAt?: string | null;
  lastEditedAt?: string | null;
  lastEditedBy?: string | null;
  dataJson?: ChecklistData;
  risk: 'critical' | 'watch' | 'healthy';
  daysToShow: number | null;
  event: {
    id: string;
    name: string;
    artist?: string | null;
    status: string;
    startsAt?: string | null;
  };
};

type OpsResponse = {
  kpis: {
    total: number;
    avgProgress: number;
    incomplete: number;
    pendingAuth: number;
    critical: number;
    authorized: number;
  };
  byRisk: { critical: number; watch: number; healthy: number };
  rows: OpsRow[];
};

type FieldSpec = { id: string; label: string; sectionId?: string };

type SortKey = 'risk' | 'progress' | 'show';

type RiskFilter = 'all' | 'critical' | 'watch' | 'healthy';

/** Firmas: todo, solo lo que falta por autorizar, o solo lo ya autorizado. */
type SignFilter = 'all' | 'pending' | 'authorized';

type Props = {
  title: string;
  description: string;
  hint?: string;
  templateKeys: string[];
  titleMatch?: RegExp;
  fields?: FieldSpec[];
};

function signatureLabel(row: OpsRow) {
  if (row.authorizedAt) return 'Autorizado';
  if (row.deliveredAt) return 'Por autorizar';
  return 'En llenado';
}

/** Cuándo es el evento, en palabras: «hoy», «en 12 días», «ya pasó». */
function whenLabel(days: number | null) {
  if (days === null) return 'Sin fecha';
  if (days < 0) return 'Ya pasó';
  if (days === 0) return 'Hoy';
  if (days === 1) return 'Mañana';
  return `En ${days} días`;
}

const RISK_TEXT: Record<OpsRow['risk'], string> = RISK_LABEL;

function pickValue(data: ChecklistData | undefined, field: FieldSpec) {
  for (const s of data?.sections || []) {
    if (field.sectionId && s.id !== field.sectionId) continue;
    const it = s.items.find((i) => i.id === field.id);
    if (!it) continue;
    const value = it.value === null || it.value === undefined || String(it.value).trim() === '' ? null : it.value;
    if (value !== null) return value;
    return it.done ? 'Sí' : '—';
  }
  return '—';
}

/** `?riesgo=critical|warning`: quien llega desde Riesgo ve el módulo ya filtrado. */
function riskFromParam(value: string | null): RiskFilter | null {
  if (value === 'critical') return 'critical';
  if (value === 'warning' || value === 'watch') return 'watch';
  if (value === 'healthy') return 'healthy';
  return null;
}

/** `?estado=incompletos|firma|autorizados`: el mismo filtro que los KPI, pero desde la liga. */
function stateFromParam(value: string | null): { incomplete: boolean; sign: SignFilter } | null {
  if (value === 'incompletos') return { incomplete: true, sign: 'all' };
  if (value === 'firma') return { incomplete: false, sign: 'pending' };
  if (value === 'autorizados') return { incomplete: false, sign: 'authorized' };
  return null;
}

/** `useSearchParams` (el filtro con el que se llega desde Riesgo) pide Suspense en el build. */
export function ModuleChecklistIndex(props: Props) {
  return (
    <Suspense
      fallback={
        <AppShell title={props.title}>
          <div className="page-workspace stack">
            <Skeleton shape="table" count={6} label={`Cargando ${props.title.toLowerCase()}`} />
          </div>
        </AppShell>
      }
    >
      <ModuleChecklistIndexInner {...props} />
    </Suspense>
  );
}

function ModuleChecklistIndexInner({ title, description, templateKeys, fields = [] }: Props) {
  const { entity, user } = useUser();
  const params = useSearchParams();
  const riesgoParam = params?.get('riesgo') ?? null;
  const estadoParam = params?.get('estado') ?? null;
  const [data, setData] = useState<OpsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [q, setQ] = useState('');
  const [riskFilter, setRiskFilter] = useState<RiskFilter>(() => riskFromParam(riesgoParam) ?? 'all');
  const [onlyIncomplete, setOnlyIncomplete] = useState(() => stateFromParam(estadoParam)?.incomplete ?? false);
  const [signFilter, setSignFilter] = useState<SignFilter>(() => stateFromParam(estadoParam)?.sign ?? 'all');
  const [sort, setSort] = useStickyState<SortKey>('ops.sort', 'risk');

  // La liga manda sobre el filtro local: otra fila de Riesgo (otro `?riesgo=`) cambia la tabla
  // sin recargar, y volver al módulo sin parámetros la deja completa.
  useEffect(() => {
    setRiskFilter(riskFromParam(riesgoParam) ?? 'all');
  }, [riesgoParam]);
  useEffect(() => {
    const state = stateFromParam(estadoParam);
    setOnlyIncomplete(state?.incomplete ?? false);
    setSignFilter(state?.sign ?? 'all');
  }, [estadoParam]);

  const keysParam = templateKeys.join(',');

  async function load() {
    setLoading(true);
    setLoadError('');
    try {
      const res = await api<OpsResponse>(`/analytics/ops?entity=${entity}&keys=${encodeURIComponent(keysParam)}`);
      setData({ ...res, rows: Array.isArray(res?.rows) ? res.rows : [] });
    } catch (e) {
      setLoadError(userMessage(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError('');
    api<OpsResponse>(`/analytics/ops?entity=${entity}&keys=${encodeURIComponent(keysParam)}`)
      .then((res) => {
        if (alive) setData({ ...res, rows: Array.isArray(res?.rows) ? res.rows : [] });
      })
      .catch((e) => {
        if (alive) setLoadError(userMessage(e));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [entity, keysParam]);

  const rows = useMemo(() => {
    let list = data?.rows || [];
    if (riskFilter !== 'all') list = list.filter((r) => r.risk === riskFilter);
    if (onlyIncomplete) list = list.filter((r) => r.progressPct < 100);
    if (signFilter === 'pending') list = list.filter((r) => !!r.deliveredAt && !r.authorizedAt);
    if (signFilter === 'authorized') list = list.filter((r) => !!r.authorizedAt);
    if (q.trim()) {
      const needle = q.toLowerCase();
      list = list.filter(
        (r) =>
          r.event.name.toLowerCase().includes(needle) ||
          (r.event.artist || '').toLowerCase().includes(needle) ||
          r.title.toLowerCase().includes(needle),
      );
    }
    // Ordenar del lado del cliente: la lista cabe entera y así el orden se
    // recuerda entre visitas sin pedirle nada más al servidor.
    return [...list].sort((a, b) => {
      if (sort === 'progress') return a.progressPct - b.progressPct;
      if (sort === 'show') {
        const av = a.daysToShow ?? 9999;
        const bv = b.daysToShow ?? 9999;
        return av - bv;
      }
      const rank = { critical: 0, watch: 1, healthy: 2 } as const;
      return rank[a.risk] - rank[b.risk] || a.progressPct - b.progressPct;
    });
  }, [data, q, riskFilter, onlyIncomplete, signFilter, sort]);

  const entityName = entity === 'ARTA' ? 'Arta' : 'Auditorio';
  const all = data?.rows || [];
  const filterActive = riskFilter !== 'all' || onlyIncomplete || signFilter !== 'all' || !!q.trim();
  const extraFilters = (riskFilter !== 'all' ? 1 : 0) + (onlyIncomplete ? 1 : 0) + (signFilter !== 'all' ? 1 : 0);
  const noData = !loading && !loadError && all.length === 0;
  // «Nuevo evento» solo a quien puede crearlo (mismo candado que el menú y Eventos → Nuevo).
  const canCreate = !!user && canEditEventInfo(user, entity);
  const noun = title.toLowerCase();

  // Las cifras salen de las filas para que el número del mosaico sea el mismo que el filtro enseña.
  const count = {
    total: all.length,
    critical: all.filter((r) => r.risk === 'critical').length,
    pending: all.filter((r) => !!r.deliveredAt && !r.authorizedAt).length,
    incomplete: all.filter((r) => r.progressPct < 100).length,
    avg: all.length ? Math.round(all.reduce((s, r) => s + r.progressPct, 0) / all.length) : 0,
  };

  function clearFilters() {
    setRiskFilter('all');
    setOnlyIncomplete(false);
    setSignFilter('all');
    setQ('');
  }

  const lead =
    data && all.length ? (
      <>
        <strong>
          {count.critical} {count.critical === 1 ? 'crítico' : 'críticos'}
        </strong>{' '}
        de {count.total} {count.total === 1 ? 'formato' : 'formatos'} en {entityName}.
      </>
    ) : undefined;

  return (
    <AppShell title={title}>
      <div className="page-workspace stack op-module">
        <PageHeader title={title} description={description} lead={lead} pending={loading && !data} />

        {loadError ? (
          <ErrorState title={`No pudimos cargar ${noun}`} detail={loadError} onRetry={load} />
        ) : loading && !data ? (
          <>
            <Skeleton shape="figs" count={4} label="Cargando cifras" />
            <Skeleton shape="table" count={5} label={`Cargando ${noun}`} />
          </>
        ) : noData ? (
          <div className="eq-tile">
            <EmptyLite
              icon="▤"
              title={`Aún no hay formatos de ${noun} en ${entityName}`}
              text={
                canCreate
                  ? 'Se crean solos con cada evento nuevo; aquí verás su avance y sus firmas.'
                  : `Se crean solos con cada evento; aparecerán aquí en cuanto haya uno en ${entityName}.`
              }
            >
              {canCreate ? (
                <Link className="btn" href="/events/new">
                  Nuevo evento
                </Link>
              ) : null}
            </EmptyLite>
          </div>
        ) : (
          <>
            <FigureStrip
              label={`Cifras de ${noun}`}
              items={
                [
                  {
                    label: 'Críticos',
                    value: count.critical,
                    ink: true,
                    sub: riskFilter === 'critical' ? 'Mostrando solo estos' : count.critical ? 'Atender primero' : 'Nada crítico',
                    onClick: () => setRiskFilter(riskFilter === 'critical' ? 'all' : 'critical'),
                    pressed: riskFilter === 'critical',
                  },
                  {
                    label: 'Por autorizar',
                    value: count.pending,
                    sub: signFilter === 'pending' ? 'Mostrando solo estos' : 'Falta la firma',
                    onClick: () => setSignFilter(signFilter === 'pending' ? 'all' : 'pending'),
                    pressed: signFilter === 'pending',
                  },
                  {
                    label: 'Incompletos',
                    value: count.incomplete,
                    sub: onlyIncomplete ? 'Mostrando solo estos' : 'Bajo 100 %',
                    onClick: () => setOnlyIncomplete((v) => !v),
                    pressed: onlyIncomplete,
                  },
                  { label: 'Avance medio', value: `${count.avg} %`, meter: count.avg },
                ] satisfies Figure[]
              }
            />

            <div className="eq-tools op-tools" role="search">
              <FieldSearch value={q} onChange={setQ} placeholder={`Buscar evento o artista`} label={`Buscar en ${noun}`} maxWidth={360} />
              <FieldSelect
                value={sort}
                onChange={(v) => setSort(v as SortKey)}
                label="Ordenar registros"
                options={[
                  { value: 'risk', label: 'Riesgo primero' },
                  { value: 'progress', label: 'Menor avance' },
                  { value: 'show', label: 'Evento más cercano' },
                ]}
              />
              <details className="op-filters">
                <summary className="btn ghost">
                  Filtros{extraFilters ? <span className="eq-fold__count">{extraFilters}</span> : null}
                </summary>
                <div className="op-filters__panel">
                  <FieldSelect
                    value={riskFilter}
                    onChange={(v) => setRiskFilter(v as RiskFilter)}
                    label="Filtrar por riesgo"
                    options={[
                      { value: 'all', label: 'Cualquier riesgo' },
                      { value: 'critical', label: 'Crítico' },
                      { value: 'watch', label: 'Por revisar' },
                      { value: 'healthy', label: 'Al día' },
                    ]}
                  />
                  <FieldSelect
                    value={signFilter}
                    onChange={(v) => setSignFilter(v as SignFilter)}
                    label="Filtrar por firmas"
                    options={[
                      { value: 'all', label: 'Cualquier firma' },
                      { value: 'pending', label: 'Por autorizar' },
                      { value: 'authorized', label: 'Autorizados' },
                    ]}
                  />
                  <FieldCheck checked={onlyIncomplete} onChange={setOnlyIncomplete} label="Solo incompletos" />
                </div>
              </details>
              {filterActive ? (
                <span className="eq-tools__meta">
                  {rows.length} de {all.length}
                  <button className="btn-quiet" type="button" onClick={clearFilters}>
                    Limpiar
                  </button>
                </span>
              ) : null}
            </div>

            <div className="eq-tile">
              {!rows.length ? (
                <EmptyLite icon="≡" title="Nada coincide con estos filtros" text="Prueba con otro nombre o limpia los filtros.">
                  <button className="btn ghost" type="button" onClick={clearFilters}>
                    Limpiar filtros
                  </button>
                </EmptyLite>
              ) : (
                <table className="eq-table op-table">
                  <thead>
                    <tr>
                      <th scope="col">Evento</th>
                      <th scope="col" className="eq-hide-phone">
                        Riesgo
                      </th>
                      {fields.map((f) => (
                        <th scope="col" key={f.id} className="eq-hide-phone op-table__field">
                          {f.label}
                        </th>
                      ))}
                      <th scope="col">Avance</th>
                      <th scope="col" className="eq-hide-phone">
                        Firma
                      </th>
                      <th scope="col" className="eq-hide-phone">
                        Última edición
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr
                        key={r.checklistId}
                        className="eq-row op-row is-link"
                        data-href={`/events/${r.event.id}?tab=checklists&checklist=${r.checklistId}`}
                      >
                        <td className="eq-row__who">
                          <span className="eq-row__copy">
                            <Link
                              className="eq-row__name op-row__link"
                              href={`/events/${r.event.id}?tab=checklists&checklist=${r.checklistId}`}
                              title={r.event.name}
                            >
                              {r.event.name}
                            </Link>
                            <span className="eq-row__mail">
                              {[r.event.artist, whenLabel(r.daysToShow)].filter(Boolean).join(' · ')}
                            </span>
                            {r.risk !== 'healthy' ? (
                              <span className={`eq-state eq-state--${r.risk === 'critical' ? 'ink' : 'quiet'} eq-only-phone`}>
                                <i aria-hidden />
                                {RISK_TEXT[r.risk]}
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td className="eq-hide-phone">
                          <span className={`eq-state eq-state--${r.risk === 'critical' ? 'ink' : r.risk === 'watch' ? 'quiet' : 'ok'}`}>
                            <i aria-hidden />
                            {RISK_TEXT[r.risk]}
                          </span>
                        </td>
                        {fields.map((f) => (
                          <td key={f.id} className="eq-row__ent eq-hide-phone op-table__field">
                            {String(pickValue(r.dataJson, f))}
                          </td>
                        ))}
                        <td className="op-progress">
                          <span className="op-progress__bar" aria-hidden>
                            <i style={{ width: `${Math.max(0, Math.min(100, r.progressPct))}%` }} />
                          </span>
                          <span className="op-progress__pct">{r.progressPct} %</span>
                        </td>
                        <td className="eq-row__ent eq-hide-phone">{signatureLabel(r)}</td>
                        <td className="eq-row__ent eq-hide-phone">
                          {r.lastEditedBy || '—'}
                          {r.lastEditedAt ? (
                            <span className="eq-row__sub">{new Date(r.lastEditedAt).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}</span>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
