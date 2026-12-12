'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/app-shell/AppShell';
import { EmptyLite, Pill } from '@/components/ui/Lite';
import { ErrorState, Skeleton, useLoad } from '@/components/ui/LoadState';
import { PageHeader } from '@/components/ui/PageChrome';
import { api, userMessage } from '@/lib/api';
import { eventDate, moneyKpi } from '@/lib/format';
import { canViewClosing, type Concentrado } from '@/lib/cierre';
import { useUser } from '@/lib/user-context';

/**
 * Concentrado anual (minuta del 09-12-2026). BORRADOR: ciudad, auditorio, fecha, estatus, nivel (alta / media /
 * baja por resultado económico), venta, inversión y resultado de cada evento del año, con un análisis de la IA.
 */
export default function ConcentradoPage() {
  const { entity, user } = useUser();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [ai, setAi] = useState<{ text?: string; error?: string; busy?: boolean }>({});
  const allowed = canViewClosing(user);
  const data = useLoad(
    () => (allowed ? api<Concentrado>(`/cierre/concentrado?entity=${entity}&year=${year}`) : Promise.resolve(null)),
    [entity, year, allowed],
  );

  async function analyze() {
    setAi({ busy: true });
    try {
      const r = await api<{ text: string }>(`/cierre/concentrado/ia?entity=${entity}&year=${year}`, { method: 'POST' });
      setAi({ text: r.text });
    } catch (e) {
      setAi({ error: userMessage(e, 'analizar el año con IA') });
    }
  }

  const c = data.data && Array.isArray(data.data.rows) ? data.data : null;
  return (
    <AppShell title="Concentrado del año">
      <div className="sx-stack page-workspace">
        <PageHeader title={`Concentrado ${year}`} lead="Cada evento del año con su venta, inversión y resultado.">
          <label className="conc__year">
            <span className="sr-only">Año</span>
            <select
              value={year}
              onChange={(e) => {
                setYear(Number(e.target.value));
                setAi({});
              }}
            >
              {[thisYear + 1, thisYear, thisYear - 1, thisYear - 2].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </label>
          <Link className="btn ghost btn-sm" href="/events?scope=past">
            Eventos pasados
          </Link>
        </PageHeader>

        {!allowed ? (
          <div className="surface">
            <EmptyLite icon="—" title="Solo dirección y finanzas" text="El concentrado lo ven dirección y quien lleva las finanzas." />
          </div>
        ) : data.status === 'error' && !c ? (
          <ErrorState title="No pudimos cargar el concentrado" detail="Inténtalo otra vez." onRetry={data.reload} />
        ) : !c ? (
          <Skeleton shape="list" count={6} label="Cargando concentrado" />
        ) : (
          <>
            <p className="conc__counts">
              <Pill tone="quiet">Borrador</Pill> {c.counts.total} eventos: {c.counts.Realizado} realizados, {c.counts.Cancelado}{' '}
              cancelados, {c.counts.Pospuesto} pospuestos y {c.counts['Por realizar']} por realizar.
              {c.totals.sinVenta ? ` ${c.totals.sinVenta} ${c.totals.sinVenta === 1 ? 'realizado' : 'realizados'} aún sin venta capturada.` : ''}
            </p>
            <div className="surface conc__wrap">
              <table className="conc__table">
                <thead>
                  <tr>
                    <th>Evento</th>
                    <th>Fecha</th>
                    <th>Ciudad</th>
                    <th>Auditorio</th>
                    <th>Estatus</th>
                    <th>Nivel</th>
                    <th className="num">Venta</th>
                    <th className="num">Inversión</th>
                    <th className="num">Resultado</th>
                  </tr>
                </thead>
                <tbody>
                  {c.rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <Link href={`/events/${r.id}`}>{r.name}</Link>
                      </td>
                      <td data-label="Fecha">{r.startsAt ? eventDate(r.startsAt) : '—'}</td>
                      <td data-label="Ciudad">{r.city ?? '—'}</td>
                      <td data-label="Auditorio">{r.venue ?? '—'}</td>
                      <td data-label="Estatus">{r.estatus}</td>
                      <td data-label="Nivel">{r.nivel ?? '—'}</td>
                      <td className="num" data-label="Venta">{r.venta == null ? '—' : moneyKpi(r.venta)}</td>
                      <td className="num" data-label="Inversión">{moneyKpi(r.inversion)}</td>
                      <td data-label="Resultado" className={`num${r.resultado != null && r.resultado < 0 ? ' conc__neg' : ''}`}>
                        {r.resultado == null ? '—' : moneyKpi(r.resultado)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th colSpan={6}>Total del año</th>
                    <th className="num" data-label="Venta">{moneyKpi(c.totals.venta)}</th>
                    <th className="num" data-label="Inversión">{moneyKpi(c.totals.inversion)}</th>
                    <th className="num" data-label="Resultado">{moneyKpi(c.totals.resultado)}</th>
                  </tr>
                </tfoot>
              </table>
            </div>
            <section className="surface cierre__ai" aria-label="Análisis del año">
              <strong>Análisis con IA</strong>
              {ai.text ? <div className="cierre__text">{ai.text}</div> : null}
              {ai.error ? <p className="conc__neg">{ai.error}</p> : null}
              <button className="btn btn-sm" type="button" onClick={() => void analyze()} disabled={ai.busy || !c.aiReady}>
                {ai.busy ? 'Analizando…' : 'Analizar el año con IA'}
              </button>
              {!c.aiReady ? <p className="muted">La IA todavía no está activada en el servidor.</p> : null}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
