'use client';

import { useEffect, useRef, type RefObject } from 'react';

const ITEMS = '[role="menuitem"]:not([disabled]), [role="menuitemradio"]:not([disabled])';

/**
 * Comportamiento de los menús anclados de la barra («+» Crear, Cuenta): al abrir, el foco
 * entra al primer renglón; flechas, Inicio y Fin se mueven entre renglones; Esc cierra y
 * devuelve el foco al botón; tocar fuera o salir con Tab lo cierra (accesibilidad-21).
 * Devuelve el manejador de teclado para el contenedor del menú.
 */
export function useAnchoredMenu({
  open,
  setOpen,
  wrap,
  button,
  menu,
}: {
  open: boolean;
  setOpen: (next: boolean) => void;
  wrap: RefObject<HTMLElement | null>;
  button: RefObject<HTMLElement | null>;
  menu: RefObject<HTMLElement | null>;
}) {
  const close = useRef(setOpen);
  close.current = setOpen;

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => menu.current?.querySelector<HTMLElement>(ITEMS)?.focus({ preventScroll: true }));
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) close.current(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close.current(false);
      if (wrap.current?.contains(document.activeElement)) button.current?.focus({ preventScroll: true });
    };
    // Salir con Tab (o con el foco a cualquier otro lado) cierra el menú.
    const onFocusOut = (e: FocusEvent) => {
      const next = e.relatedTarget as Node | null;
      if (next && wrap.current && !wrap.current.contains(next)) close.current(false);
    };
    const node = wrap.current;
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    node?.addEventListener('focusout', onFocusOut);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
      node?.removeEventListener('focusout', onFocusOut);
    };
  }, [open, wrap, button, menu]);

  return function onMenuKeyDown(e: React.KeyboardEvent) {
    const items = Array.from(menu.current?.querySelectorAll<HTMLElement>(ITEMS) ?? []);
    if (!items.length) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    let next = -1;
    if (e.key === 'ArrowDown') next = (at + 1) % items.length;
    else if (e.key === 'ArrowUp') next = (at - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    if (next < 0) return;
    e.preventDefault();
    items[next].focus();
  };
}
