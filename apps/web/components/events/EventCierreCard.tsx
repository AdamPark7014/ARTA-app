'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, userMessage } from '@/lib/api';
import { moneyKpi } from '@/lib/format';
import type { EventCierre } from '@/lib/cierre';
import { Pill, SectionHead, Tile } from '@/components/ui/Lite';

/**
 * Cierre del evento en el Resumen (minuta del 09-12-2026). BORRADOR para revisión de Adam y Arturo: el formato
 * oficial de cierre de Arturo aún no llega. La inversión y los adendums salen solos de las órdenes de compra;
 * la venta, la asistencia y las notas las captura dirección o finanzas, y la IA (Claude) redacta el texto.
 */
export function EventCierreCard({ eventId, flash }: { eventId: string; flash: (text: string, tone?: 'success' | 'error') => void }) {
  const [data, setData] = useState<EventCierre | null>(null);
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState<'save' | 'ai' | null>(null);
  const [form, setForm] = useState({ ticketSales: '', attendance: '', capacity: '', partners: '', postponed: false, notes: '' });

  const load = useCallback(async () => {
    try {
      const d = await api<EventCierre>(`/cierre/event/${eventId}`);
      // Sin la forma esperada (servidor viejo, sin permiso), la tarjeta no sale.
      if (!d || typeof d !== 'object' || !('row' in d) || !d.row) {
        setData(null);
        return;
      }
      setData(d);
      setForm({
        ticketSales: d.closing?.ticketSales != null ? String(d.closing.ticketSales) : '',
        attendance: d.closing?.attendance != null ? String(d.closing.attendance) : '',
        capacity: d.closing?.capacity != null ? String(d.closing.capacity) : '',
        partners: d.closing?.partners ?? '',
        postponed: !!d.closing?.postponed,
        notes: d.closing?.notes ?? '',
      });
    } catch {
      setData(null);
    }
  }, [eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data?.row) return null;
  const { row, closing } = data;

  async function save() {
    setBusy('save');
    try {
      const sales = form.ticketSales.replace(/[$,\s]/g, '');
      const people = form.attendance.replace(/[,\s]/g, '');
      const seats = form.capacity.replace(/[,\s]/g, '');
      const d = await api<EventCierre>(`/cierre/event/${eventId}`, {
        method: 'PUT',
        body: JSON.stringify({
          ticketSales: sales === '' ? null : Number(sales),
          attendance: people === '' ? null : Math.round(Number(people)),
          capacity: seats === '' ? null : Math.round(Number(seats)),
          partners: form.partners,
          postponed: form.postponed,
          notes: form.notes,
        }),
      });
      setData(d);
      setEdit(false);
      flash('Cierre guardado.', 'success');
    } catch (e) {
      flash(userMessage(e, 'guardar el cierre'), 'error');
    } finally {
      setBusy(null);
    }
  }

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
            <Pill tone="quiet">Borrador</Pill> La inversión sale de las órdenes de compra autorizadas o pagadas.
          </>
        }
      >
        {data.canEdit && !edit ? (
          <button className="btn ghost btn-sm" type="button" onClick={() => setEdit(true)}>
            Capturar venta
          </button>
        ) : null}
      </SectionHead>

      <div className="tiles cierre__tiles">
        <Tile label="Venta" value={row.venta == null ? null : moneyKpi(row.venta)} noDataSub="Sin capturar" />
        <Tile label="Inversión" value={moneyKpi(row.inversion)} sub={row.adendums ? `${moneyKpi(row.adendums)} en adendums` : undefined} />
        <Tile
          label="Resultado"
          value={row.resultado == null ? null : moneyKpi(row.resultado)}
          tone={row.resultado == null ? undefined : row.resultado >= 0 ? 'ok' : 'warn'}
          sub={row.nivel ? `Nivel ${row.nivel.toLowerCase()}` : row.estatus}
          noDataSub="Falta la venta"
        />
        <Tile
          label="Asistentes"
          value={row.asistentes == null ? null : row.asistentes.toLocaleString('es-MX')}
          sub={occupancy(row.asistentes, closing?.capacity)}
          noDataSub="Sin capturar"
        />
      </div>

      {Array.isArray(data.adendums) && data.adendums.length > 0 ? (
        <div className="cierre__adendums">
          <strong>Pedido a la boletera (adendums)</strong>
          <ul>
            {data.adendums.map((a) => (
              <li key={a.to}>
                <span>{a.to}</span>
                <span className="cierre__adendum-amt">{moneyKpi(a.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {edit ? (
        <form
          className="cierre__form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label>
            Venta total de boletos (MXN)
            <input inputMode="decimal" value={form.ticketSales} onChange={(e) => setForm({ ...form, ticketSales: e.target.value })} />
          </label>
          <label>
            Asistentes
            <input inputMode="numeric" value={form.attendance} onChange={(e) => setForm({ ...form, attendance: e.target.value })} />
          </label>
          <label>
            Aforo
            <input inputMode="numeric" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
          </label>
          <label className="cierre__notes">
            Socios y porcentajes
            <input placeholder="Ej.: ARTA 60 %, socio local 40 %" value={form.partners} onChange={(e) => setForm({ ...form, partners: e.target.value })} />
          </label>
          <label className="cierre__check">
            <input type="checkbox" checked={form.postponed} onChange={(e) => setForm({ ...form, postponed: e.target.checked })} />
            Se pospuso
          </label>
          <label className="cierre__notes">
            Notas para el cierre
            <textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </label>
          <div className="cierre__actions">
            <button className="btn primary btn-sm" type="submit" disabled={busy !== null}>
              {busy === 'save' ? 'Guardando…' : 'Guardar'}
            </button>
            <button className="btn ghost btn-sm" type="button" onClick={() => setEdit(false)}>
              Cancelar
            </button>
          </div>
        </form>
      ) : closing?.partners ? (
        <p className="cierre__partners">
          <strong>Socios:</strong> {closing.partners}
        </p>
      ) : null}

      <div className="cierre__ai">
        {closing?.aiSummary ? (
          <div className="cierre__text">{closing.aiSummary}</div>
        ) : (
          <p className="muted">Cuando tengas la venta, la IA puede redactar el cierre con estos números.</p>
        )}
        {data.canEdit ? (
          <button
            className="btn btn-sm"
            type="button"
            onClick={() => void writeWithAi()}
            disabled={busy !== null || !data.aiReady}
            title={data.aiReady ? undefined : 'Falta configurar la clave de la API de Claude en el servidor'}
          >
            {busy === 'ai' ? 'Redactando…' : closing?.aiSummary ? 'Volver a redactar con IA' : 'Redactar cierre con IA'}
          </button>
        ) : null}
        {!data.aiReady && data.canEdit ? <p className="muted">La IA todavía no está activada en el servidor.</p> : null}
      </div>
    </section>
  );
}

/** «85 % del aforo de 1,200» cuando hay aforo capturado. */
function occupancy(people: number | null, capacity: number | null | undefined): string | undefined {
  if (!capacity) return undefined;
  if (people == null) return `Aforo de ${capacity.toLocaleString('es-MX')}`;
  return `${Math.round((people / capacity) * 100)} % del aforo de ${capacity.toLocaleString('es-MX')}`;
}
