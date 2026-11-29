'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AccessCard } from '@/app/(auth)/_components/AccessCard';
import { AuthEntityTheme } from '@/components/app-shell/AuthEntityTheme';
import { reportClientError } from '@/lib/report-error';

/**
 * Una pantalla que se rompió al abrir: mosaico con la marca, qué pasó en una línea, «Reintentar»
 * relleno y la salida a Inicio. El detalle técnico se reporta (`reportClientError`); a la vista
 * solo va una referencia corta para soporte, sin texto crudo del error.
 */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error, { digest: error.digest, surface: 'segment-error' });
  }, [error]);

  return (
    <>
      <AuthEntityTheme panel />
      <AccessCard label="Error al abrir la pantalla">
        <h1 className="acc__title">No pudimos abrir esta pantalla</h1>
        <p className="acc__text">Vuelve a intentarlo. Si sigue igual, ve a Inicio: el resto del panel funciona.</p>
        <div className="acc__actions">
          <button className="btn" type="button" onClick={reset}>
            Reintentar
          </button>
          <Link className="btn-quiet" href="/dashboard">
            Ir a Inicio
          </Link>
        </div>
        {error.digest ? <p className="acc__ref">Referencia para soporte: {error.digest}</p> : null}
      </AccessCard>
    </>
  );
}
