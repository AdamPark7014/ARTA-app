'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { NavItem } from '@/lib/access-matrix';
import { navHref } from '@/lib/access-matrix';

import { NavIcon } from './NavIcon';

type Tab = { href: string; label: string };

const T: Record<string, Tab> = {
  inicio: { href: '/dashboard', label: 'Inicio' },
  eventos: { href: '/events', label: 'Eventos' },
  tareas: { href: '/tasks', label: 'Tareas' },
  chat: { href: '/chat', label: 'Chat' },
  ordenes: { href: '/purchase-orders', label: 'Órdenes' },
  anticipos: { href: '/advances', label: 'Anticipos' },
  calendario: { href: '/calendar', label: 'Calendario' },
  carpetas: { href: '/folders', label: 'Carpetas' },
  avisos: { href: '/notifications', label: 'Avisos' },
  testigos: { href: '/testigos', label: 'Testigos' },
};

/**
 * Los destinos de la barra según el trabajo de cada quien (flujos-20): compras y contabilidad
 * viven en órdenes y anticipos; el practicante, en los testigos de publicidad (flujos-19); los
 * demás, en eventos y tareas. Se toman en orden los primeros cuatro que la persona puede ver;
 * si le faltan, los de reserva rellenan para que nunca queden dos o tres.
 */
const BY_ROLE: Record<string, Tab[]> = {
  compras: [T.inicio, T.ordenes, T.tareas, T.chat],
  contabilidad: [T.inicio, T.ordenes, T.anticipos, T.chat],
  practicante: [T.inicio, T.testigos, T.calendario, T.chat],
};
const DEFAULT_TABS: Tab[] = [T.inicio, T.eventos, T.tareas, T.chat];
const FALLBACK: Tab[] = [T.calendario, T.ordenes, T.carpetas, T.eventos, T.tareas, T.chat, T.avisos];
const SIZE = 4;

/**
 * Barra inferior del panel en teléfono (diseño por módulo, 21-11-2026): los
 * destinos de siempre a un toque y «Más» abre el menú completo. En modo app la
 * barra la pone la app nativa, así que aquí no se pinta (`_acabado.scss`).
 */
export function BottomNav({
  items,
  onMore,
  moreOpen,
  chatUnread = 0,
  roleKey = '',
}: {
  items: NavItem[];
  roleKey?: string;
  onMore: () => void;
  moreOpen: boolean;
  chatUnread?: number;
}) {
  const pathname = usePathname() || '';
  const tabs: Array<Tab & { to: string }> = [];
  for (const t of [...(BY_ROLE[roleKey] ?? DEFAULT_TABS), ...FALLBACK]) {
    if (tabs.length >= SIZE || tabs.some((x) => x.href === t.href)) continue;
    // Avisos es de todos aunque no salga en el menú.
    const item = items.find((i) => i.href === t.href && !i.hidden);
    if (item) tabs.push({ ...t, to: navHref(item) });
    else if (t.href === '/notifications') tabs.push({ ...t, to: t.href });
  }
  if (tabs.length < 2) return null;
  const active = tabs.find((t) => pathname === t.href || pathname.startsWith(`${t.href}/`))?.href;
  return (
    <nav className="bnav" aria-label="Navegación principal">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.to}
          className={`bnav__tab ${active === t.href && !moreOpen ? 'is-on' : ''}`}
          aria-current={active === t.href ? 'page' : undefined}
          aria-label={t.href === '/chat' && chatUnread > 0 ? `${t.label}, ${chatUnread} sin leer` : undefined}
        >
          <span className="bnav__mark" aria-hidden />
          <span className="bnav__ico" aria-hidden>
            <NavIcon href={t.href} size={22} />
          </span>
          <span className="bnav__label">{t.label}</span>
          {t.href === '/chat' && chatUnread > 0 ? <span className="bnav__dot" aria-hidden /> : null}
        </Link>
      ))}
      <button
        type="button"
        className={`bnav__tab ${moreOpen || !active ? 'is-on' : ''}`}
        aria-expanded={moreOpen}
        aria-controls="app-sidebar"
        onClick={onMore}
      >
        <span className="bnav__mark" aria-hidden />
        <span className="bnav__ico" aria-hidden>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
            <circle cx="5" cy="12" r="1.25" />
            <circle cx="12" cy="12" r="1.25" />
            <circle cx="19" cy="12" r="1.25" />
          </svg>
        </span>
        <span className="bnav__label">Más</span>
      </button>
    </nav>
  );
}
