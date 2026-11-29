'use client';

import type { ReactNode } from 'react';

/**
 * Renglón de ajuste con interruptor: todo el renglón (título y descripción) es la zona de toque, de 56 px
 * como mínimo; el interruptor visible mide 52x32 en teléfono y 44x24 en escritorio. Estilos en `_mp-equipo`.
 */
export function SwitchRow({
  on,
  title,
  hint,
  label,
  disabled,
  onChange,
  children,
}: {
  on: boolean;
  title: ReactNode;
  hint?: ReactNode;
  /** Nombre accesible si el título no basta («Avisos de Chat»). */
  label?: string;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  /** Lo que aparece debajo con el interruptor encendido (horas, días). */
  children?: ReactNode;
}) {
  return (
    <div className={`eq-switch-row ${on ? 'is-on' : ''}`}>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        disabled={disabled}
        className="eq-switch-row__btn"
        onClick={() => onChange(!on)}
      >
        <span className="eq-switch-row__copy">
          <span className="eq-switch-row__title">{title}</span>
          {hint ? <span className="eq-switch-row__hint">{hint}</span> : null}
        </span>
        <span className="eq-switch" aria-hidden>
          <span className="eq-switch__knob" />
        </span>
      </button>
      {children ? <div className="eq-switch-row__more">{children}</div> : null}
    </div>
  );
}
