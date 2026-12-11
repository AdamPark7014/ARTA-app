'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { NavItem } from '@/lib/access-matrix';
import { useAnchoredMenu } from './useAnchoredMenu';

/**
 * Botón «+» de la barra (dirección Mosaico): crear lo de todos los días desde
 * cualquier pantalla. Solo ofrece lo que esta persona puede crear. La pista dice lo
 * que pide cada alta, no lo que viene después (flujos-10).
 */
export function QuickCreate({
  items,
  canCreatePo = false,
  canCreateEvent = false,
}: {
  items: NavItem[];
  canCreatePo?: boolean;
  /** «Nuevo evento» ya no está en el menú (minuta 09-12-2026): lo decide el permiso. */
  canCreateEvent?: boolean;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const has = (href: string) => items.some((i) => i.href === href);
  const options = [
    has('/tasks') ? { href: '/tasks?nueva=1', label: 'Nueva tarea', hint: 'Para ti o para alguien del equipo', keys: 'n' } : null,
    canCreateEvent || has('/events/new') ? { href: '/events/new', label: 'Nuevo evento', hint: 'Nombre, fecha y lugar; lo demás después', keys: '' } : null,
    has('/purchase-orders') && canCreatePo
      ? { href: '/purchase-orders?nueva=1', label: 'Nueva orden de compra', hint: 'Proveedor, concepto y monto', keys: '' }
      : null,
  ].filter(<T,>(x: T | null): x is T => x !== null);

  useEffect(() => setOpen(false), [pathname]);
  const onMenuKeyDown = useAnchoredMenu({ open, setOpen, wrap, button, menu });

  if (!options.length) return null;
  return (
    <div className="qc" ref={wrap}>
      <button
        ref={button}
        type="button"
        className="qc__btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Crear"
        title="Crear"
        onClick={() => setOpen((v) => !v)}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
          <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
        {/* Desde 1024 px el «+» es una píldora con su verbo (flujos-02); más angosto queda solo el icono. */}
        <span className="qc__text" aria-hidden>
          Crear
        </span>
      </button>
      {open ? (
        <div ref={menu} className="qc__menu" role="menu" aria-label="Crear" onKeyDown={onMenuKeyDown}>
          {options.map((o) => (
            <Link key={o.href} href={o.href} role="menuitem" className="qc__item" onClick={() => setOpen(false)}>
              <span className="qc__label">
                {o.label}
                {o.keys ? <kbd aria-hidden>{o.keys}</kbd> : null}
              </span>
              <small>{o.hint}</small>
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}
