'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  activeNavKey,
  navHref,
  navItemMatches,
  navKey,
  type NavItem,
} from '@/lib/access-matrix';
import { NavIcon } from './NavIcon';

const CLOSED_KEY = 'arta_nav_closed';

type Props = {
  /** Items ya filtrados por rol / permisos / entidad */
  items: NavItem[];
  query: string;
  /** Mensajes sin leer; los consulta una sola vez el marco. */
  chatUnread?: number;
  /** Riel de iconos (escritorio): cada destino dice su nombre al pasar el cursor. */
  rail?: boolean;
};

/**
 * Menú del sidebar.
 *
 * Junta 2026-08-28: el menú por defecto solo lleva Dashboard, las cuatro
 * entradas de eventos, órdenes de compra y la administración. Las vistas de
 * portafolio quedan marcadas `hidden` — el menú deja de desglosar cada check —
 * pero se abren en un clic desde «Más herramientas», sin tener que adivinar un
 * término en el buscador.
 *
 * Vive en su propio componente porque `useSearchParams` obliga a un límite de
 * Suspense; encerrarlo aquí evita volver dinámicas todas las páginas del panel.
 */
export function SidebarNav({ items, query, chatUnread = 0, rail = false }: Props) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searching = !!query.trim();
  const [showMore, setShowMore] = useState(false);
  // Grupos plegados, como las secciones de la barra lateral del Finder. Se recuerdan en este navegador.
  const [closed, setClosed] = useState<string[]>([]);
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(CLOSED_KEY) || '[]');
      if (Array.isArray(raw)) setClosed(raw.filter((g): g is string => typeof g === 'string'));
    } catch {
      /* sin persistencia */
    }
  }, []);
  const toggleGroup = (group: string) =>
    setClosed((prev) => {
      const next = prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group];
      try {
        localStorage.setItem(CLOSED_KEY, JSON.stringify(next));
      } catch {
        /* sin persistencia */
      }
      return next;
    });

  const hiddenItems = useMemo(() => items.filter((item) => item.hidden), [items]);

  const groups = useMemo(() => {
    const visible = searching
      ? items.filter((item) => navItemMatches(item, query))
      : items.filter((item) => !item.hidden || showMore);

    const map = new Map<string, NavItem[]>();
    for (const item of visible) {
      const g = item.group || 'General';
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(item);
    }
    return Array.from(map.entries());
  }, [items, query, searching, showMore]);

  const activeKey = useMemo(() => {
    const key = activeNavKey(items, pathname, searchParams);
    if (key) return key;
    // Dentro de un evento (o de una pantalla suya) sigue encendido «Eventos»: siempre se sabe dónde se está.
    if (/^\/events\/(?!new)/.test(pathname || '')) {
      const events = items.find((i) => i.href === '/events' && i.queryIsDefault);
      if (events) return navKey(events);
    }
    return '';
  }, [items, pathname, searchParams]);

  // Con el menú largo (Admin abajo), el ítem activo puede quedar fuera de la vista.
  const navRef = useRef<HTMLElement>(null);
  // Solo se desplaza el menú (nunca la página, ni el cajón escondido del teléfono).
  useEffect(() => {
    const nav = navRef.current;
    const el = nav?.querySelector<HTMLElement>('a.active');
    if (!nav || !el) return;
    const box = nav.getBoundingClientRect();
    const item = el.getBoundingClientRect();
    if (item.bottom > box.bottom - 16) nav.scrollTop += item.bottom - box.bottom + 24;
    else if (item.top < box.top) nav.scrollTop -= box.top - item.top + 8;
  }, [activeKey]);

  if (!groups.length) {
    return (
      <nav className="nav" aria-label="Módulos del panel">
        <p className="nav-empty muted">Sin resultados para “{query}”</p>
      </nav>
    );
  }

  return (
    <nav className="nav" aria-label="Módulos del panel" ref={navRef}>
      {groups.map(([group, groupItems], index) => {
        // El grupo de la pantalla activa nunca se pliega: siempre se ve dónde se está. Al buscar, todo abierto.
        const holdsActive = groupItems.some((item) => navKey(item) === activeKey);
        const isClosed = !searching && !rail && closed.includes(group) && !holdsActive;
        const listId = `nav-group-${index}`;
        return (
          <div key={group} className={`nav-group ${isClosed ? 'is-closed' : ''}`}>
            <button
              type="button"
              className="nav-group-label"
              aria-expanded={!isClosed}
              aria-controls={listId}
              onClick={() => toggleGroup(group)}
              title={holdsActive ? 'Aquí está la pantalla abierta' : undefined}
            >
              <span>{group}</span>
              <svg className="nav-group-label__chev" width="10" height="10" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <div className="nav-group__items" id={listId} hidden={isClosed}>
              {groupItems.map((item) => {
                const key = navKey(item);
                const badge = item.href === '/chat' && chatUnread > 0 ? chatUnread : 0;
                return (
                  <Link
                    key={key}
                    href={navHref(item)}
                    className={key === activeKey ? 'active' : ''}
                    aria-current={key === activeKey ? 'page' : undefined}
                    title={rail ? item.label : undefined}
                  >
                    <NavIcon href={item.href === '/events' && item.query === 'scope=past' ? '/events?past' : item.href} />
                    <span>{item.label}</span>
                    {badge ? (
                      <span className="nav-badge">
                        <span className="sr-only">, </span>
                        {badge > 99 ? '99+' : badge}
                        <span className="sr-only"> sin leer</span>
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}

      {!searching && hiddenItems.length ? (
        <button
          type="button"
          className="nav-more"
          aria-expanded={showMore}
          title={rail ? (showMore ? 'Ocultar herramientas' : `Más herramientas (${hiddenItems.length})`) : undefined}
          onClick={() => setShowMore((v) => !v)}
        >
          <span className="nav-more__sign" aria-hidden>
            {showMore ? '−' : '+'}
          </span>
          <span className="nav-more__text">
            {showMore ? 'Ocultar herramientas' : `Más herramientas (${hiddenItems.length})`}
          </span>
        </button>
      ) : null}
    </nav>
  );
}
