'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { EmptyLite, ReviewPill, Seg, Tile } from '@/components/ui/Lite';
import { MonthCalendar, type CalendarItem } from '@/components/ui/MonthCalendar';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { FieldSearch, FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { api, userMessage } from '@/lib/api';
import { campaignRowsFrom, campaignTotals } from '@/lib/campaign-concepts';
import { mxn } from '@/lib/price-list';
import { REVIEW_APPROVER_ROLES, REVIEW_LABELS, reviewStep, type ReviewStep } from '@/lib/review-flow';
import { useUser } from '@/lib/user-context';
import type { CampaignData } from '@/components/events/event-detail.types';
import { eventDate, moneyKpi } from '@/lib/format';

type CampaignRow = {
  id: string;
  eventId: string;
  status?: string;
  authorized: boolean;
  dataJson?: CampaignData | null;
  event: {
    id: string;
    name: string;
    entity: string;
    status: string;
    startsAt?: string | null;
    endsAt?: string | null;
    venue?: string | null;
  };
};

type Section = 'all' | ReviewStep;

function ChevronIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden focusable="false">
      <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Campañas del portafolio (junta 11-09-2026): estado de cada una, totales
 * interno/externo y un calendario con lo que corre cada día. Desde el
 * 23-10-2026 también el ahorro (total externo − total interno).
 */
export default function CampaignsPage() {
  const { user, entity } = useUser();
  const [rows, setRows] = useState<CampaignRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [authorizing, setAuthorizing] = useState<string | null>(null);
  const [section, setSection] = useState<Section>('all');
  const [view, setView] = useState<'lista' | 'calendario'>('lista');
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<{ text: string; variant: 'success' | 'error' } | null>(null);
  const canApprove = REVIEW_APPROVER_ROLES.has(user?.roleKey || '');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api<CampaignRow[]>('/campaigns');
      setRows(data.filter((r) => r.event.entity === entity));
    } catch (e) {
      // La falla se pinta en el lugar de la lista con «Reintentar», nunca como cifras en $0 ni «Sin campañas».
      setLoadError(e);
    } finally {
      setLoading(false);
    }
  }, [entity]);

  useEffect(() => {
    load().catch(console.error);
  }, [load]);

  const enriched = useMemo(
    () =>
      rows.map((r) => {
        const concepts = campaignRowsFrom(r.dataJson?.concepts);
        return { ...r, step: reviewStep(r.status, r.authorized), concepts, totals: campaignTotals(concepts) };
      }),
    [rows],
  );

  const counts = useMemo(() => {
    const c: Record<Section, number> = { all: enriched.length, DRAFT: 0, REVIEW: 0, AUTHORIZED: 0, PAID: 0 };
    for (const r of enriched) c[r.step] += 1;
    return c;
  }, [enriched]);

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    return enriched
      .filter((r) => section === 'all' || r.step === section)
      .filter((r) => !n || r.event.name.toLowerCase().includes(n) || r.concepts.some((c) => c.concept.toLowerCase().includes(n)))
      .sort((a, b) => new Date(a.event.startsAt || 0).getTime() - new Date(b.event.startsAt || 0).getTime());
  }, [enriched, section, q]);

  const calendarItems = useMemo<CalendarItem[]>(() => {
    const items: CalendarItem[] = [];
    for (const r of filtered) {
      const href = `/events/${r.event.id}?tab=campaign`;
      if (r.event.startsAt) {
        items.push({ key: `show-${r.id}`, label: r.event.name, from: r.event.startsAt, tone: 'show', href });
      }
      r.concepts.forEach((c, i) => {
        if (c.from || c.to) {
          items.push({
            key: `${r.id}-${i}`,
            label: `${c.concept} · ${r.event.name}`,
            from: (c.from || c.to)!,
            to: c.to || c.from,
            tone: 'run',
            href,
          });
        }
      });
    }
    return items;
  }, [filtered]);

  const inReview = enriched.filter((r) => r.step === 'REVIEW');
  const reviewTotal = inReview.reduce((acc, r) => acc + r.totals.interno, 0);
  const authorizedTotal = enriched
    .filter((r) => r.step === 'AUTHORIZED')
    .reduce((s, r) => s + r.totals.interno, 0);
  const paidTotal = enriched.filter((r) => r.step === 'PAID').reduce((s, r) => s + r.totals.interno, 0);
  // Junta 23-10-2026: ahorro = total externo − total interno, de las campañas con conceptos.
  const priced = enriched.filter((r) => r.concepts.length);
  const savingsTotal = priced.reduce((s, r) => s + r.totals.ahorro, 0);

  async function authorize(r: CampaignRow) {
    setAuthorizing(r.id);
    try {
      await api(`/campaigns/event/${r.event.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: 'AUTHORIZED', scope: 'campaign' }),
      });
      setMsg({ text: `${r.event.name}: campaña autorizada`, variant: 'success' });
      await load();
    } catch (e) {
      setMsg({ text: userMessage(e, 'autorizar la campaña'), variant: 'error' });
    } finally {
      setAuthorizing(null);
    }
  }

  const ready = !loading && !loadError;
  const firstReview = inReview[0];

  return (
    <AppShell title="Campañas">
      <div className="sx-stack page-workspace">
        <PageHeader
          title="Campañas"
          pending={loading}
          description={ready ? `${entity === 'ARTA' ? 'Arta' : 'Auditorio'} · ${enriched.length} campaña${enriched.length === 1 ? '' : 's'}` : undefined}
        >
          {ready && enriched.length ? (
            <FieldSearch value={q} onChange={setQ} placeholder="Buscar evento o concepto…" label="Buscar campaña" maxWidth={260} />
          ) : null}
        </PageHeader>

        {msg ? (
          <FlashMessage variant={msg.variant} onDismiss={() => setMsg(null)}>
            {msg.text}
          </FlashMessage>
        ) : null}

        {loading ? (
          <>
            <Skeleton shape="figs" label="Cargando cifras de campañas" />
            <Skeleton shape="table" count={4} label="Cargando campañas" />
          </>
        ) : loadError ? (
          <ErrorState title="No pudimos cargar las campañas" error={loadError} onRetry={load} />
        ) : !enriched.length ? (
          <div className="surface">
            <EmptyLite
              icon="✦"
              title="Aún no hay campañas"
              text="Las campañas se arman dentro de cada evento, en Venta › Campaña. Cuando haya una, aquí verás su estado y su costo."
            >
              <Link className="btn btn-sm" href="/events">
                Ir a eventos
              </Link>
            </EmptyLite>
          </div>
        ) : (
          <>
            <div className="tiles cmps-tiles">
              <div className="tile tile--ink cmps-ink">
                <span className="tile__label">Por autorizar</span>
                <span className="tile__value">{inReview.length ? moneyKpi(reviewTotal) : 'Nada'}</span>
                <span className="tile__sub">
                  {inReview.length === 1 && firstReview
                    ? `${firstReview.event.name} espera tu autorización`
                    : inReview.length
                      ? `${inReview.length} campañas esperan autorización`
                      : 'Ninguna campaña espera autorización'}
                </span>
                {inReview.length ? (
                  <span className="cmps-ink__actions">
                    {canApprove && inReview.length === 1 && firstReview ? (
                      <button
                        className="cmps-ink__go"
                        type="button"
                        disabled={authorizing === firstReview.id}
                        onClick={() => void authorize(firstReview)}
                      >
                        {authorizing === firstReview.id ? 'Autorizando…' : 'Autorizar'}
                      </button>
                    ) : (
                      <button className="cmps-ink__go" type="button" aria-pressed={section === 'REVIEW'} onClick={() => setSection('REVIEW')}>
                        Ver cuáles
                      </button>
                    )}
                  </span>
                ) : null}
              </div>
              <Tile
                label="Autorizado sin pagar"
                value={moneyKpi(authorizedTotal)}
                sub={`${counts.AUTHORIZED} ${counts.AUTHORIZED === 1 ? 'campaña' : 'campañas'} · costo interno`}
                onClick={() => setSection('AUTHORIZED')}
              />
              <Tile
                label="Pagado"
                value={moneyKpi(paidTotal)}
                sub={`${counts.PAID} ${counts.PAID === 1 ? 'campaña' : 'campañas'} · costo interno`}
                onClick={() => setSection('PAID')}
              />
              <Tile
                label="Ahorro (cliente − interno)"
                value={moneyKpi(savingsTotal)}
                tone={savingsTotal < 0 ? 'warn' : undefined}
                sub={`${priced.length} ${priced.length === 1 ? 'campaña con conceptos' : 'campañas con conceptos'}`}
              />
            </div>

            <div className="toolbar-row cmps-toolbar">
              <Seg
                label="Estado"
                value={section}
                onChange={setSection}
                options={[
                  { key: 'all', label: 'Todas', count: counts.all },
                  { key: 'DRAFT', label: REVIEW_LABELS.DRAFT, count: counts.DRAFT },
                  { key: 'REVIEW', label: 'Por autorizar', count: counts.REVIEW },
                  { key: 'AUTHORIZED', label: 'Autorizadas', count: counts.AUTHORIZED },
                  { key: 'PAID', label: 'Pagadas', count: counts.PAID },
                ]}
              />
              <Seg
                label="Vista"
                value={view}
                onChange={setView}
                options={[
                  { key: 'lista', label: 'Lista' },
                  { key: 'calendario', label: 'Calendario' },
                ]}
              />
            </div>

            {view === 'calendario' ? (
              <MonthCalendar items={calendarItems} />
            ) : !filtered.length ? (
              <div className="surface">
                <EmptyLite
                  icon="✦"
                  title={q.trim() ? 'Sin coincidencias' : 'Nada en esta sección'}
                  text={q.trim() ? `Ninguna campaña coincide con «${q.trim()}».` : 'Prueba con otro estado.'}
                >
                  <button
                    className="btn ghost btn-sm"
                    type="button"
                    onClick={() => {
                      setQ('');
                      setSection('all');
                    }}
                  >
                    Ver todas
                  </button>
                </EmptyLite>
              </div>
            ) : (
              <section className="surface cmps-list-wrap" aria-label="Campañas">
                <table className="dtable campaigns-list">
                  <thead>
                    <tr>
                      <th scope="col">Evento</th>
                      <th scope="col" className="num">
                        Conceptos
                      </th>
                      <th scope="col" className="num">
                        Interno
                      </th>
                      <th scope="col" className="num">
                        Al cliente
                      </th>
                      <th scope="col" className="num" title="Total al cliente − total interno">
                        Ahorro
                      </th>
                      <th scope="col">Estado</th>
                      <th scope="col" className="col-act">
                        <span className="sr-only">Acciones</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((r) => {
                      const href = `/events/${r.event.id}?tab=campaign`;
                      return (
                        <tr key={r.id} className="cmps-row is-link" data-href={href}>
                          <td className="cmps-row__ev">
                            <Link className="cmps-row__link" href={href}>
                              {r.event.name}
                            </Link>
                            <div className="cmps-row__meta">
                              {eventDate(r.event.startsAt) || 'Sin fecha'}
                              <span className="cmps-row__phone">
                                {' · '}
                                {r.concepts.length} {r.concepts.length === 1 ? 'concepto' : 'conceptos'}
                              </span>
                            </div>
                          </td>
                          <td className="num cmps-row__n">{r.concepts.length}</td>
                          <td className="num cmps-row__int">{mxn(r.totals.interno)}</td>
                          <td className="num cmps-row__ext">{mxn(r.totals.externo)}</td>
                          <td className="num cmps-row__sav">{r.concepts.length ? mxn(r.totals.ahorro) : <span className="is-muted">—</span>}</td>
                          <td className="cmps-row__state">
                            <ReviewPill step={r.step} />
                          </td>
                          <td className="col-act cmps-row__act">
                            {canApprove && r.step === 'REVIEW' ? (
                              <button
                                className="btn ghost btn-sm"
                                type="button"
                                disabled={authorizing === r.id}
                                aria-label={`Autorizar la campaña de ${r.event.name}`}
                                onClick={() => void authorize(r)}
                              >
                                {authorizing === r.id ? 'Autorizando…' : 'Autorizar'}
                              </button>
                            ) : null}
                            <Link className="cmps-row__go" href={href} aria-label={`Ver / Editar la campaña de ${r.event.name}`}>
                              <ChevronIcon />
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
