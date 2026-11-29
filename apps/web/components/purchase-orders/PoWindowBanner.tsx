'use client';

import { usePoWindow, type PoWindowState } from '@/lib/po-window';

/**
 * Un dato auxiliar nunca tumba la pantalla: si `/purchase-orders/window` contesta algo
 * que no trae `config` (otra versión del API, un arreglo), se trata como «sin regla».
 */
export function safePoWindow(state: unknown): PoWindowState | null {
  if (!state || typeof state !== 'object' || Array.isArray(state)) return null;
  const s = state as Partial<PoWindowState>;
  if (!s.config || typeof s.config !== 'object' || typeof s.config.enabled !== 'boolean') return null;
  return s as PoWindowState;
}

/**
 * «Días de cobro: lunes y jueves de 10:00 a 14:00. Hoy toca.» en una línea, en texto:
 * sin punto de color (el verde es de estado, no de adorno). Solo usa `<span>`, así que
 * cabe dentro del `sub` de `SectionHead` y de la descripción de `PageHeader`.
 */
export function PayDaysNote({ state }: { state: PoWindowState | null | undefined }) {
  const win = safePoWindow(state);
  if (!win || !win.config.enabled) return null;
  const hint = win.open ? 'Hoy toca.' : win.nextOpenLabel ? `Próximo: ${win.nextOpenLabel}.` : 'Hoy no toca.';
  return (
    <span className="inline-note oc-paydays">
      <span>
        Días de cobro: <strong>{win.scheduleLabel}</strong>.
      </span>{' '}
      <span className="oc-paydays__hint">{hint}</span>
    </span>
  );
}

/** Compatibilidad: si no le pasan el estado, lo pide solo. */
export function PoWindowBanner({ state }: { state?: PoWindowState | null }) {
  const fetched = usePoWindow();
  return <PayDaysNote state={state === undefined ? fetched : state} />;
}
