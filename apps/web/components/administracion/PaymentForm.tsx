'use client';

import { useRef, useState, type FormEvent } from 'react';
import { focusFirstInvalid } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { askConfirm } from '@/components/ui/AskDialog';
import { api, userMessage } from '@/lib/api';
import { mxn } from '@/lib/price-list';
import type { PaymentRow, PaymentsData } from './types';

function today() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Un pago (minuta del 14-12-2026): evento, concepto, monto, de qué caja salió, a quién se le debe, quién entregó
 * el dinero y cuándo. De una orden o addendum, el evento, concepto y monto ya vienen puestos.
 */
export function PaymentForm({
  row,
  data,
  entity,
  defaultEventId,
  signerName,
  onClose,
  onSaved,
}: {
  row: PaymentRow | null;
  data: PaymentsData;
  entity: string;
  defaultEventId: string;
  signerName: string;
  onClose: () => void;
  onSaved: (text: string) => void;
}) {
  const fromEvent = !!row && row.source !== 'MANUAL';
  const [eventId, setEventId] = useState(row ? (row.event?.id ?? '') : defaultEventId);
  const [concept, setConcept] = useState(row?.concept ?? '');
  const [amount, setAmount] = useState(row ? String(row.amount || '') : '');
  const [owedTo, setOwedTo] = useState(row?.owedTo ?? '');
  const [cashBox, setCashBox] = useState(row?.cashBox ?? '');
  const [delivered, setDelivered] = useState(!!row?.deliveredAt);
  const [deliveredBy, setDeliveredBy] = useState(row?.deliveredBy ?? signerName);
  const [deliveredAt, setDeliveredAt] = useState(row?.deliveredAt?.slice(0, 10) ?? today());
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const formRef = useRef<HTMLFormElement>(null);

  const value = Math.round(Number(amount.replace(/[^\d.]/g, '')) * 100) / 100;
  const problems: Record<string, string> = {
    concept: !fromEvent && concept.trim().length < 3 ? 'Escribe el concepto' : '',
    amount: !fromEvent && !(value > 0) ? 'Escribe el monto' : '',
    owedTo: owedTo.trim().length < 3 ? 'Escribe a quién se le debe' : '',
    cashBox: delivered && !cashBox ? 'Elige de qué caja salió' : '',
    deliveredBy: delivered && !deliveredBy.trim() ? 'Escribe quién entregó el dinero' : '',
    deliveredAt: delivered && !deliveredAt ? 'Elige la fecha de entrega' : '',
  };
  const bad = (k: string) => (tried && problems[k] ? true : undefined);
  const say = (k: string) => (bad(k) ? <small className="fx-problem">{problems[k]}</small> : null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (Object.values(problems).some(Boolean)) {
      setTried(true);
      requestAnimationFrame(() => focusFirstInvalid(formRef.current));
      return;
    }
    setBusy(true);
    setError('');
    const control = {
      cashBox: cashBox || null,
      owedTo: owedTo.trim(),
      deliveredBy: delivered ? deliveredBy.trim() : null,
      deliveredAt: delivered ? deliveredAt : null,
    };
    try {
      if (fromEvent) {
        await api(`/administracion/pagos/orden/${row.id}`, { method: 'PUT', body: JSON.stringify(control) });
      } else {
        await api(row ? `/administracion/pagos/${row.id}` : '/administracion/pagos', {
          method: row ? 'PATCH' : 'POST',
          body: JSON.stringify({ ...control, entity, eventId: eventId || null, concept: concept.trim(), amount: value }),
        });
      }
      onSaved(delivered ? `Entrega a ${owedTo.trim()} registrada.` : `Pago a ${owedTo.trim()} guardado.`);
    } catch (err) {
      setError(userMessage(err, 'guardar el pago'));
      setBusy(false);
    }
  }

  async function remove() {
    if (!row || !(await askConfirm({ title: '¿Eliminar este pago?', body: `${row.concept}, ${mxn(row.amount)}.`, danger: true }))) return;
    setBusy(true);
    try {
      await api(`/administracion/pagos/${row.id}`, { method: 'DELETE' });
      onSaved('Pago eliminado.');
    } catch (err) {
      setError(userMessage(err, 'eliminar el pago'));
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title={fromEvent ? row.concept : row ? 'Editar pago' : 'Registrar pago'}
      description={fromEvent ? `${row.event?.name ?? 'Evento'}, ${mxn(row.amount)}` : undefined}
      onClose={() => (busy ? undefined : onClose())}
      busy={busy}
      size="md"
      className="oc-modal adm-modal"
      footer={
        <>
          {row && !fromEvent ? (
            <button type="button" className="btn-quiet adm-modal__del" disabled={busy} onClick={() => void remove()}>
              Eliminar
            </button>
          ) : null}
          <button type="button" className="btn ghost" disabled={busy} onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="adm-pago" className="btn" disabled={busy} aria-busy={busy || undefined}>
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
        </>
      }
    >
      <form id="adm-pago" ref={formRef} className="fx oc-form" onSubmit={submit} noValidate>
        {fromEvent ? null : (
          <>
            <label className="fx-field">
              <span>Evento</span>
              <select className="field" value={eventId} onChange={(e) => setEventId(e.target.value)}>
                <option value="">Sin evento (gasto general)</option>
                {data.events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="adf__grid">
              <label className="fx-field">
                <span>Concepto</span>
                <input
                  className="field"
                  value={concept}
                  onChange={(e) => setConcept(e.target.value)}
                  placeholder="Ej. Liquidación de artista"
                  maxLength={300}
                  data-autofocus
                  aria-invalid={bad('concept')}
                />
                {say('concept')}
              </label>
              <label className="fx-field">
                <span>Monto</span>
                <span className="adf__money">
                  <span aria-hidden>$</span>
                  <input
                    className="field"
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    aria-invalid={bad('amount')}
                  />
                </span>
                {say('amount')}
              </label>
            </div>
          </>
        )}
        <label className="fx-field">
          <span>A quién se le debe</span>
          <input
            className="field"
            value={owedTo}
            onChange={(e) => setOwedTo(e.target.value)}
            maxLength={160}
            autoComplete="off"
            aria-invalid={bad('owedTo')}
          />
          {say('owedTo')}
        </label>
        <div className="fx-field">
          <span>De qué caja sale</span>
          <div className="choice adm-boxes" role="radiogroup" aria-label="De qué caja sale">
            {data.cashBoxes.map((b) => (
              <button
                key={b.key}
                type="button"
                role="radio"
                aria-checked={cashBox === b.key}
                className={`choice__opt ${cashBox === b.key ? 'is-on' : ''}`}
                onClick={() => setCashBox(b.key)}
              >
                {b.label}
              </button>
            ))}
          </div>
          {say('cashBox')}
        </div>
        <label className="adm-check">
          <input type="checkbox" checked={delivered} onChange={(e) => setDelivered(e.target.checked)} />
          <span>Ya se entregó el dinero</span>
        </label>
        {delivered ? (
          <div className="adf__grid">
            <label className="fx-field">
              <span>Quién lo entregó</span>
              <input
                className="field"
                value={deliveredBy}
                onChange={(e) => setDeliveredBy(e.target.value)}
                maxLength={160}
                aria-invalid={bad('deliveredBy')}
              />
              {say('deliveredBy')}
            </label>
            <label className="fx-field">
              <span>Fecha de entrega</span>
              <input
                className="field"
                type="date"
                lang="es-MX"
                value={deliveredAt}
                onChange={(e) => setDeliveredAt(e.target.value)}
                aria-invalid={bad('deliveredAt')}
              />
              {say('deliveredAt')}
            </label>
          </div>
        ) : null}
        {error ? (
          <p className="fx-problem" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
