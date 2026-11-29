'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NoticeIcon } from './NoticeRow';

export type LiveToast = {
  /** Una ráfaga o una conversación reusan su llave: la tarjeta se actualiza, no se apila. */
  key: string;
  type: string;
  title: string;
  body?: string | null;
  onOpen: () => void;
};

const STAY_MS = 7000;

/** Tarjetas en vivo arriba a la derecha (en el teléfono, arriba de lado a lado). */
export function LiveToasts({ toasts, onDismiss }: { toasts: LiveToast[]; onDismiss: (key: string) => void }) {
  // El contenedor vivo está siempre montado: un lector de pantalla solo anuncia lo que entra a una región
  // que ya existía (accesibilidad-28).
  if (typeof document === 'undefined') return null;
  // En `body`: la barra superior lleva `backdrop-filter` y atraparía un `position: fixed`.
  return createPortal(
    <div className={`ltoasts ${toasts.length ? '' : 'is-empty'}`} role="status" aria-live="polite">
      {toasts.map((toast) => (
        <ToastCard key={toast.key} toast={toast} onDismiss={() => onDismiss(toast.key)} />
      ))}
    </div>,
    document.body,
  );
}

function ToastCard({ toast, onDismiss }: { toast: LiveToast; onDismiss: () => void }) {
  const [paused, setPaused] = useState(false);
  const dismiss = useRef(onDismiss);
  dismiss.current = onDismiss;

  // Se queda mientras el cursor esté encima; cambiar el texto vuelve a dar tiempo para leerlo.
  useEffect(() => {
    if (paused) return;
    const id = window.setTimeout(() => dismiss.current(), STAY_MS);
    return () => window.clearTimeout(id);
  }, [paused, toast.title, toast.body]);

  return (
    <div
      className="ltoast"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false);
      }}
    >
      <button
        type="button"
        className="ltoast__open"
        onClick={() => {
          toast.onOpen();
          onDismiss();
        }}
      >
        <NoticeIcon type={toast.type} />
        <span className="nt-row__copy">
          <span className="nt-row__title">{toast.title}</span>
          {toast.body ? <span className="nt-row__body">{toast.body}</span> : null}
        </span>
      </button>
      <button type="button" className="ltoast__close" aria-label="Cerrar aviso" onClick={onDismiss}>
        ×
      </button>
    </div>
  );
}
