'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/app-shell/AppShell';
import { ErrorState } from '@/components/ui/LoadState';
import { reportClientError } from '@/lib/report-error';

/**
 * Lo que truena en el cuerpo de una pantalla del panel (fuera de `ShellErrorBoundary`) ya no saca a la
 * persona del panel: se queda el marco con la barra, el menú y la campana, y la falla ocupa el contenido
 * con la misma línea y las mismas salidas que el límite del marco (estados-45, rendimiento-10). Si el marco
 * mismo es lo que falla, este límite cae al de `app/error.tsx`.
 */
export default function PanelError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error, { digest: error.digest, surface: 'panel-error' });
  }, [error]);

  return (
    <AppShell title="Algo falló">
      <div className="shell-fail">
        <ErrorState
          title="Esta pantalla no se pudo mostrar"
          detail="Vuelve a intentarlo; si sigue igual, recarga la página o regresa a Inicio."
          onRetry={reset}
        >
          <Link className="btn-quiet" href="/dashboard">
            Ir a Inicio
          </Link>
        </ErrorState>
      </div>
    </AppShell>
  );
}
