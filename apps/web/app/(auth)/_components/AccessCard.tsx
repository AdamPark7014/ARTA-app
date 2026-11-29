import type { ReactNode } from 'react';
import { ARTA_WORDMARK_PATH } from '@/lib/arta-wordmark';

/**
 * Mosaico de las pantallas sueltas (página que no existe, error, invitación): fondo de la entidad,
 * un mosaico centrado con la marca arriba y lo que toca decir. La marca sale de `html[data-entity]`
 * (arta en ARTA, «Explanada» en el Auditorio) para que quien llega de un enlace sepa dónde está.
 */
export function AccessCard({ children, wide = false, label }: { children: ReactNode; wide?: boolean; label?: string }) {
  return (
    <main className="acc" aria-label={label}>
      <div className={`acc__card ${wide ? 'acc__card--wide' : ''}`.trim()}>
        <div className="acc__brand">
          <svg className="acc__brand-arta" viewBox="0 0 1200 466" role="img" aria-label="Arta">
            <path fillRule="evenodd" d={ARTA_WORDMARK_PATH} fill="currentColor" />
          </svg>
          <span className="acc__brand-audi" role="img" aria-label="Explanada · Auditorio Arema">
            Explanada
          </span>
        </div>
        {children}
      </div>
    </main>
  );
}
