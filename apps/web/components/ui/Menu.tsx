'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

export type MenuItem = { label: string; onSelect: () => void; danger?: boolean };

/**
 * Menú «Más» (⋯) de un renglón (tarea, persona, conexión, archivo, orden): las acciones secundarias
 * y la destructiva viven aquí, no en el renglón. Nació en Tareas (por eso sus clases `tk-menu`). Botón de 44 px con aria-haspopup, opciones role=menuitem, flechas, Inicio/Fin, Esc
 * devuelve el foco y se cierra al salir el foco.
 */
export function Menu({ items, label, up = false }: { items: MenuItem[]; label: string; up?: boolean }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const first = wrapRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
    first?.focus();
    function onDown(e: MouseEvent) {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  if (!items.length) return null;

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!open) return;
    const list = Array.from(wrapRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (e.key === 'ArrowDown') next = i >= list.length - 1 ? 0 : i + 1;
    else if (e.key === 'ArrowUp') next = i <= 0 ? list.length - 1 : i - 1;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = list.length - 1;
    else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      btnRef.current?.focus();
      return;
    }
    if (next < 0) return;
    e.preventDefault();
    list[next]?.focus();
  }

  return (
    <div
      className={`tk-menu ${up ? 'tk-menu--up' : ''}`}
      ref={wrapRef}
      onKeyDown={onKeyDown}
      onBlur={(e) => {
        if (open && !wrapRef.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={btnRef}
        type="button"
        className="icon-btn tk-menu__btn"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden focusable="false">
          <path d="M5 12h.01M12 12h.01M19 12h.01" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      </button>
      {open ? (
        <div className="tk-menu__list" role="menu" id={menuId} aria-label={label}>
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={`tk-menu__item ${it.danger ? 'is-danger' : ''}`}
              onClick={() => {
                setOpen(false);
                btnRef.current?.focus();
                it.onSelect();
              }}
            >
              {it.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
