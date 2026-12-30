'use client';

import { bankOfClabe, onlyDigits, PAY_METHOD_LABELS, PAY_METHODS, type PayProblem, type PayValue } from '@/lib/pay-fields';

/**
 * Forma de pago y lo que pide cada una (minuta del 14-12-2026): efectivo, nada; depósito, el número de cuenta;
 * transferencia, CLABE y banco, y en una orden de compra también el concepto. La comparten la orden y el addendum.
 */
export function PayFields({
  value,
  onChange,
  problem,
  withReference,
  legacy,
}: {
  value: PayValue;
  onChange: (patch: Partial<PayValue>) => void;
  problem: PayProblem;
  withReference: boolean;
  /** Forma de pago de una orden vieja (cheque, tarjeta…): se conserva, pero no se ofrece en las nuevas. */
  legacy?: { key: string; label: string };
}) {
  const options = [...PAY_METHODS.map((key) => ({ key: key as string, label: PAY_METHOD_LABELS[key] })), ...(legacy ? [legacy] : [])];
  const err = (field: 'account' | 'bank' | 'reference') =>
    problem?.field === field ? <small className="fx-problem">{problem.text}</small> : null;
  const bad = (field: 'account' | 'bank' | 'reference') => (problem?.field === field ? true : undefined);
  const wire = value.method === 'TRANSFERENCIA';
  const deposit = value.method === 'DEPOSITO';

  function setAccount(raw: string) {
    if (!wire) return onChange({ account: raw });
    const guess = bankOfClabe(raw);
    const replace = !value.bank.trim() || value.bank === bankOfClabe(value.account);
    onChange({ account: raw, ...(replace ? { bank: guess } : {}) });
  }

  return (
    <div className="payf">
      <div className="fx-field">
        <span>Forma de pago</span>
        <div className="choice" role="radiogroup" aria-label="Forma de pago">
          {options.map((o) => (
            <button
              key={o.key}
              type="button"
              role="radio"
              aria-checked={value.method === o.key}
              className={`choice__opt ${value.method === o.key ? 'is-on' : ''}`}
              onClick={() => onChange({ method: o.key })}
            >
              {o.label}
            </button>
          ))}
        </div>
        {value.method === 'EFECTIVO' ? <p className="fx-hint">En efectivo no se pide cuenta ni comprobante.</p> : null}
      </div>
      {wire || deposit ? (
        <div className="adf__grid payf__data">
          <label className="fx-field">
            <span>{wire ? 'CLABE' : 'Número de cuenta'}</span>
            <input
              className="field"
              inputMode="numeric"
              autoComplete="off"
              value={value.account}
              onChange={(e) => setAccount(e.target.value)}
              placeholder={wire ? '18 dígitos' : 'Cuenta donde se deposita'}
              maxLength={30}
              aria-invalid={bad('account')}
            />
            {err('account') ??
              (wire && value.account ? <small className="fx-hint">{onlyDigits(value.account).length} de 18 dígitos</small> : null)}
          </label>
          <label className="fx-field">
            <span>{wire ? 'Banco' : 'Banco (opcional)'}</span>
            <input
              className="field"
              autoComplete="off"
              value={value.bank}
              onChange={(e) => onChange({ bank: e.target.value })}
              placeholder="Ej. BBVA"
              maxLength={80}
              aria-invalid={bad('bank')}
            />
            {err('bank')}
          </label>
          {wire && withReference ? (
            <label className="fx-field payf__ref">
              <span>Concepto de la transferencia</span>
              <input
                className="field"
                autoComplete="off"
                value={value.reference}
                onChange={(e) => onChange({ reference: e.target.value })}
                maxLength={40}
                aria-invalid={bad('reference')}
              />
              {err('reference')}
            </label>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
