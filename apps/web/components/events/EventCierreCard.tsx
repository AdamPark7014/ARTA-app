'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, userMessage } from '@/lib/api';
import { moneyExact, moneyKpi } from '@/lib/format';
import { poRubroLabel } from '@/lib/po-rubro';
import type { CierreDetail, EventCierre, Liquidacion, Localidad, Socio } from '@/lib/cierre';
import { Modal } from '@/components/ui/Modal';
import { Pill, SectionHead, Tile } from '@/components/ui/Lite';

/**
 * Cierre del evento en el Resumen. Minuta del 09-12-2026 + Adam 12-12-2026: llevarlo como la hoja de cierre
 * de una boletera o productora profesional. Taquilla por localidad → deducciones → ingreso neto → gastos (OC y
 * adendums) → resultado → reparto a socios, y la liquidación de la boletera (lo que debe depositar a ARTA).
 * Es la propuesta base; se ajusta a lo que pida Arturo. Las cuentas viven en `apps/api/src/cierre/liquidacion.ts`.
 */
export function EventCierreCard({ eventId, flash }: { eventId: string; flash: (text: string, tone?: 'success' | 'error') => void }) {
  const [data, setData] = useState<EventCierre | null>(null);
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState<'save' | 'ai' | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api<EventCierre>(`/cierre/event/${eventId}`);
      // Sin la forma esperada (servidor viejo, sin permiso), la tarjeta no sale.
      setData(d && typeof d === 'object' && 'row' in d && d.row ? d : null);
    } catch {
      setData(null);
    }
  }, [eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data?.row) return null;
  const { row, closing } = data;
  const liq = data.liquidacion;
  const hasSales = (liq?.taquilla.gross ?? row.venta ?? 0) > 0;

  async function writeWithAi() {
    setBusy('ai');
    try {
      setData(await api<EventCierre>(`/cierre/event/${eventId}/ia`, { method: 'POST' }));
      flash('Listo: la IA redactó el cierre.', 'success');
    } catch (e) {
      flash(userMessage(e, 'redactar el cierre con IA'), 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="surface cierre" aria-label="Cierre del evento">
      <SectionHead
        title="Cierre del evento"
        sub={
          <>
            <Pill tone="quiet">Propuesta</Pill> Taquilla, deducciones, gastos de las órdenes de compra y liquidación de la boletera.
          </>
        }
      >
        {data.canEdit ? (
          <button className="btn btn-sm" type="button" onClick={() => setEdit(true)}>
            {hasSales ? 'Editar liquidación' : 'Capturar liquidación'}
          </button>
        ) : null}
      </SectionHead>

      <div className="tiles cierre__tiles">
        <Tile label="Venta bruta" value={hasSales ? moneyKpi(liq?.taquilla.gross ?? row.venta) : null} noDataSub="Sin capturar" />
        <Tile
          label="Ingreso neto"
          value={hasSales && liq ? moneyKpi(liq.ingresos.total) : null}
          sub={liq && liq.deducciones.total ? `${moneyKpi(liq.deducciones.total)} en deducciones` : undefined}
          noDataSub="Falta la venta"
        />
        <Tile label="Gastos" value={moneyKpi(liq?.gastos.total ?? row.inversion)} sub={row.adendums ? `${moneyKpi(row.adendums)} en addendums` : undefined} />
        <Tile
          label="Resultado"
          value={row.resultado == null ? null : moneyKpi(row.resultado)}
          tone={row.resultado == null ? undefined : row.resultado >= 0 ? 'ok' : 'warn'}
          sub={row.nivel ? `Asistencia ${row.nivel.toLowerCase()}` : row.estatus}
          noDataSub="Falta la venta"
        />
      </div>

      {liq && hasSales ? <Cascada liq={liq} /> : null}

      {liq && liq.taquilla.localidades.length ? <Taquilla liq={liq} /> : null}

      {liq?.indicadores && hasSales ? <Indicadores liq={liq} /> : null}

      <div className="cierre__pair">
        {liq && hasSales ? <Boletera liq={liq} /> : null}
        {liq && liq.socios.length ? <Socios liq={liq} /> : null}
      </div>

      {liq && liq.gastos.rubros.length ? <Gastos liq={liq} /> : null}

      {closing?.notes ? <p className="cierre__partners">{closing.notes}</p> : null}

      <div className="cierre__ai">
        {closing?.aiSummary ? (
          <div className="cierre__text">{closing.aiSummary}</div>
        ) : (
          <p className="muted">Con la liquidación capturada, la IA redacta el cierre para dirección.</p>
        )}
        {data.canEdit ? (
          <button
            className="btn ghost btn-sm"
            type="button"
            onClick={() => void writeWithAi()}
            disabled={busy !== null || !data.aiReady}
            title={data.aiReady ? undefined : 'Falta configurar la clave de la API de Claude en el servidor'}
          >
            {busy === 'ai' ? 'Redactando…' : closing?.aiSummary ? 'Volver a redactar con IA' : 'Redactar cierre con IA'}
          </button>
        ) : null}
      </div>

      {edit ? (
        <LiquidacionForm
          eventId={eventId}
          data={data}
          onClose={() => setEdit(false)}
          onSaved={(d) => {
            setData(d);
            setEdit(false);
            flash('Liquidación guardada.', 'success');
          }}
          onError={(text) => flash(text, 'error')}
        />
      ) : null}
    </section>
  );
}

/** De la venta bruta al resultado, en barras: cada paso resta o suma. */
function Cascada({ liq }: { liq: Liquidacion }) {
  const d = liq.deducciones;
  const steps: { label: string; amount: number; kind: 'total' | 'minus' | 'plus' }[] = [
    { label: 'Venta bruta', amount: liq.taquilla.gross, kind: 'total' },
    { label: 'IVA', amount: d.iva, kind: 'minus' },
    { label: 'Impuesto sobre espectáculos', amount: d.showTax, kind: 'minus' },
    { label: 'Comisión de la boletera', amount: d.boletera, kind: 'minus' },
    { label: 'Comisión bancaria', amount: d.bank, kind: 'minus' },
    { label: 'Derechos de autor', amount: d.authors, kind: 'minus' },
    { label: 'Patrocinios', amount: liq.ingresos.sponsorship, kind: 'plus' },
    { label: 'Otros ingresos', amount: liq.ingresos.other, kind: 'plus' },
    { label: 'Gastos (órdenes y addendums)', amount: liq.gastos.total, kind: 'minus' },
  ].filter((s) => s.kind === 'total' || s.amount > 0) as { label: string; amount: number; kind: 'total' | 'minus' | 'plus' }[];
  const top = Math.max(liq.taquilla.gross + liq.ingresos.sponsorship + liq.ingresos.other, liq.gastos.total, 1);
  let level = 0;
  const bars = steps.map((s) => {
    const from = s.kind === 'total' ? 0 : s.kind === 'plus' ? level : level - s.amount;
    level = s.kind === 'total' ? s.amount : s.kind === 'plus' ? level + s.amount : level - s.amount;
    return { ...s, from };
  });
  const min = Math.min(0, ...bars.map((b) => b.from), liq.resultado);
  const span = top - min || 1;
  const x = (v: number) => `${((v - min) / span) * 100}%`;
  const w = (v: number) => `${(Math.abs(v) / span) * 100}%`;
  return (
    <div className="cierre-cascada" aria-label="De la venta al resultado">
      {bars.map((b) => (
        <div className={`cierre-cascada__row is-${b.kind}`} key={b.label}>
          <span className="cierre-cascada__label">{b.label}</span>
          <span className="cierre-cascada__track">
            <span className="cierre-cascada__bar" style={{ left: x(b.from), width: w(b.amount) }} />
          </span>
          <span className="cierre-cascada__amt">
            {b.kind === 'minus' ? '−' : b.kind === 'plus' ? '+' : ''}
            {moneyExact(b.amount)}
          </span>
        </div>
      ))}
      <div className={`cierre-cascada__row is-result ${liq.resultado < 0 ? 'is-neg' : ''}`}>
        <span className="cierre-cascada__label">Resultado</span>
        <span className="cierre-cascada__track">
          <span
            className="cierre-cascada__bar"
            style={{ left: x(Math.min(0, liq.resultado)), width: w(liq.resultado) }}
          />
        </span>
        <span className="cierre-cascada__amt">{moneyExact(liq.resultado)}</span>
      </div>
    </div>
  );
}

function Taquilla({ liq }: { liq: Liquidacion }) {
  const t = liq.taquilla;
  return (
    <div className="cierre-block">
      <div className="cierre-block__head">
        <strong>Taquilla por localidad</strong>
        <span className="muted">
          {t.issued.toLocaleString('es-MX')} boletos ({t.courtesies.toLocaleString('es-MX')} cortesías)
          {t.capacity ? ` · ${Math.round((t.occupancy ?? 0) * 100)} % del aforo de ${t.capacity.toLocaleString('es-MX')}` : ''}
          {t.scanned != null ? ` · entraron ${t.scanned.toLocaleString('es-MX')}` : ''}
          {t.averagePrice ? ` · precio promedio ${moneyExact(t.averagePrice)}` : ''}
        </span>
      </div>
      <ul className="cierre-locs">
        {t.localidades.map((l) => (
          <li key={l.name}>
            <span className="cierre-locs__name">
              {l.name}
              <small>
                {l.sold.toLocaleString('es-MX')} vendidos{l.courtesies ? ` + ${l.courtesies} cortesías` : ''}
                {l.capacity ? ` de ${l.capacity.toLocaleString('es-MX')}` : ''} · {moneyExact(l.price)}
              </small>
            </span>
            <span className="cierre-locs__track" aria-hidden>
              <span className="cierre-locs__sold" style={{ width: `${pctOf(l.sold, l.capacity || l.issued)}%` }} />
              <span className="cierre-locs__court" style={{ width: `${pctOf(l.courtesies, l.capacity || l.issued)}%` }} />
            </span>
            <span className="cierre-locs__amt">
              {moneyExact(l.gross)}
              {l.occupancy != null ? <small>{Math.round(l.occupancy * 100)} %</small> : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Indicadores de la hoja de cierre: lo que dirección mira para decidir si repetir el show. */
function Indicadores({ liq }: { liq: Liquidacion }) {
  const i = liq.indicadores!;
  const t = liq.taquilla;
  const beat = i.breakEvenTickets != null && t.sold >= i.breakEvenTickets;
  const items = [
    { label: 'Boleto promedio', value: t.averagePrice == null ? '—' : moneyExact(t.averagePrice), sub: 'Venta bruta entre vendidos' },
    { label: 'Neto por boleto', value: i.netPerTicket == null ? '—' : moneyExact(i.netPerTicket), sub: 'Lo que queda tras deducciones' },
    { label: 'Costo por asistente', value: i.costPerAttendee == null ? '—' : moneyExact(i.costPerAttendee), sub: 'Gastos entre los que entraron' },
    {
      label: 'Punto de equilibrio',
      value: i.breakEvenTickets == null ? '—' : `${i.breakEvenTickets.toLocaleString('es-MX')} boletos`,
      sub:
        i.breakEvenTickets == null
          ? 'Falta la venta'
          : `${i.breakEvenOccupancy != null ? `${Math.round(i.breakEvenOccupancy * 100)} % del aforo · ` : ''}${beat ? 'se superó' : 'no se alcanzó'}`,
      tone: i.breakEvenTickets == null ? '' : beat ? 'is-ok' : 'is-warn',
    },
  ];
  return (
    <ul className="cierre-kpis" aria-label="Indicadores">
      {items.map((k) => (
        <li key={k.label} className={k.tone || ''}>
          <span>{k.label}</span>
          <strong>{k.value}</strong>
          <small>{k.sub}</small>
        </li>
      ))}
    </ul>
  );
}

function Boletera({ liq }: { liq: Liquidacion }) {
  const b = liq.boletera;
  return (
    <div className="cierre-block cierre-deposit">
      <strong>Liquidación de la boletera</strong>
      <dl>
        <div>
          <dt>Venta bruta</dt>
          <dd>{moneyExact(b.gross)}</dd>
        </div>
        <div>
          <dt>Comisiones e impuesto que retiene</dt>
          <dd>−{moneyExact(b.retained)}</dd>
        </div>
        <div>
          <dt>Addendums que paga por ARTA</dt>
          <dd>−{moneyExact(b.adendums)}</dd>
        </div>
        {b.advances ? (
          <div>
            <dt>Anticipos ya entregados</dt>
            <dd>−{moneyExact(b.advances)}</dd>
          </div>
        ) : null}
      </dl>
      <div className={`cierre-deposit__total ${b.deposit < 0 ? 'is-neg' : ''}`}>
        <span>{b.deposit < 0 ? 'ARTA le debe a la boletera' : 'La boletera deposita a ARTA'}</span>
        <strong>{moneyExact(Math.abs(b.deposit))}</strong>
      </div>
      {liq.deducciones.iva ? <p className="muted cierre-deposit__iva">IVA por enterar al SAT: {moneyExact(liq.deducciones.iva)}</p> : null}
    </div>
  );
}

function Socios({ liq }: { liq: Liquidacion }) {
  return (
    <div className="cierre-block">
      <strong>Reparto entre socios</strong>
      {Math.round(liq.sociosPct) !== 100 ? <p className="fx-problem">Los porcentajes suman {liq.sociosPct} %, no 100 %.</p> : null}
      <ul className="cierre-socios">
        {liq.socios.map((s) => (
          <li key={s.name}>
            <span>{s.name}</span>
            <span className="cierre-socios__track" aria-hidden>
              <span style={{ width: `${Math.min(s.pct, 100)}%` }} />
            </span>
            <span className="cierre-socios__amt">
              {moneyExact(s.amount)} <small>{s.pct} %</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Gastos({ liq }: { liq: Liquidacion }) {
  const top = Math.max(...liq.gastos.rubros.map((r) => r.amount), 1);
  return (
    <div className="cierre-block">
      <div className="cierre-block__head">
        <strong>Gastos por rubro</strong>
        <span className="muted">Órdenes de compra autorizadas o pagadas · {moneyExact(liq.gastos.total)}</span>
      </div>
      <ul className="cierre-socios">
        {liq.gastos.rubros.map((r) => (
          <li key={r.rubro}>
            <span>{r.rubro === 'adendums' ? 'Addendums (paga la boletera)' : poRubroLabel(r.rubro)}</span>
            <span className="cierre-socios__track is-cost" aria-hidden>
              <span style={{ width: `${(r.amount / top) * 100}%` }} />
            </span>
            <span className="cierre-socios__amt">{moneyExact(r.amount)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function pctOf(part: number, whole: number): number {
  return whole ? Math.min(100, (part / whole) * 100) : 0;
}

type LocRow = { name: string; capacity: string; sold: string; courtesies: string; price: string };
type SocioRow = { name: string; pct: string };

const toText = (v: number | null | undefined) => (v == null || v === 0 ? '' : String(v));
const toNum = (v: string) => {
  const x = Number(v.replace(/[$,%\s]/g, ''));
  return Number.isFinite(x) && x > 0 ? x : 0;
};
const toNumOrNull = (v: string) => (v.trim() === '' ? null : toNum(v));

/** Ventana para capturar la liquidación, en el orden de una hoja de cierre de taquilla. */
function LiquidacionForm({
  eventId,
  data,
  onClose,
  onSaved,
  onError,
}: {
  eventId: string;
  data: EventCierre;
  onClose: () => void;
  onSaved: (d: EventCierre) => void;
  onError: (text: string) => void;
}) {
  const d: CierreDetail = data.closing?.detail ?? {};
  const [locs, setLocs] = useState<LocRow[]>(
    d.localidades?.length
      ? d.localidades.map((l) => ({
          name: l.name,
          capacity: toText(l.capacity),
          sold: toText(l.sold),
          courtesies: toText(l.courtesies),
          price: toText(l.price),
        }))
      : [{ name: 'General', capacity: '', sold: '', courtesies: '', price: '' }],
  );
  const [f, setF] = useState({
    vatIncluded: d.vatIncluded !== false,
    showTaxPct: toText(d.showTaxPct),
    boleteraPct: toText(d.boleteraPct),
    bankPct: toText(d.bankPct),
    authorsPct: toText(d.authorsPct),
    sponsorship: toText(d.sponsorship),
    otherIncome: toText(d.otherIncome),
    advances: toText(d.advances),
    scanned: toText(d.scanned),
    notes: data.closing?.notes ?? '',
    postponed: !!data.closing?.postponed,
  });
  const [socios, setSocios] = useState<SocioRow[]>(
    d.socios?.length ? d.socios.map((s) => ({ name: s.name, pct: toText(s.pct) })) : [{ name: 'ARTA', pct: '100' }],
  );
  const [busy, setBusy] = useState(false);

  const gross = locs.reduce((s, l) => s + toNum(l.sold) * toNum(l.price), 0);
  const sociosPct = socios.reduce((s, x) => s + toNum(x.pct), 0);
  const setLoc = (i: number, patch: Partial<LocRow>) => setLocs(locs.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const setSocio = (i: number, patch: Partial<SocioRow>) => setSocios(socios.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const localidades: Localidad[] = locs
        .filter((l) => l.name.trim() || toNum(l.sold))
        .map((l) => ({ name: l.name.trim() || 'Localidad', capacity: toNum(l.capacity), sold: toNum(l.sold), courtesies: toNum(l.courtesies), price: toNum(l.price) }));
      const detail: CierreDetail = {
        localidades,
        vatIncluded: f.vatIncluded,
        showTaxPct: toNumOrNull(f.showTaxPct),
        boleteraPct: toNumOrNull(f.boleteraPct),
        bankPct: toNumOrNull(f.bankPct),
        authorsPct: toNumOrNull(f.authorsPct),
        sponsorship: toNumOrNull(f.sponsorship),
        otherIncome: toNumOrNull(f.otherIncome),
        advances: toNumOrNull(f.advances),
        scanned: toNumOrNull(f.scanned),
        socios: socios.filter((s) => s.name.trim()).map<Socio>((s) => ({ name: s.name.trim(), pct: toNum(s.pct) })),
      };
      const capacity = localidades.reduce((s, l) => s + l.capacity, 0);
      const issued = localidades.reduce((s, l) => s + l.sold + l.courtesies, 0);
      const saved = await api<EventCierre>(`/cierre/event/${eventId}`, {
        method: 'PUT',
        body: JSON.stringify({
          ticketSales: localidades.length ? Math.round(gross * 100) / 100 : null,
          attendance: detail.scanned != null ? Math.round(detail.scanned) : issued || null,
          capacity: capacity || null,
          partners: detail.socios?.map((s) => `${s.name} ${s.pct} %`).join(', ') || null,
          postponed: f.postponed,
          notes: f.notes,
          detail,
        }),
      });
      onSaved(saved);
    } catch (err) {
      onError(userMessage(err, 'guardar la liquidación'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title="Liquidación del evento"
      size="lg"
      className="liq-modal"
      onClose={onClose}
      footer={
        <>
          <span className="adf-total liq-total">
            {moneyExact(gross)} <small>de venta bruta</small>
          </span>
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" form="liq-form" className="btn" disabled={busy} aria-busy={busy || undefined}>
            {busy ? 'Guardando…' : 'Guardar liquidación'}
          </button>
        </>
      }
    >
      <form id="liq-form" className="liq" onSubmit={save}>
        <fieldset className="liq__group">
          <legend>1. Taquilla por localidad</legend>
          <div className="liq__locs" role="table">
            <div className="liq__loc liq__loc--head" role="row">
              <span>Localidad</span>
              <span>Aforo</span>
              <span>Vendidos</span>
              <span>Cortesías</span>
              <span>Precio</span>
              <span aria-hidden />
            </div>
            {locs.map((l, i) => (
              <div className="liq__loc" role="row" key={i}>
                <input className="field" aria-label="Localidad" placeholder="VIP, Preferente, General…" value={l.name} onChange={(e) => setLoc(i, { name: e.target.value })} />
                <label className="liq__cell">
                  <span className="liq__cap" aria-hidden>Aforo</span>
                  <input className="field" aria-label="Aforo" inputMode="numeric" value={l.capacity} onChange={(e) => setLoc(i, { capacity: e.target.value })} />
                </label>
                <label className="liq__cell">
                  <span className="liq__cap" aria-hidden>Vendidos</span>
                  <input className="field" aria-label="Vendidos" inputMode="numeric" value={l.sold} onChange={(e) => setLoc(i, { sold: e.target.value })} />
                </label>
                <label className="liq__cell">
                  <span className="liq__cap" aria-hidden>Cortesías</span>
                  <input className="field" aria-label="Cortesías" inputMode="numeric" value={l.courtesies} onChange={(e) => setLoc(i, { courtesies: e.target.value })} />
                </label>
                <label className="liq__cell">
                  <span className="liq__cap" aria-hidden>Precio</span>
                  <input className="field" aria-label="Precio" inputMode="decimal" placeholder="$" value={l.price} onChange={(e) => setLoc(i, { price: e.target.value })} />
                </label>
                <button type="button" className="btn-quiet" aria-label={`Quitar ${l.name || 'localidad'}`} onClick={() => setLocs(locs.filter((_, j) => j !== i))} disabled={locs.length === 1}>
                  ✕
                </button>
              </div>
            ))}
          </div>
          <button type="button" className="btn ghost btn-sm" onClick={() => setLocs([...locs, { name: '', capacity: '', sold: '', courtesies: '', price: '' }])}>
            Agregar localidad
          </button>
          <label className="liq__inline">
            <span>Personas que entraron (escaneados)</span>
            <input className="field" inputMode="numeric" placeholder="Opcional" value={f.scanned} onChange={(e) => setF({ ...f, scanned: e.target.value })} />
          </label>
        </fieldset>

        <fieldset className="liq__group">
          <legend>2. Deducciones</legend>
          <label className="liq__check">
            <input type="checkbox" checked={f.vatIncluded} onChange={(e) => setF({ ...f, vatIncluded: e.target.checked })} />
            El precio del boleto incluye IVA (16 %)
          </label>
          <div className="liq__grid">
            <Pct label="Impuesto sobre espectáculos" value={f.showTaxPct} onChange={(v) => setF({ ...f, showTaxPct: v })} />
            <Pct label="Comisión de la boletera" value={f.boleteraPct} onChange={(v) => setF({ ...f, boleteraPct: v })} />
            <Pct label="Comisión bancaria" value={f.bankPct} onChange={(v) => setF({ ...f, bankPct: v })} />
            <Pct label="Derechos de autor" value={f.authorsPct} onChange={(v) => setF({ ...f, authorsPct: v })} />
          </div>
        </fieldset>

        <fieldset className="liq__group">
          <legend>3. Otros ingresos y boletera</legend>
          <div className="liq__grid">
            <Money label="Patrocinios" value={f.sponsorship} onChange={(v) => setF({ ...f, sponsorship: v })} />
            <Money label="Otros (alimentos, mercancía)" value={f.otherIncome} onChange={(v) => setF({ ...f, otherIncome: v })} />
            <Money label="Anticipos que ya dio la boletera" value={f.advances} onChange={(v) => setF({ ...f, advances: v })} />
          </div>
          <p className="muted">Los gastos y los addendums salen solos de las órdenes de compra autorizadas o pagadas.</p>
        </fieldset>

        <fieldset className="liq__group">
          <legend>4. Socios</legend>
          {socios.map((s, i) => (
            <div className="liq__socio" key={i}>
              <input className="field" aria-label="Socio" placeholder="Nombre del socio" value={s.name} onChange={(e) => setSocio(i, { name: e.target.value })} />
              <span className="adf__money">
                <input className="field" aria-label={`Porcentaje de ${s.name || 'socio'}`} inputMode="decimal" value={s.pct} onChange={(e) => setSocio(i, { pct: e.target.value })} />
                <span aria-hidden>%</span>
              </span>
              <button type="button" className="btn-quiet" aria-label="Quitar socio" onClick={() => setSocios(socios.filter((_, j) => j !== i))} disabled={socios.length === 1}>
                ✕
              </button>
            </div>
          ))}
          <div className="liq__socio-foot">
            <button type="button" className="btn ghost btn-sm" onClick={() => setSocios([...socios, { name: '', pct: '' }])}>
              Agregar socio
            </button>
            <span className={Math.round(sociosPct) === 100 ? 'muted' : 'fx-problem'}>Suman {sociosPct} %</span>
          </div>
        </fieldset>

        <fieldset className="liq__group">
          <legend>5. Notas</legend>
          <label className="liq__check">
            <input type="checkbox" checked={f.postponed} onChange={(e) => setF({ ...f, postponed: e.target.checked })} />
            El evento se pospuso
          </label>
          <textarea className="field" rows={3} placeholder="Lo que dirección debe saber del cierre" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </fieldset>
      </form>
    </Modal>
  );
}

function Pct({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="liq__field">
      <span>{label}</span>
      <span className="adf__money">
        <input className="field" inputMode="decimal" placeholder="0" value={value} onChange={(e) => onChange(e.target.value)} />
        <span aria-hidden>%</span>
      </span>
    </label>
  );
}

function Money({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="liq__field">
      <span>{label}</span>
      <span className="adf__money">
        <span aria-hidden>$</span>
        <input className="field" inputMode="decimal" placeholder="0.00" value={value} onChange={(e) => onChange(e.target.value)} />
      </span>
    </label>
  );
}
