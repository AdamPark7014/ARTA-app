'use client';

import { FormEvent, useRef, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { UploadButton } from '@/components/ui/UploadButton';
import { focusFirstInvalid } from '@/components/ui/Field';
import { api, userMessage } from '@/lib/api';
import { mxn } from '@/lib/price-list';

/**
 * Adendum en su propia ventana (Adam, 12-12-2026: «rápido, eficiente y bien hecho»). Un adendum es pedirle a la
 * boletera que, con lo recaudado, le pague a un tercero (el artista, un proveedor) en lugar de que salga del
 * bolsillo de ARTA. Por eso pide solo eso: a quién, cuánto, por qué, a qué cuenta y la carta. Por dentro se guarda
 * como una orden de compra con forma de pago «Adendum», así dirección lo autoriza en el mismo flujo y suma al cierre.
 */
export function AdendumForm({
  eventId,
  eventName,
  onClose,
  onCreated,
}: {
  eventId: string;
  eventName: string;
  onClose: () => void;
  onCreated: (summary: string) => void;
}) {
  const [person, setPerson] = useState('');
  const [amount, setAmount] = useState('');
  const [concept, setConcept] = useState('');
  const [account, setAccount] = useState('');
  const [file, setFile] = useState<{ url: string; name: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState('');
  const formRef = useRef<HTMLFormElement>(null);

  const value = Number(amount.replace(/[^\d.]/g, ''));
  const digits = account.replace(/\D/g, '');
  const problems = {
    person: person.trim().length < 3 ? 'Escribe a quién se le paga.' : '',
    amount: !(value > 0) ? 'Escribe el monto.' : '',
    concept: concept.trim().length < 3 ? 'Di por qué se le paga.' : '',
    account: digits.length < 10 ? 'Escribe la cuenta o CLABE (mínimo 10 dígitos).' : '',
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
      setError(userMessage(e, 'subir la carta'));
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
      await api('/purchase-orders', {
        method: 'POST',
        body: JSON.stringify({
          eventId,
          rubro: 'artes',
          vendorName: person.trim(),
          payeeType: 'OTRO',
          paymentMethod: 'ADENDUM',
          withIva: false,
          adendumPerson: person.trim(),
          adendumAccount: account.trim(),
          adendumFileUrl: file?.url || undefined,
          adendumFileName: file?.name || undefined,
          lines: [{ concept: concept.trim(), qty: 1, unitPrice: value }],
        }),
      });
      onCreated(`Adendum a ${person.trim()} por ${mxn(value)} enviado. Dirección ya tiene el aviso para autorizarlo.`);
    } catch (err) {
      setError(userMessage(err, 'crear el adendum'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title="Nuevo adendum"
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
            {busy ? 'Enviando…' : 'Crear adendum'}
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
          <label className="fx-field adf__account">
            <span>Cuenta o CLABE</span>
            <input
              className="field"
              inputMode="numeric"
              value={account}
              onChange={(e) => setAccount(e.target.value)}
              placeholder="18 dígitos"
              maxLength={80}
              aria-invalid={bad('account')}
            />
            {bad('account') ? <small className="fx-problem">{problems.account}</small> : null}
          </label>
        </div>
        <div className="adf__file">
          <UploadButton accept="image/*,.pdf" size="sm" busy={uploading} onPick={([f]) => void upload(f)}>
            {file ? 'Cambiar carta' : 'Adjuntar carta a la boletera'}
          </UploadButton>
          {file ? (
            <a className="btn-quiet" href={file.url} target="_blank" rel="noreferrer">
              {file.name}
            </a>
          ) : (
            <span className="t-muted">Opcional: imagen o PDF firmado.</span>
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
