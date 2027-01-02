'use client';

import { Shortcuts } from './Shortcuts';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useUser } from '@/lib/user-context';
import { EntityKey } from '@/lib/api';
import { canAccessEventOps, userHasPermission, visibleNavItems } from '@/lib/access-matrix';
import { createSecureHandoffUrl } from '@/lib/cross-entity-handoff';
import { AccountMenu } from './AccountMenu';
import { NotificationBell } from './NotificationBell';
import { RouteProgress } from './RouteProgress';
import { FloatingChat, useFloatingFrame } from './FloatingChat';
import { BottomNav } from './BottomNav';
import { SidebarNav } from './SidebarNav';
import { QuickCreate } from './QuickCreate';
import { TopbarSearch } from './TopbarSearch';
import { ShellErrorBoundary } from './ShellErrorBoundary';
import { ShellSkeleton } from './ShellSkeleton';
import { useChatUnread } from './useChatUnread';
import { useEntityTheme } from './useEntityTheme';
import { useShellPolish } from './useShellPolish';
import { useBarTitle } from './useBarTitle';
import { useScrollLock } from '@/lib/useScrollLock';
import { UserChip } from '@/components/ui/UserChip';
import { ModuleIcon } from './ModuleIcon';
import { useRowLinks } from '@/components/ui/useRowLinks';

/** Nombre corto de cada entidad: el mismo en el conmutador, la pestaña y los textos (textos-13). */
const ENTITY_NAME: Record<EntityKey, string> = { ARTA: 'ARTA', EXPLANADA: 'Auditorio' };
const RAIL_KEY = 'arta_nav_rail';

/**
 * Marco del panel (30-11-2026, vuelta al menú lateral): el menú vive a la izquierda,
 * siempre a la vista, con la marca, Arta | Auditorio, los módulos agrupados y la persona
 * al pie. Se puede contraer a un riel de iconos («[»). Arriba quedan la miga, el título,
 * el buscador (Ctrl K), «Crear», la campana y la cuenta. En teléfono el mismo menú es un
 * cajón desde la izquierda (hamburguesa o «Más» de la barra inferior).
 */
export function AppShell({
  children,
  title,
  backTo,
}: {
  children: React.ReactNode;
  title?: string;
  /**
   * De dónde viene la pantalla, para la miga de la barra. Dentro de un evento sale sola
   * («Eventos» → actuales); la pantalla del evento puede afinarla, p. ej. un show pasado
   * regresa a `/events?scope=past`: aquí no se conoce su fecha ni su estado.
   */
  backTo?: { href: string; label: string } | null;
}) {
  const { user, loading, entity, setEntity, logout } = useUser();
  const pathname = usePathname();
  const router = useRouter();
  const [navOpen, setNavOpen] = useState(false);
  /** Dónde se pinta el botón del chat: abajo del menú. */
  const [chatSlot, setChatSlot] = useState<HTMLElement | null>(null);
  // Escritorio: el menú lateral puede quedar como riel de iconos; se recuerda en este navegador.
  const [rail, setRail] = useState(false);
  const menuRef = useRef<HTMLElement>(null);
  // Dentro de un evento, la barra dice de dónde viene y lleva de regreso.
  const crumb =
    backTo ?? (/^\/events\/(?!new)[^/]+/.test(pathname || '') ? { href: '/events?scope=active', label: 'Eventos' } : null);
  const ready = !loading && !!user;
  // Mientras carga la sesión manda el tema que dejó el script del layout.
  useEntityTheme(ready ? entity : null);
  // Desvanecidos de borde, línea de la barra al bajar y textos cortados con su `title`.
  useShellPolish(ready);
  // Filas con `data-href`: un toque en cualquier parte abre su elemento (orden, evento, persona…).
  useRowLinks();
  // Teléfono: la barra enseña la marca mientras el título de la pantalla está a la vista (critica-3-41).
  const barTitle = useBarTitle(ready, pathname || '');

  useEffect(() => {
    try {
      setRail(localStorage.getItem(RAIL_KEY) === '1');
    } catch {
      /* modo privado: menú abierto */
    }
  }, []);

  const toggleRail = () =>
    setRail((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(RAIL_KEY, next ? '1' : '0');
      } catch {
        /* sin persistencia, pero funciona en esta sesión */
      }
      return next;
    });

  // «[» contrae o expande el menú lateral, como en Figma o Linear (nunca mientras se escribe).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '[' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName || '')) return;
      if (window.matchMedia('(max-width: 768px)').matches) return;
      e.preventDefault();
      toggleRail();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  useEffect(() => {
    setNavOpen(false);
  }, [pathname, entity]);

  // Cada pestaña del navegador dice en qué pantalla está («Tareas · ARTA»); la campana le antepone el contador.
  useEffect(() => {
    if (!title) return;
    const count = document.title.match(/^\(\d+\+?\)\s/)?.[0] ?? '';
    document.title = `${count}${title} · ${ENTITY_NAME[entity]}`;
  }, [title, entity]);

  // Al abrir el menú el foco entra en él (si nadie se lo llevó antes, p. ej. al buscador);
  // al cerrarlo con teclado vuelve a «Más».
  useEffect(() => {
    if (!navOpen) return;
    const opener = document.activeElement as HTMLElement | null;
    const menu = menuRef.current;
    const target = menu?.querySelector<HTMLElement>('.nav a.active') ?? menu?.querySelector<HTMLElement>('.nav a');
    const id = window.setTimeout(() => {
      if (document.activeElement === opener || document.activeElement === document.body) target?.focus({ preventScroll: true });
    }, 60);
    return () => {
      window.clearTimeout(id);
      if (menu?.contains(document.activeElement)) opener?.focus({ preventScroll: true });
    };
  }, [navOpen]);

  // Con el menú abierto en el teléfono la página de atrás queda quieta.
  useScrollLock(navOpen);

  useEffect(() => {
    if (!navOpen) return;
    let tabbing = false;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNavOpen(false);
      tabbing = e.key === 'Tab';
    };
    // Salir del menú con Tab lo cierra (accesibilidad-22); los botones «Más» quedan fuera de la cuenta.
    const onFocusOut = (e: FocusEvent) => {
      const next = e.relatedTarget as HTMLElement | null;
      if (!tabbing || !next || menuRef.current?.contains(next)) return;
      if (next.getAttribute('aria-controls') === 'app-sidebar') return;
      setNavOpen(false);
    };
    const menu = menuRef.current;
    window.addEventListener('keydown', onKey, true);
    menu?.addEventListener('focusout', onFocusOut);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      menu?.removeEventListener('focusout', onFocusOut);
    };
  }, [navOpen]);

  const nav = useMemo(() => (user ? visibleNavItems(user, entity) : []), [user, entity]);
  const canCreatePo = !!user && userHasPermission(user.roleKey, user.permissions, ['po.edit', 'everything']);
  const canCreateEvent =
    !!user &&
    canAccessEventOps(user.roleKey, entity) &&
    userHasPermission(user.roleKey, user.permissions, ['event.create', 'everything']);

  // Una sola consulta de mensajes sin leer para la barra, el menú y la barra inferior.
  // Minuta 09-12-2026: el chat sale del menú y vive en una ventana flotante abajo, para todos.
  const chatUnread = useChatUnread(!!user && pathname !== '/chat');
  useFloatingFrame();

  async function switchEntity(next: EntityKey) {
    if (!user || next === entity) return;
    if (!user.entities.includes(next)) return;

    const secure = await createSecureHandoffUrl(next, '/dashboard');
    if (secure && secure.startsWith('http')) {
      window.location.href = secure;
      return;
    }

    // Same-host / local: no cross-subdomain handoff needed
    setEntity(next);
  }

  if (!ready) return <ShellSkeleton />;

  const can = (e: EntityKey) => user.entities.includes(e);
  // Módulo de la pantalla: le da su color (el mismo del icono en el menú) a la barra y al mosaico de tinta.
  const mod = (pathname || '/dashboard').split('/')[1] || 'dashboard';
  const toggleNav = () => setNavOpen((v) => !v);

  return (
    <div
      className={`shell shell--side ${rail ? 'shell--rail' : ''} ${navOpen ? 'shell--nav-open' : ''} ${barTitle ? 'shell--bar-title' : ''}`}
      data-entity={entity}
      data-mod={mod}
    >
      <a className="skip-link" href="#contenido">
        Saltar al contenido
      </a>
      {navOpen ? (
        <button
          type="button"
          className="shell-backdrop"
          aria-label="Cerrar menú"
          tabIndex={-1}
          onClick={() => setNavOpen(false)}
        />
      ) : null}

      {/* Escritorio: menú lateral fijo (o riel de iconos). Teléfono: cajón desde la izquierda; cerrado queda
          `visibility: hidden` (_sidebar.scss), fuera del Tab y del lector de pantalla (accesibilidad-15). */}
      <aside className="sidebar" id="app-sidebar" ref={menuRef} aria-label="Menú principal">
        <div className="sidebar-head">
          <Link href="/dashboard" className="sidebar-brand" aria-label="Ir al inicio">
            {entity === 'ARTA' ? (
              <Image src="/brand/arta-logo-ink.png" alt="" width={86} height={48} className="sidebar-brand__logo" priority />
            ) : (
              <span className="sidebar-brand__word">
                <strong>EXPLANADA</strong>
                <small>Auditorio Arema</small>
              </span>
            )}
            <span className="sidebar-brand__mono" aria-hidden>
              {entity === 'ARTA' ? 'a' : 'E'}
            </span>
          </Link>
          <button
            type="button"
            className="sidebar-rail-btn"
            onClick={toggleRail}
            aria-pressed={rail}
            aria-label={rail ? 'Expandir el menú' : 'Contraer el menú'}
            title={rail ? 'Expandir el menú ( [ )' : 'Contraer el menú ( [ )'}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
              <rect x="3" y="4" width="18" height="16" rx="3" stroke="currentColor" strokeWidth="1.7" />
              <path d="M9 4v16" stroke="currentColor" strokeWidth="1.7" />
              <path
                d={rail ? 'M13 10l2 2-2 2' : 'M16 10l-2 2 2 2'}
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button type="button" className="sidebar-close" aria-label="Cerrar menú" onClick={() => setNavOpen(false)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="entity-switch" role="tablist" aria-label="Entidad">
          <button
            type="button"
            role="tab"
            aria-selected={entity === 'ARTA'}
            className={entity === 'ARTA' ? 'active' : ''}
            disabled={!can('ARTA')}
            onClick={() => switchEntity('ARTA')}
            title={rail ? 'Arta' : undefined}
          >
            <span className="entity-switch__full">Arta</span>
            <span className="entity-switch__short" aria-hidden>
              A
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={entity === 'EXPLANADA'}
            className={entity === 'EXPLANADA' ? 'active' : ''}
            disabled={!can('EXPLANADA')}
            onClick={() => switchEntity('EXPLANADA')}
            title={rail ? 'Auditorio' : undefined}
          >
            <span className="entity-switch__full">Auditorio</span>
            <span className="entity-switch__short" aria-hidden>
              Au
            </span>
          </button>
        </div>

        <Suspense fallback={<nav className="nav" aria-hidden />}>
          <SidebarNav items={nav} query="" chatUnread={chatUnread} rail={rail} />
        </Suspense>

        <div className="sidebar-chat" ref={setChatSlot} />

        {/* Junta 11-09-2026: el pie del menú era un bloque de texto; ahora es la persona y un icono. */}
        <div className="sidebar-foot sidebar-foot--lite">
          <Link href="/perfil" className="sidebar-foot__me" title="Mi perfil">
            <UserChip name={user.fullName} subtitle={user.title || undefined} short />
          </Link>
          <div className="sidebar-foot__actions">
            <button type="button" className="icon-btn" onClick={logout} title="Salir" aria-label="Salir">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path
                  d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>
        </div>
      </aside>

      {/* Con el cajón abierto, lo de atrás queda inerte (como una hoja de iOS): ni foco ni toques, y el lector no lo lee. */}
      <div className="main" inert={navOpen}>
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="nav-toggle"
              aria-expanded={navOpen}
              aria-controls="app-sidebar"
              onClick={toggleNav}
            >
              <span />
              <span />
              <span />
              <span className="sr-only">Menú</span>
            </button>
            <span className="topbar-mod" aria-hidden>
              <ModuleIcon href={`/${mod}`} size={26} />
            </span>
            <Link href="/dashboard" className="topbar-brand" title="Ir al inicio">
              {entity === 'ARTA' ? 'arta' : 'Explanada'}
            </Link>
            {crumb ? (
              <Link href={crumb.href} className="topbar-crumb">
                {crumb.label}
              </Link>
            ) : null}
            {/* El título de la pantalla (h1) vive en su encabezado; la barra solo lo repite al desplazarse. */}
            <p className="topbar-title" aria-hidden>
              {title || 'Panel'}
            </p>
          </div>
          <TopbarSearch items={nav} />
          <div className="topbar-actions">
            <QuickCreate items={nav} canCreatePo={canCreatePo} canCreateEvent={canCreateEvent} />
            <NotificationBell />
            <AccountMenu name={user.fullName} title={user.title} onLogout={logout} />
          </div>
        </header>
        <main className="content" id="contenido" tabIndex={-1}>
          {/* En la app del teléfono no hay barra de arriba: la miga de regreso va aquí (telefono-40). */}
          {crumb ? (
            <Link href={crumb.href} className="app-crumb">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M15 6l-6 6 6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {crumb.label}
            </Link>
          ) : null}
          <ShellErrorBoundary resetKey={pathname || ''}>{children}</ShellErrorBoundary>
        </main>
      </div>
      <BottomNav items={nav} chatUnread={chatUnread} moreOpen={navOpen} onMore={toggleNav} roleKey={user.roleKey} />
      {/* `useSearchParams` pide su propio Suspense para no volver dinámica la pantalla. */}
      <Suspense fallback={null}>
        <RouteProgress />
      </Suspense>
      <Shortcuts items={nav} />
      <FloatingChat unread={chatUnread} hidden={pathname === '/chat'} slot={chatSlot} />
    </div>
  );
}
