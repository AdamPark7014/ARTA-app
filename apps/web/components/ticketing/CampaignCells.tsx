'use client';

import { useEffect, useRef, useState, type CSSProperties, type InputHTMLAttributes } from 'react';

/**
 * Celdas de la tabla de campaña (megapasada 15): el precio se lee como «$15,000» y se edita como número; la
 * pauta (desde–hasta) es una sola columna que dice «8 – 22 nov» y al tocarla abre sus dos fechas.
 */

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function day(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso.length === 10 ? `${iso}T00:00` : iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** «8 – 22 nov», «28 nov – 3 dic», «12 nov» o '' sin fechas. Año solo si no es el actual. */
export function rangeLabel(from?: string | null, to?: string | null, now = new Date()): string {
  const a = day(from) ?? day(to);
  const b = day(to) ?? a;
  if (!a || !b) return '';
  const yr = (d: Date) => (d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : '');
  if (a.getTime() === b.getTime()) return `${a.getDate()} ${MONTHS[a.getMonth()]}${yr(a)}`;
  const same = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
  const left = same ? `${a.getDate()}` : `${a.getDate()} ${MONTHS[a.getMonth()]}${a.getFullYear() !== b.getFullYear() ? yr(a) : ''}`;
  return `${left} – ${b.getDate()} ${MONTHS[b.getMonth()]}${yr(b)}`;
}

/** Precio en reposo: pesos con separador y centavos solo si los hay («$15,000», «$3.60»). */
export function priceLabel(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '';
  const cents = Math.round(v * 100) % 100 !== 0;
  return v.toLocaleString('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

function parseMoney(text: string): number | null {
  const t = text.replace(/[$,\s]/g, '').trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Campo de precio: formateado en reposo, número crudo al enfocar. */
export function MoneyInput({
  value,
  onChange,
  label,
  className = 'cell num',
  ...rest
}: {
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  /** Nombre para el lector de pantalla cuando no hay <label> visible. */
  label?: string;
  className?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'className'>) {
  const [focus, setFocus] = useState(false);
  const [text, setText] = useState('');
  return (
    <input
      {...rest}
      className={className}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      placeholder="—"
      value={focus ? text : priceLabel(value)}
      onFocus={(e) => {
        setText(value == null ? '' : String(value));
        setFocus(true);
        const el = e.currentTarget;
        requestAnimationFrame(() => el.select());
      }}
      onBlur={() => setFocus(false)}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseMoney(e.target.value));
      }}
    />
  );
}

/** Pauta de un concepto: un botón con el rango; al tocarlo, sus dos fechas en una capa pequeña. */
export function PautaCell({
  from,
  to,
  onChange,
  name,
}: {
  from: string | null;
  to: string | null;
  onChange: (next: { from?: string | null; to?: string | null }) => void;
  /** Nombre del concepto, para el lector de pantalla. */
  name: string;
}) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<CSSProperties>({});
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLInputElement>(null);
  const text = rangeLabel(from, to);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => first.current?.focus({ preventScroll: true }));
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      btn.current?.focus({ preventScroll: true });
    };
    // La capa es fija (la tabla corta lo que se sale): al desplazar la página se cierra.
    const onScroll = (e: Event) => {
      if (wrap.current && e.target instanceof Node && wrap.current.contains(e.target)) return;
      setOpen(false);
    };
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    const node = wrap.current;
    const onOut = (e: FocusEvent) => {
      const next = e.relatedTarget as Node | null;
      if (next && node && !node.contains(next)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    node?.addEventListener('focusout', onOut);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
      node?.removeEventListener('focusout', onOut);
    };
  }, [open]);

  function toggle() {
    if (!open && btn.current) {
      const r = btn.current.getBoundingClientRect();
      const width = 320;
      const left = Math.max(16, Math.min(r.left, window.innerWidth - width - 16));
      const below = window.innerHeight - r.bottom > 200;
      setPlace(below ? { top: r.bottom + 8, left, width } : { bottom: window.innerHeight - r.top + 8, left, width });
    }
    setOpen((v) => !v);
  }

  return (
    <div ref={wrap} className={`pauta ${open ? 'is-open' : ''}`}>
      <button
        ref={btn}
        type="button"
        className={`pauta__btn ${text ? '' : 'is-empty'}`}
        aria-expanded={open}
        aria-label={`Pauta de ${name}: ${text || 'sin fechas'}`}
        onClick={toggle}
      >
        {text || 'Poner fechas'}
      </button>
      {open ? (
        <div className="pauta__pop" role="group" aria-label={`Fechas de ${name}`} style={place}>
          <label>
            Desde
            <input ref={first} className="field" type="date" value={from || ''} onChange={(e) => onChange({ from: e.target.value || null })} />
          </label>
          <label>
            Hasta
            <input className="field" type="date" min={from || undefined} value={to || ''} onChange={(e) => onChange({ to: e.target.value || null })} />
          </label>
          <button
            type="button"
            className="btn ghost btn-sm"
            onClick={() => {
              setOpen(false);
              btn.current?.focus({ preventScroll: true });
            }}
          >
            Listo
          </button>
        </div>
      ) : null}
    </div>
  );
}
