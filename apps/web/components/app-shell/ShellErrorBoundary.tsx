'use client';

import Link from 'next/link';
import { Component, type ReactNode } from 'react';
import { ErrorState } from '@/components/ui/LoadState';
import { reportClientError } from '@/lib/report-error';

type Props = { children: ReactNode; resetKey: string };
type State = { failed: boolean };

/**
 * Límite de error dentro del marco (rendimiento-10, estados-45): si una pantalla se rompe al
 * pintarse, la barra, la navegación y la campana siguen ahí y la falla ocupa solo el contenido,
 * en una línea que dice qué hacer, sin códigos. Cambiar de pantalla lo limpia.
 */
export class ShellErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    reportClientError(error, { surface: 'shell-boundary' });
  }

  componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="shell-fail">
        <ErrorState
          title="Esta pantalla no se pudo mostrar"
          detail="Vuelve a intentarlo; si sigue igual, recarga la página o regresa a Inicio."
          onRetry={() => this.setState({ failed: false })}
        >
          <Link className="btn-quiet" href="/dashboard">
            Ir a Inicio
          </Link>
        </ErrorState>
      </div>
    );
  }
}
