'use client';

import Link from 'next/link';
import type { NavItem } from '@/lib/access-matrix';
import { navHref, navKey } from '@/lib/access-matrix';

import { ModuleIcon } from './ModuleIcon';

/** Clave del color de cada módulo (`$mods` en `_color.scss`): el primer tramo de la ruta. */
export function modKey(item: Pick<NavItem, 'href' | 'query'>): string {
  if (item.href === '/events' && item.query === 'scope=past') return 'past';
  if (item.href === '/events/new') return 'events';
  return item.href.replace(/^\//, '').split('/')[0] || 'dashboard';
}

/** Etiqueta corta para la rejilla del teléfono (cabe en dos renglones de 12 px). */
const SHORT: Record<string, string> = {
  'Órdenes de compra': 'Órdenes',
  'Eventos pasados': 'Pasados',
  'Ver sitio Arta': 'Sitio',
  'Studio web': 'Studio',
};

/**
 * Rejilla de módulos con su color y su número, como la pantalla de inicio de un teléfono (Adam, 04-12-2026:
 * «los módulos no te dicen nada… hay que buscar las cosas»). Cada módulo a un toque.
 */
export function ModuleLauncher({
  items,
  badges = {},
  label = 'Módulos',
  className = '',
}: {
  items: NavItem[];
  badges?: Record<string, number>;
  label?: string;
  className?: string;
}) {
  if (!items.length) return null;
  return (
    <nav className={`launch ${className}`.trim()} aria-label={label}>
      <ul className="launch__grid">
        {items.map((item) => {
          const n = badges[item.href] ?? 0;
          const name = SHORT[item.label] ?? item.label;
          return (
            <li key={navKey(item)}>
              <Link
                href={navHref(item)}
                {...(navHref(item).startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                className="launch__app"
                data-mod={modKey(item)}
                aria-label={n ? `${item.label}, ${n} pendientes` : item.label}
              >
                <span className="launch__ico" aria-hidden>
                  <ModuleIcon href={item.href === '/events' && item.query === 'scope=past' ? '/events?past' : item.href} size={60} />
                </span>
                <span className="launch__name" aria-hidden>
                  {name}
                </span>
                {n ? (
                  <span className="launch__badge" aria-hidden>
                    {n > 99 ? '99+' : n}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
