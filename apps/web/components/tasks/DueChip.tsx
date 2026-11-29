'use client';

import { dayLabel, todayKey } from './task-types';

type Props = {
  /** `YYYY-MM-DD` o vacío. */
  value: string;
  onChange: (value: string) => void;
  /** Nombre accesible: «Fecha límite», «Fecha límite de Cotizar luces». */
  label?: string;
  /** Texto cuando no hay fecha. */
  empty?: string;
  disabled?: boolean;
  className?: string;
};

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden focusable="false">
      <path
        d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Fecha límite como píldora en español: «Para cuándo» vacía y «Vence 24 nov» llena. Debajo va
 * el selector nativo (invisible, del tamaño de la píldora), así que al tocarla abre el
 * calendario del sistema, pero nunca se ve «mm/dd/yyyy» ni el mes primero.
 */
export function DueChip({ value, onChange, label = 'Fecha límite', empty = 'Para cuándo', disabled, className = '' }: Props) {
  const today = todayKey();
  const text = value ? `Vence ${dayLabel(value, today)}` : empty;
  return (
    <span className={`tk-due ${value ? 'is-set' : ''} ${className}`.trim()}>
      <CalendarIcon />
      <span className="tk-due__text" aria-hidden>
        {text}
      </span>
      <input
        className="tk-due__input"
        type="date"
        lang="es-MX"
        value={value}
        disabled={disabled}
        aria-label={value ? `${label}: ${text.toLowerCase()}` : `${label}: sin fecha`}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker?.();
          } catch {
            /* Safari viejo: el foco basta para abrirlo. */
          }
        }}
        onChange={(e) => onChange(e.target.value)}
      />
    </span>
  );
}
