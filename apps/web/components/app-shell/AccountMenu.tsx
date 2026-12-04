'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { initials } from '@/components/ui/UserChip';
import { SHORTCUTS_EVENT } from './Shortcuts';
import { useAnchoredMenu } from './useAnchoredMenu';

type Props = {
  name: string;
  title?: string | null;
  onLogout: () => void;
};

/**
 * Avatar con iniciales de la barra superior y su menú corto: seguridad de la cuenta, los
 * atajos del teclado (donde también se apagan) y salir.
 */
export function AccountMenu({ name, title, onLogout }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const onMenuKeyDown = useAnchoredMenu({ open, setOpen, wrap, button, menu });

  useEffect(() => setOpen(false), [pathname]);

  return (
    <div className="account" ref={wrap}>
      <button
        ref={button}
        type="button"
        className="account__btn"
        aria-haspopup="menu"
        aria-expanded={open}
        title={name}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="sr-only">Cuenta de {name} (</span>
        <span className="account__face">{initials(name)}</span>
        <span className="sr-only">)</span>
      </button>

      {open ? (
        <div ref={menu} className="account__menu" role="menu" aria-label="Cuenta" onKeyDown={onMenuKeyDown}>
          <div className="account__who">
            <strong>{name}</strong>
            {title ? <span>{title}</span> : null}
          </div>
          <Link role="menuitem" className="account__item" href="/perfil" onClick={() => setOpen(false)}>
            Mi perfil
          </Link>
          <Link role="menuitem" className="account__item" href="/security" onClick={() => setOpen(false)}>
            Seguridad de la cuenta
          </Link>
          <button
            type="button"
            role="menuitem"
            className="account__item account__item--keys"
            onClick={() => {
              setOpen(false);
              window.dispatchEvent(new Event(SHORTCUTS_EVENT));
            }}
          >
            Atajos del teclado
          </button>
          <button type="button" role="menuitem" className="account__item" onClick={onLogout}>
            Salir
          </button>
        </div>
      ) : null}
    </div>
  );
}
