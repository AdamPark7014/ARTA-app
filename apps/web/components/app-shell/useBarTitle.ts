'use client';

import { useEffect, useState } from 'react';

const HEADING = '.ph__title, .ev-head__title, .mz-hero__hello, .chat-side-title, .chat-panel__title';
const BAR = 64;

/**
 * En el teléfono la barra de arriba no repite el nombre de la pantalla mientras su título
 * grande está a la vista (critica-3-41): enseña la marca y, al bajar y perderse el título,
 * pasa a enseñarlo. Pantallas sin título propio lo enseñan siempre.
 */
export function useBarTitle(enabled: boolean, pathname: string): boolean {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const root = document.getElementById('contenido');
    if (!root) return;
    let watched: Element | null = null;
    const io = new IntersectionObserver(
      ([entry]) => setShow(!entry.isIntersecting && entry.boundingClientRect.top < BAR),
      { rootMargin: `-${BAR}px 0px 0px 0px` },
    );

    // La pantalla pinta (o vuelve a pintar) su encabezado al cargar: se sigue al que esté.
    const sync = () => {
      if (watched?.isConnected) return;
      const heading = root.querySelector(HEADING);
      if (heading === watched) return;
      if (watched) io.unobserve(watched);
      watched = heading;
      if (heading) io.observe(heading);
    };
    sync();
    if (!watched) setShow(false);

    let frame = 0;
    const mo = new MutationObserver(() => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        sync();
      });
    });
    mo.observe(root, { childList: true, subtree: true });
    const fallback = window.setTimeout(() => {
      if (!watched) setShow(true);
    }, 2500);

    return () => {
      mo.disconnect();
      io.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
      window.clearTimeout(fallback);
    };
  }, [enabled, pathname]);

  return show;
}
