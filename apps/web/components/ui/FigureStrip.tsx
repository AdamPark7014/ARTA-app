import type { ReactNode } from 'react';
import Link from 'next/link';

export type Figure = {
  label: string;
  value: ReactNode | null | undefined;
  sub?: ReactNode;
  /** Solo para avisar: pérdida, vencidos. Nunca de adorno. */
  tone?: 'danger' | 'warn';
  href?: string;
  onClick?: () => void;
  /** Cuando la cifra es un filtro que se prende y apaga. */
  pressed?: boolean;
  /** Avance de 0 a 100: pinta una barra bajo la cifra. Solo cuando la cifra es parte de un total. */
  meter?: number;
  /**
   * La cifra que manda en la pantalla: mosaico de tinta. Con una cifra marcada, la primera deja de ser
   * tinta (`_sis-base`). Sin ninguna marcada, la primera sigue siéndolo.
   */
  ink?: boolean;
};

/**
 * Franja de cifras (diseño por módulo, 21-11-2026): mosaicos sueltos; la cifra que manda va en tinta
 * (`ink`, o la primera si ninguna lo pide). `value` null o undefined = sin dato (cargando o falló): se
 * pinta «—» en el mismo tamaño con la nota «Sin datos», nunca 0 ni $0. Estilos en `_sis-base.scss`.
 */
export function FigureStrip({ items, label, className }: { items: Figure[]; label: string; className?: string }) {
  return (
    <section className={className ? `fstrip ${className}` : 'fstrip'} aria-label={label} data-count={items.length}>
      {items.map((it) => {
        const empty = it.value === null || it.value === undefined;
        const cls = ['fstrip__item', it.ink ? 'fstrip__item--ink' : '', empty ? 'is-nodata' : ''].filter(Boolean).join(' ');
        const body = (
          <>
            <span className="fstrip__label">{it.label}</span>
            <span className="fstrip__foot">
              <span className={`fstrip__value ${it.tone && !empty ? `is-${it.tone}` : ''} ${empty ? 'tile__value--nodata' : ''}`}>
                {empty ? <span aria-hidden>—</span> : it.value}
              </span>
              {empty ? <span className="fstrip__sub">Sin datos</span> : null}
              {!empty && it.meter != null ? (
                <span className="fstrip__meter" aria-hidden>
                  <i style={{ width: `${Math.max(0, Math.min(100, it.meter))}%` }} />
                </span>
              ) : null}
              {!empty && it.sub ? <span className="fstrip__sub">{it.sub}</span> : null}
            </span>
          </>
        );
        if (it.href) {
          return (
            <Link key={it.label} className={`${cls} is-action`} href={it.href}>
              {body}
            </Link>
          );
        }
        if (it.onClick) {
          return (
            <button
              key={it.label}
              type="button"
              className={`${cls} is-action ${it.pressed ? 'is-on' : ''}`}
              aria-pressed={it.pressed}
              onClick={it.onClick}
            >
              {body}
            </button>
          );
        }
        return (
          <div key={it.label} className={cls}>
            {body}
          </div>
        );
      })}
    </section>
  );
}
