'use client';

import { canSeeAdministracion } from '@arta/rbac';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ModuleIcon } from '@/components/app-shell/ModuleIcon';
import { AppShell } from '@/components/app-shell/AppShell';
import { api } from '@/lib/api';
import { canAccessEventOps, userHasPermission, visibleNavItems, navHref } from '@/lib/access-matrix';
import { useUser } from '@/lib/user-context';

/**
 * Inicio (minuta del 09-12-2026, Arturo): «la entrada debe ser muy concreta, con pocos accesos, porque
 * los usuarios abandonan los sistemas que exigen muchos clics». Solo tres accesos con el logo de ARTA:
 * Crear evento, Eventos actuales y Eventos pasados. Lo demás vive dentro de cada evento o en el menú.
 *
 * El Inicio anterior (tablero con pendientes, KPIs y módulos) queda en el historial de Git.
 */
export default function DashboardPage() {
  const { user, entity } = useUser();
  const ops = !!user && canAccessEventOps(user.roleKey, entity);
  const canCreate = !!user && ops && userHasPermission(user.roleKey, user.permissions, ['event.create', 'everything']);
  const [counts, setCounts] = useState<{ now: number | null; past: number | null }>({ now: null, past: null });

  useEffect(() => {
    if (!ops) return;
    let alive = true;
    Promise.all([
      api<unknown[]>(`/events?entity=${entity}&scope=active`).catch(() => null),
      api<unknown[]>(`/events?entity=${entity}&scope=past`).catch(() => null),
    ]).then(([now, past]) => {
      if (alive) setCounts({ now: Array.isArray(now) ? now.length : null, past: Array.isArray(past) ? past.length : null });
    });
    return () => {
      alive = false;
    };
  }, [ops, entity]);

  const n = (v: number | null, one: string, many: string) => (v === null ? '' : `${v} ${v === 1 ? one : many}`);
  const first = user?.fullName?.split(/\s+/)[0] || '';
  const others = user && !ops ? visibleNavItems(user, entity).filter((i) => !i.hidden && i.href !== '/dashboard') : [];

  return (
    <AppShell title="Inicio">
      <div className="home3">
        {entity === 'ARTA' ? (
          <Image src="/brand/arta-logo-ink.png" alt="arta PRODUCCIONES" width={172} height={96} className="home3__logo" priority />
        ) : (
          <h1 className="ph__title">Auditorio Arema · Explanada</h1>
        )}
        {entity === 'ARTA' ? <h1 className="sr-only">Inicio</h1> : null}
        <p className="home3__hello">{first ? `Hola, ${first}. ¿Qué quieres hacer?` : '¿Qué quieres hacer?'}</p>

        {ops ? (
          <nav className="home3__grid" aria-label="Accesos">
            {canCreate ? (
              <Link href="/events/new" className="home3__card">
                <ModuleIcon id="acc_crear" size={76} />
                <span className="home3__title">Crear evento</span>
                <span className="home3__sub">Abre el checklist de creación</span>
              </Link>
            ) : null}
            <Link href="/events?scope=active" className="home3__card">
              <ModuleIcon id="acc_eventos" size={76} />
              <span className="home3__title">Eventos actuales</span>
              <span className="home3__sub">{n(counts.now, 'evento', 'eventos') || 'Los que vienen'}</span>
            </Link>
            <Link href="/events?scope=past" className="home3__card">
              <ModuleIcon id="acc_pasados" size={76} />
              <span className="home3__title">Eventos pasados</span>
              <span className="home3__sub">{n(counts.past, 'evento', 'eventos') || 'Los que ya fueron'}</span>
            </Link>
            {canSeeAdministracion((user?.roleKey || '') as never) ? (
              <Link href="/administracion" className="home3__card">
                <ModuleIcon id="acc_admin" size={76} />
                <span className="home3__title">Administración</span>
                <span className="home3__sub">El dinero de todos los eventos</span>
              </Link>
            ) : null}
          </nav>
        ) : (
          <nav className="home3__grid" aria-label="Accesos">
            {others.slice(0, 6).map((item) => (
              <Link key={navHref(item)} href={navHref(item)} className="home3__card">
                <ModuleIcon href={item.href} size={76} />
                <span className="home3__title">{item.label}</span>
              </Link>
            ))}
          </nav>
        )}
      </div>
    </AppShell>
  );
}
