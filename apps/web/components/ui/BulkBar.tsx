'use client';

import type { ReactNode } from 'react';

type Props = {
  count: number;
  /** Sustantivo en singular: «tarea», «campaña». */
  noun: string;
  onClear: () => void;
  children: ReactNode;
  busy?: boolean;
};

/**
 * Barra flotante de acciones en lote. Aparece solo con selección activa, así
 * que no roba espacio vertical cuando no se usa. La región que anuncia cuántas
 * van seleccionadas existe desde el montaje (si naciera con la barra, el lector
 * de pantalla no la anunciaría).
 */
export function BulkBar({ count, noun, onClear, children, busy }: Props) {
  const text = `${count} ${noun}${count === 1 ? '' : 's'} seleccionada${count === 1 ? '' : 's'}`;
  return (
    <>
      <span className="sr-only" role="status" aria-live="polite">
        {count ? `${text}. Las acciones están en la barra de abajo.` : ''}
      </span>
      {count ? (
        <div className="bulk-bar" role="region" aria-label="Acciones en lote">
          <span className="bulk-bar__count" aria-hidden>
            {text}
          </span>
          <div className="bulk-bar__actions row row--tight">
            {children}
            <button className="btn ghost btn-sm" type="button" disabled={busy} onClick={onClear}>
              Quitar selección
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}

type CheckProps = {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  label: string;
};

/** Casilla de selección de fila / cabecera. */
export function SelectCheck({ checked, indeterminate, onChange, label }: CheckProps) {
  return (
    <input
      type="checkbox"
      className="select-check"
      aria-label={label}
      checked={checked}
      ref={(el) => {
        if (el) el.indeterminate = !!indeterminate && !checked;
      }}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}
