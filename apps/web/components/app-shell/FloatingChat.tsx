'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { isArtaApp } from '@/lib/platform';
import { ModuleIcon } from './ModuleIcon';

/**
 * Chat flotante (minuta del 09-12-2026, Arturo): «el chat debe ubicarse abajo, como ventana flotante,
 * en lugar de ocupar el menú». Es para conversar y pedir pendientes, no para avisos automáticos.
 *
 * El botón vive abajo del menú izquierdo (Adam, 01-01-2027: flotando a la derecha tapaba los botones de las listas)
 * y abre una ventana con el mismo chat de siempre (`/chat?flotante=1`): nombres a
 * la vista, grupos y la palomita de visto. Se queda abierta al cambiar de pantalla (se recuerda en esta
 * pestaña). En las apps no se pinta: ahí el chat es una pestaña nativa.
 */
const OPEN_KEY = 'arta_chat_flotante';
const FRAME_NAME = 'arta-chat-flotante';

export function FloatingChat({ unread = 0, hidden = false, slot }: { unread?: number; hidden?: boolean; slot: HTMLElement | null }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [native, setNative] = useState(true);

  useEffect(() => {
    setNative(isArtaApp());
    try {
      if (sessionStorage.getItem(OPEN_KEY) === '1') {
        setOpen(true);
        setLoaded(true);
      }
    } catch {
      /* sin persistencia */
    }
  }, []);

  useEffect(() => {
    try {
      sessionStorage.setItem(OPEN_KEY, open ? '1' : '0');
    } catch {
      /* sin persistencia */
    }
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (native || hidden) return null;

  const toggle = () => {
    setLoaded(true);
    setOpen((v) => !v);
  };

  return (
    <div className={`fchat ${open ? 'is-open' : ''}`}>
      {loaded ? (
        <section className="fchat__win" aria-label="Chat" hidden={!open}>
          <header className="fchat__head">
            <span className="fchat__mark" aria-hidden>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path d="M4 5h16v11H9l-5 4V5z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
              </svg>
            </span>
            <strong>Chat</strong>
            <a className="fchat__full" href="/chat" aria-label="Abrir el chat en pantalla completa" title="Pantalla completa">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
            <button type="button" className="fchat__close" aria-label="Cerrar el chat" onClick={() => setOpen(false)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
          </header>
          <iframe className="fchat__frame" src="/chat?flotante=1" name={FRAME_NAME} title="Chat" />
        </section>
      ) : null}
      {slot
        ? createPortal(
            <button
              type="button"
              className="fchat__btn"
              aria-expanded={open}
              aria-label={unread > 0 ? `Chat, ${unread} sin leer` : 'Chat'}
              title="Chat"
              onClick={toggle}
            >
              <ModuleIcon href="/chat" />
              <span className="fchat__label">Chat</span>
              {unread > 0 ? <span className="nav-badge">{unread > 99 ? '99+' : unread}</span> : null}
            </button>,
            slot,
          )
        : null}
    </div>
  );
}

/**
 * Dentro de la ventana flotante el chat va sin menú ni barra (`html[data-flotante]`), y una liga a otra
 * pantalla (una OC, un evento) se abre en la ventana principal, no dentro de la ventanita.
 */
export function useFloatingFrame() {
  useEffect(() => {
    const inFrame =
      window.self !== window.top &&
      (window.name === FRAME_NAME || new URLSearchParams(window.location.search).get('flotante') === '1');
    if (!inFrame) return;
    const root = document.documentElement;
    root.setAttribute('data-flotante', '');
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank') return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname.startsWith('/chat')) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        window.top!.location.href = url.pathname + url.search + url.hash;
      } catch {
        window.open(url.href, '_blank', 'noopener');
      }
    };
    document.addEventListener('click', onClick, true);
    return () => {
      root.removeAttribute('data-flotante');
      document.removeEventListener('click', onClick, true);
    };
  }, []);
}
