'use client';

import { useState } from 'react';
import { UploadButton } from '@/components/ui/UploadButton';
import { api, userMessage } from '@/lib/api';
import { mxn } from '@/lib/price-list';

export type PoProof = {
  id: string;
  fileUrl: string;
  label?: string | null;
  amount?: number | string | null;
};

/**
 * Sube un comprobante de pago a una OC: primero el archivo a `/uploads` y luego lo
 * liga a la orden. Lo usan este bloque y el botón «Subir comprobante» de la torre.
 */
export async function uploadPoProof({ poId, eventId, amount, file }: { poId: string; eventId: string; amount: number; file: File }) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('eventId', eventId);
  fd.append('kind', 'proof');
  fd.append('module', 'oc');
  const uploaded = await api<{ url: string }>('/uploads', { method: 'POST', body: fd });
  await api(`/purchase-orders/${poId}/proofs`, {
    method: 'POST',
    body: JSON.stringify({ fileUrl: uploaded.url, amount }),
  });
}

type PoProofsBlockProps = {
  poId: string;
  eventId: string;
  poAmount: number;
  proofs?: PoProof[];
  canUpload?: boolean;
  /** Si true, se marca que falta el archivo para poder marcar pagada. */
  required?: boolean;
  onChange: () => void | Promise<void>;
};

/**
 * Comprobantes de pago de una OC: cada archivo como fila de 44 px y, si se puede,
 * «Subir comprobante» con el botón del sistema (teclado, español, «Subiendo…»).
 */
export function PoProofsBlock({
  poId,
  eventId,
  poAmount,
  proofs = [],
  canUpload = true,
  required = false,
  onChange,
}: PoProofsBlockProps) {
  const [err, setErr] = useState('');

  async function onPick(file: File) {
    setErr('');
    try {
      await uploadPoProof({ poId, eventId, amount: poAmount, file });
      await onChange();
    } catch (e) {
      setErr(userMessage(e, 'subir el comprobante'));
    }
  }

  const missing = required && !proofs.length;

  return (
    <div className={`oc-proofs ${missing ? 'is-missing' : ''}`}>
      <span className="oc-proofs__label">Comprobante de pago</span>
      {proofs.length ? (
        <ul className="oc-proofs__list">
          {proofs.map((p, i) => (
            <li key={p.id}>
              <a className="oc-chip" href={p.fileUrl} target="_blank" rel="noopener noreferrer">
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden focusable="false">
                  <path
                    d="M4 1.5h5l3.5 3.5v9.5H4z M9 1.5V5h3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="oc-chip__name">{p.label?.trim() || `Archivo ${i + 1}`}</span>
                {p.amount != null && Number(p.amount) > 0 ? <span className="oc-chip__meta">{mxn(Number(p.amount))}</span> : null}
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <span className="oc-proofs__empty">{missing ? 'Súbelo para poder marcarla pagada.' : 'Sin archivo.'}</span>
      )}
      {canUpload ? (
        <UploadButton
          accept=".pdf,image/*"
          size="sm"
          variant={missing ? 'ghost' : 'quiet'}
          className="oc-proofs__upload"
          onPick={([f]) => onPick(f)}
        >
          {proofs.length ? 'Subir otro' : 'Subir comprobante'}
        </UploadButton>
      ) : null}
      {err ? (
        <span className="oc-proofs__err" role="alert">
          {err}
        </span>
      ) : null}
    </div>
  );
}
