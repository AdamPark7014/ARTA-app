'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/app-shell/AppShell';
import { ModuleLauncher } from '@/components/app-shell/ModuleLauncher';
import { useChatUnread } from '@/components/app-shell/useChatUnread';
import { PageHeader } from '@/components/ui/PageChrome';
import { initials } from '@/components/ui/UserChip';
import { visibleNavItems, type NavItem } from '@/lib/access-matrix';
import { toneFor } from '@/lib/person-tone';
import { useUser } from '@/lib/user-context';

/**
 * «Todo»: cada módulo a un toque, agrupado como el menú, con su color y su número (Adam, 04-12-2026: «entrar a ver
 * todos los demás módulos genera mucha fricción… hay que buscar las cosas»). Es la cuarta pestaña del teléfono; en el
 * escritorio también sirve de mapa del sistema.
 */
export default function TodoPage() {
  const { user, entity } = useUser();
  const items = useMemo(() => (user ? visibleNavItems(user, entity).filter((i) => !i.hidden) : []), [user, entity]);
  const chatUnread = useChatUnread(items.some((i) => i.href === '/chat'));
  const groups = useMemo(() => {
    const map = new Map<string, NavItem[]>();
    for (const item of items) {
      const g = item.group || 'General';
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(item);
    }
    return Array.from(map.entries());
  }, [items]);

  return (
    <AppShell title="Todo">
      <div className="page-workspace todo">
        <PageHeader title="Todo" lead="Cada módulo a un toque." className="todo__head" />
        {user ? (
          <Link href={`/perfil/${user.id}`} className="todo__me">
            <span className="pf-avatar pf-avatar--sm" data-tone={toneFor(user.fullName)} aria-hidden>
              {initials(user.fullName)}
            </span>
            <span className="todo__me-copy">
              <strong>{user.fullName}</strong>
              <span>Tu perfil, tus pendientes y tu seguridad</span>
            </span>
            <span className="todo__chev" aria-hidden>
              ›
            </span>
          </Link>
        ) : null}
        {groups.map(([group, list]) => (
          <section key={group} className="todo__group" aria-labelledby={`todo-${group}`}>
            <h2 className="todo__title" id={`todo-${group}`}>
              {group}
            </h2>
            <ModuleLauncher items={list} badges={{ '/chat': chatUnread }} label={group} />
          </section>
        ))}
      </div>
    </AppShell>
  );
}

