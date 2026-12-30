'use client';

import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { askConfirm } from '@/components/ui/AskDialog';
import { Modal } from '@/components/ui/Modal';
import { focusFirstInvalid } from '@/components/ui/Field';
import { SignaturePad } from '@/components/ui/SignaturePad';
import { PayFields } from '@/components/events/PayFields';
import type { Po } from '@/components/events/event-detail.types';
import { isPayMethod, onlyDigits, payProblem, type PayValue } from '@/lib/pay-fields';
import { poLineTotal, poPaymentLabel, poQtyLabel, poTotals, splitPoDescription } from '@/lib/po-payment';
import { rubroOfConcept } from '@/lib/po-rubro';
import { mxn } from '@/lib/price-list';

/**
 * Solicitud de pago (minuta del 14-12-2026): evento, concepto, cantidad y forma de pago; ya llena se firma de
 * entregado y se manda a autorizar. Sustituye al machote de partidas. Las órdenes que ya traían partidas o IVA
 * (y las que llegan de Campaña) conservan su desglose y su total hasta que alguien escriba otra cantidad.
 */
type Line = { concept: string; qty: number | null; unitPrice: number | null };
type Signature = { signerName: string; imageDataUrl: string };

export type PoDraft = {
  vendorName: string;
  payeeType: string;
  concept: string;
  /** Lo que se escribe en Cantidad; con `lines` manda el desglose. */
  amount: string;
  rubro: string;
  description: string;
  withIva: boolean;
  /** Desglose heredado: solo lectura. */
  lines: Line[] | null;
  pay: PayValue;
  signature: Signature | null;
};

export const PAY_CONCEPTS = [
  'Transportación',
  'Rider',
  'Liquidación de artista',
  'Anticipo de artista',
  'Audio',
  'Luces',
  'Planta de luz',
  'Hospedaje',
  'Catering',
  'Publicidad',
  'Seguridad',
];

export function emptyDraft(over: { rubro?: string; description?: string; lines?: Line[] } = {}): PoDraft {
  const lines = over.lines?.filter((l) => l.concept?.trim()) ?? [];
  return {
    vendorName: '',
    payeeType: 'PROVEEDOR',
    concept: '',
    amount: '',
    rubro: over.rubro ?? '',
    description: over.description ?? '',
    withIva: false,
    lines: lines.length ? lines : null,
    pay: { method: 'TRANSFERENCIA', account: '', bank: '', reference: '' },
    signature: null,
  };
}

export function draftFromPo(po: Po): PoDraft {
  const lines = (po.lines ?? []).map((l) => ({
    concept: l.concept,
    qty: l.qty == null ? null : Number(l.qty),
    unitPrice: l.unitPrice == null ? null : Number(l.unitPrice),
  }));
  const single = lines.length <= 1 && !po.withIva && (lines[0]?.qty ?? 1) === 1;
  return {
    vendorName: po.vendorName || '',
    payeeType: po.payeeType || 'PROVEEDOR',
    concept: single ? (lines[0]?.concept ?? po.description ?? '') : '',
    amount: single ? String(Number(po.amount || 0) || '') : '',
    rubro: po.rubro,
    description: po.description || '',
    withIva: !!po.withIva,
    lines: single ? null : lines,
    pay: {
      method: po.paymentMethod || 'TRANSFERENCIA',
      account: po.payAccount || '',
      bank: po.payBank || '',
      reference: po.payReference || '',
    },
    signature: null,
  };
}

const amountOf = (v: string) => Math.round(Number(v.replace(/[^\d.]/g, '')) * 100) / 100;

export function draftTotal(d: PoDraft): number {
  return d.lines ? poTotals(d.lines, d.withIva).total : amountOf(d.amount) || 0;
}

/** Concepto con el que sale la transferencia: el del pago, mientras nadie escriba otro. */
const suggestedReference = (d: PoDraft) => (d.lines?.[0]?.concept ?? d.concept).trim().slice(0, 40);

export function draftPayload(d: PoDraft, initial?: PoDraft) {
  const wire = d.pay.method === 'TRANSFERENCIA';
  // Orden vieja sin datos de cuenta: si no los tocaron, no se mandan (ni se exigen).
  const payTouched = !initial || JSON.stringify(initial.pay) !== JSON.stringify(d.pay);
  return {
    vendorName: d.vendorName.trim(),
    payeeType: d.payeeType,
    rubro: d.lines || (initial && initial.concept === d.concept) ? d.rubro || 'otro' : rubroOfConcept(d.concept),
    description: d.description,
    withIva: d.lines ? d.withIva : false,
    ...(payTouched ? { paymentMethod: d.pay.method } : {}),
    ...(payTouched && isPayMethod(d.pay.method) && d.pay.method !== 'EFECTIVO'
      ? {
          payAccount: onlyDigits(d.pay.account),
          payBank: d.pay.bank.trim(),
          ...(wire ? { payReference: d.pay.reference.trim() } : {}),
        }
      : {}),
    lines: d.lines
      ? d.lines.map((l) => ({ concept: l.concept.trim(), qty: l.qty ?? 0, unitPrice: l.unitPrice ?? 0 }))
      : [{ concept: d.concept.trim(), qty: 1, unitPrice: amountOf(d.amount) }],
    ...(d.signature ? { signature: d.signature } : {}),
  };
}

export function PoForm({
  mode,
  initial,
  eventName,
  signerName,
  signedBefore = false,
  busy,
  onCancel,
  onSubmit,
}: {
  mode: 'create' | 'edit';
  initial: PoDraft;
  eventName: string;
  signerName: string;
  /** La orden que se edita ya estaba firmada: si no cambia nada, su firma sigue valiendo. */
  signedBefore?: boolean;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (draft: PoDraft) => void | Promise<void>;
}) {
  const [d, setD] = useState(initial);
  const [tried, setTried] = useState(false);
  const [ownReference, setOwnReference] = useState(!!initial.pay.reference);
  const formRef = useRef<HTMLFormElement>(null);
  const uid = useId();
  const formId = `${uid}-form`;
  const unsigned = (x: PoDraft) => JSON.stringify({ ...x, signature: null });
  const dirty = unsigned(d) !== unsigned(initial);
  const total = draftTotal(d);
  const payTouched = mode === 'create' || JSON.stringify(initial.pay) !== JSON.stringify(d.pay);
  const pay: PayValue = { ...d.pay, reference: ownReference ? d.pay.reference : suggestedReference(d) };
  const payBad = payTouched ? payProblem(pay, { reference: true }) : null;
  const needsSignature = mode === 'create' || (signedBefore && dirty);

  const missing: { key: string; text: string } | null =
    d.vendorName.trim().length < 3
      ? { key: 'vendor', text: 'Escribe a quién se le paga' }
      : !d.lines && d.concept.trim().length < 3
        ? { key: 'concept', text: 'Escribe el concepto del pago' }
        : !(total > 0)
          ? { key: 'amount', text: 'Escribe la cantidad' }
          : payBad
            ? { key: payBad.field, text: payBad.text }
            : needsSignature && !d.signature
              ? { key: 'signature', text: 'Falta la firma de entregado' }
              : null;
  const bad = (key: string) => (tried && missing?.key === key ? true : undefined);
  const problem = (key: string) => (bad(key) ? <small className="fx-problem">{missing?.text}</small> : null);

  /** Cambiar algo después de firmar quita la firma: se firma lo que se manda. */
  function patch(p: Partial<PoDraft>) {
    setD((prev) => ({ ...prev, ...p, signature: 'signature' in p ? (p.signature ?? null) : null }));
  }

  async function close() {
    if (busy) return;
    if (
      dirty &&
      !(await askConfirm({
        title: mode === 'create' ? '¿Descartar esta orden?' : '¿Descartar los cambios?',
        body: 'Lo que capturaste se pierde.',
        confirmLabel: 'Descartar',
        danger: true,
      }))
    ) {
      return;
    }
    onCancel();
  }

  /** El botón nunca se apaga para validar: con faltantes marca el campo y no manda nada. */
  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (missing) {
      setTried(true);
      requestAnimationFrame(() => {
        if (missing.key === 'signature') {
          formRef.current?.querySelector('.po-sign')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
        } else focusFirstInvalid(formRef.current);
      });
      return;
    }
    void onSubmit(payTouched ? { ...d, pay } : d);
  }

  function blockEnter(e: KeyboardEvent<HTMLFormElement>) {
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault();
  }

  const legacy = !isPayMethod(initial.pay.method)
    ? { key: initial.pay.method, label: poPaymentLabel(initial.pay.method, splitPoDescription(initial.description).paymentOther) }
    : undefined;

  return (
    <Modal
      open
      title={mode === 'create' ? 'Solicitar orden de compra' : 'Editar orden de compra'}
      description={eventName}
      onClose={() => void close()}
      busy={busy}
      size="lg"
      className="oc-modal adf-modal"
      footer={
        <>
          <span className="adf-total" aria-live="polite">
            {total > 0 ? mxn(total) : null}
          </span>
          <button type="button" className="btn ghost" onClick={() => void close()} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" form={formId} className="btn" disabled={busy} aria-busy={busy || undefined}>
            {busy ? 'Enviando…' : mode === 'create' ? 'Mandar a autorizar' : 'Guardar'}
          </button>
        </>
      }
    >
      <form id={formId} ref={formRef} className="fx oc-form adf" onSubmit={submit} onKeyDown={blockEnter} noValidate>
        <div className="adf__grid">
          <label className="fx-field">
            <span>A quién se le paga</span>
            <input
              className="field"
              value={d.vendorName}
              onChange={(e) => patch({ vendorName: e.target.value })}
              placeholder="Proveedor, artista o persona"
              maxLength={160}
              autoComplete="organization"
              data-autofocus
              aria-invalid={bad('vendor')}
            />
            {problem('vendor')}
          </label>
          {d.lines ? null : (
            <label className="fx-field">
              <span>Cantidad</span>
              <span className="adf__money">
                <span aria-hidden>$</span>
                <input
                  className="field"
                  inputMode="decimal"
                  value={d.amount}
                  onChange={(e) => patch({ amount: e.target.value })}
                  placeholder="0.00"
                  aria-invalid={bad('amount')}
                />
              </span>
              {problem('amount')}
            </label>
          )}
          {d.lines ? null : (
            <label className="fx-field payf__ref">
              <span>Concepto del pago</span>
              <input
                className="field"
                list={`${uid}-conceptos`}
                value={d.concept}
                onChange={(e) => patch({ concept: e.target.value })}
                placeholder="Ej. Transportación, rider, liquidación de artista"
                maxLength={200}
                autoComplete="off"
                aria-invalid={bad('concept')}
              />
              {problem('concept')}
              <datalist id={`${uid}-conceptos`}>
                {PAY_CONCEPTS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>
          )}
        </div>

        {d.lines ? (
          <div className="po-lines">
            <ul className="po-lines__list" aria-label="Conceptos de la orden">
              {d.lines.map((l, i) => (
                <li key={i}>
                  <span>
                    {l.concept}
                    {(l.qty ?? 1) !== 1 ? <span className="t-muted"> × {poQtyLabel(l.qty)}</span> : null}
                  </span>
                  <span className="t-money">{mxn(poLineTotal(l) ?? 0)}</span>
                </li>
              ))}
              {d.withIva ? (
                <li>
                  <span>IVA 16 %</span>
                  <span className="t-money">{mxn(poTotals(d.lines, true).iva)}</span>
                </li>
              ) : null}
            </ul>
            <button
              type="button"
              className="btn-quiet"
              onClick={() =>
                patch({ lines: null, withIva: false, amount: String(total || ''), concept: d.lines?.[0]?.concept ?? '' })
              }
            >
              Cambiar a un solo concepto
            </button>
          </div>
        ) : null}

        <PayFields
          value={pay}
          onChange={(p) => {
            if ('reference' in p) setOwnReference(true);
            patch({ pay: { ...d.pay, ...p } });
          }}
          problem={tried && payBad && missing?.key === payBad.field ? payBad : null}
          withReference
          legacy={legacy}
        />

        {needsSignature ? (
          <div className={`po-sign ${bad('signature') ? 'is-bad' : ''}`}>
            <SignaturePad
              key={d.signature ? 'ok' : 'pad'}
              label="Entregado"
              signerName={signerName}
              disabled={busy}
              existing={d.signature}
              onSign={(signature) => patch({ signature })}
            />
            {d.signature ? (
              <button type="button" className="btn-quiet" disabled={busy} onClick={() => patch({ signature: null })}>
                Firmar otra vez
              </button>
            ) : null}
            {problem('signature')}
          </div>
        ) : null}
      </form>
    </Modal>
  );
}
