'use client';

import { FormEvent, useRef, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { PayFields } from '@/components/events/PayFields';
import type { Po } from '@/components/events/event-detail.types';
import { UploadButton } from '@/components/ui/UploadButton';
import { focusFirstInvalid } from '@/components/ui/Field';
import { api, userMessage } from '@/lib/api';
import { onlyDigits, payProblem, type PayValue } from '@/lib/pay-fields';
import { poMethod } from '@/lib/po-payment';
import { mxn } from '@/lib/price-list';

/**
 * Addendum en su propia ventana (Adam, 12-12-2026: «rápido, eficiente y bien hecho»). Un addendum es pedirle a la
 * boletera que, con lo recaudado, le pague a un tercero (el artista, un proveedor) en lugar de que salga del
 * bolsillo de ARTA. Pide lo de la «Carta instrucción» que usa el equipo: a quién, cuánto, por qué, cómo se paga y sus
 * datos bancarios (o la carátula). La carta sale sola en PDF. Se autoriza en el mismo flujo que las órdenes y suma al
 * cierre; por dentro es una orden marcada `ADENDUM`.
 */
export function AdendumForm({
  eventId,
  eventName,
  initial,
  onClose,
  onCreated,
}: {
  eventId: string;
  eventName: string;
  /** Addendum por autorizar que se corrige. */
  initial?: Po | null;
  onClose: () => void;
  onCreated: (summary: string) => void;
}) {
  const [person, setPerson] = useState(initial?.adendumPerson || initial?.vendorName || '');
  const [amount, setAmount] = useState(initial ? String(Number(initial.amount || 0) || '') : '');
  const [concept, setConcept] = useState(initial?.lines?.[0]?.concept || '');
  const [pay, setPay] = useState<PayValue>({
    method: initial ? poMethod(initial) : 'TRANSFERENCIA',
    account: initial?.adendumAccount || '',
    bank: initial?.payBank || '',
    reference: '',
  });
  const [file, setFile] = useState<{ url: string; name: string } | null>(
    initial?.adendumFileUrl ? { url: initial.adendumFileUrl, name: initial.adendumFileName || 'Ver archivo' } : null,
  );
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState('');
  const formRef = useRef<HTMLFormElement>(null);

  const value = Number(amount.replace(/[^\d.]/g, ''));
  const payBad = payProblem(pay, { reference: false, hasFile: !!file });
  const problems = {
    person: person.trim().length < 3 ? 'Escribe a quién se le paga.' : '',
    amount: !(value > 0) ? 'Escribe el monto.' : '',
    concept: concept.trim().length < 3 ? 'Di por qué se le paga.' : '',
    pay: payBad?.text ?? '',
  };
  const bad = (k: keyof typeof problems) => (tried && problems[k] ? true : undefined);
  const firstProblem = Object.values(problems).find(Boolean) || '';

  async function upload(f: File) {
    setUploading(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', f);
      fd.append('eventId', eventId);
      fd.append('module', 'oc');
      const up = await api<{ url: string; fileName: string }>('/uploads', { method: 'POST', body: fd });
      setFile({ url: up.url, name: up.fileName || f.name });
    } catch (e) {
      setError(userMessage(e, 'subir el archivo'));
    } finally {
      setUploading(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (firstProblem) {
      setTried(true);
      requestAnimationFrame(() => focusFirstInvalid(formRef.current));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api(initial ? `/purchase-orders/${initial.id}` : '/purchase-orders', {
        method: initial ? 'PATCH' : 'POST',
        body: JSON.stringify({
          ...(initial ? {} : { eventId }),
          rubro: 'artes',
          vendorName: person.trim(),
          payeeType: 'OTRO',
          paymentMethod: 'ADENDUM',
          withIva: false,
          adendumPerson: person.trim(),
          adendumMethod: pay.method,
          ...(pay.method === 'EFECTIVO' ? {} : { adendumAccount: onlyDigits(pay.account), payBank: pay.bank.trim() }),
          adendumFileUrl: file?.url || undefined,
          adendumFileName: file?.name || undefined,
          lines: [{ concept: concept.trim(), qty: 1, unitPrice: value }],
        }),
      });
      onCreated(
        initial
          ? `Addendum de ${person.trim()} actualizado.`
          : `Addendum a ${person.trim()} por ${mxn(value)} enviado. Dirección ya tiene el aviso para autorizarlo.`,
      );
    } catch (err) {
      setError(userMessage(err, initial ? 'guardar el addendum' : 'crear el addendum'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title={initial ? 'Editar addendum' : 'Nuevo addendum'}
      description={`Pedirle a la boletera que pague por ARTA, con lo recaudado de ${eventName}.`}
      onClose={() => (busy ? undefined : onClose())}
      busy={busy}
      size="md"
      className="adf-modal"
      footer={
        <>
          <span className="adf-total" aria-live="polite">
            {value > 0 ? mxn(value) : null}
          </span>
          <button type="button" className="btn ghost" disabled={busy} onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="adf-form" className="btn" disabled={busy} aria-busy={busy || undefined}>
            {busy ? 'Enviando…' : initial ? 'Guardar' : 'Mandar a autorizar'}
          </button>
        </>
      }
    >
      <form id="adf-form" ref={formRef} className="fx adf" onSubmit={submit} noValidate>
        <div className="adf__grid">
          <label className="fx-field adf__who">
            <span>A quién se le paga</span>
            <input
              className="field"
              value={person}
              onChange={(e) => setPerson(e.target.value)}
              placeholder="Artista, representante o proveedor"
              maxLength={160}
              autoComplete="off"
              data-autofocus
              aria-invalid={bad('person')}
            />
            {bad('person') ? <small className="fx-problem">{problems.person}</small> : null}
          </label>
          <label className="fx-field adf__amount">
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
            {bad('amount') ? <small className="fx-problem">{problems.amount}</small> : null}
          </label>
          <label className="fx-field adf__concept">
            <span>Por qué</span>
            <input
              className="field"
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder="Ej. Honorarios del artista, segundo pago"
              maxLength={200}
              aria-invalid={bad('concept')}
            />
            {bad('concept') ? <small className="fx-problem">{problems.concept}</small> : null}
          </label>
        </div>
        <PayFields
          value={pay}
          onChange={(p) => setPay((prev) => ({ ...prev, ...p }))}
          problem={tried ? payBad : null}
          withReference={false}
        />
        <div className="adf__file">
          <UploadButton accept="image/*,.pdf" size="sm" busy={uploading} onPick={([f]) => void upload(f)}>
            {file ? 'Cambiar archivo' : 'Adjuntar carátula bancaria'}
          </UploadButton>
          {file ? (
            <a className="btn-quiet" href={file.url} target="_blank" rel="noreferrer">
              {file.name}
            </a>
          ) : (
            <span className="t-muted">Opcional, imagen o PDF. Con ella no hace falta escribir la cuenta.</span>
          )}
        </div>
        {error ? (
          <p className="fx-problem" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
