'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Lo que tiene su propia acción dentro de una fila: el toque es suyo, no de la fila. */
const INTERACTIVE = 'a, button, input, select, textarea, label, summary, [role="button"], [role="menu"], [role="menuitem"], [contenteditable="true"], .upbtn';

/**
 * Filas que se abren con un toque en cualquier parte (como Linear, Odoo o el Finder).
 *
 * Una fila, tarjeta o renglón con `data-href="/ruta"` lleva a esa ruta al tocarla en
 * cualquier parte que no sea un botón, liga o campo propio. Ctrl/⌘ o el botón de en medio
 * la abren en otra pestaña, y si se estaba seleccionando texto no navega. El teclado y el
 * lector de pantalla siguen entrando por la liga principal de la fila, que ya existe.
 *
 * Se registra una vez en el marco (`AppShell`), así que basta con poner el atributo.
 */
export function useRowLinks() {
  const router = useRouter();
  useEffect(() => {
    const go = (e: MouseEvent, newTab: boolean) => {
      if (e.defaultPrevented) return;
      const target = e.target as HTMLElement | null;
      if (!target || !(target instanceof Element)) return;
      const row = target.closest<HTMLElement>('[data-href]');
      if (!row) return;
      const hit = target.closest(INTERACTIVE);
      // Una liga o botón dentro de la fila manda; la fila misma puede ser la liga.
      if (hit && hit !== row && row.contains(hit)) return;
      if (window.getSelection()?.toString()) return;
      const href = row.dataset.href;
      if (!href) return;
      if (newTab) {
        e.preventDefault();
        window.open(href, '_blank', 'noopener');
        return;
      }
      router.push(href);
    };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0) return;
      go(e, e.metaKey || e.ctrlKey);
    };
    const onAux = (e: MouseEvent) => {
      if (e.button === 1) go(e, true);
    };
    document.addEventListener('click', onClick);
    document.addEventListener('auxclick', onAux);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('auxclick', onAux);
    };
  }, [router]);
}
