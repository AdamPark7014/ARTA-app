'use client';

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell/AppShell';
import { EmptyLite } from '@/components/ui/Lite';
import { ErrorState, Skeleton, useLoad } from '@/components/ui/LoadState';
import { FieldSearch, PageHeader } from '@/components/ui/PageChrome';
import { api } from '@/lib/api';
import { eventWhen, hhmm } from '@/lib/format';
import { canAccessEventOps, userHasPermission } from '@/lib/access-matrix';
import { canEditEventInfo } from '@arta/rbac';
import { useUser } from '@/lib/user-context';
import { canViewClosing } from '@/lib/cierre';

type EventRow = {
  id: string;
  name: string;
  artist?: string | null;
  venue?: string | null;
  city?: string | null;
  status: string;
  startsAt?: string | null;
  endsAt?: string | null;
  updatedAt: string;
  /** Arte del evento (minuta 09-12-2026). Sin arte: el nombre con «?». */
  posterUrl?: string | null;
  pendingAuthorizedChecklists?: number;
};

type Scope = 'active' | 'past' | 'all';

const SCOPE_TITLE: Record<Scope, string> = {
  active: 'Eventos actuales',
  past: 'Eventos pasados',
  all: 'Todos los eventos',
};

function isPastEvent(e: EventRow, today: number) {
  if (e.status === 'CLOSED' || e.status === 'CANCELLED') return true;
  if (!e.startsAt) return false;
  return new Date(e.endsAt || e.startsAt).getTime() < today;
}

/** En otro año, la fecha lleva el año («Dom 20 sep 2025»): en Eventos pasados se mezclan años. */
function withYear(label: string, iso: string) {
  const y = new Date(iso).getFullYear();
  // Siempre con año (Adam, 12-12-2026).
  return /\b\d{4}\b/.test(label) ? label : `${label} ${y}`;
}

/**
 * Hora de la función junto a la fecha (Adam, 12-12-2026: «que afuera de la imagen aparezca el horario… y así,
 * pero en todos»): dos funciones del mismo show el mismo día se distinguen sin abrirlas. Medianoche = sin hora.
 */
function showTime(iso?: string | null) {
  const t = hhmm(iso);
  return !!t && t !== '00:00';
}

function twinKey(e: EventRow) {
  return `${e.name.trim().toLowerCase()}|${e.startsAt ? new Date(e.startsAt).toDateString() : ''}`;
}

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

const cap = (s: string) => (s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : s);

export default function EventsPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Eventos">
          <div className="sx-stack page-workspace">
            <Skeleton shape="list" count={6} label="Cargando eventos" />
          </div>
        </AppShell>
      }
    >
      <EventsPageInner />
    </Suspense>
  );
}

/**
 * Eventos como boletera (minuta del 09-12-2026, Arturo): el arte de cada evento con su fecha; si aún no
 * hay arte, el nombre con un signo de interrogación. El arte sale solo en cuanto se sube en el checklist.
 * Cuando pasa la fecha, el evento se va solo a Eventos pasados (lo decide el API por hora de Puebla).
 * La rejilla se ajusta al ancho: nunca hay scroll lateral.
 */
function EventsPageInner() {
  const { entity, user } = useUser();
  const searchParams = useSearchParams();
  const scopeParam = searchParams.get('scope');
  const scope: Scope = scopeParam === 'past' || scopeParam === 'all' ? scopeParam : 'active';
  /** `?ver=revision`: ligas viejas de «formatos por autorizar». */
  const revision = searchParams.get('ver') === 'revision';
  const [q, setQ] = useState('');

  const canCreate =
    !!user &&
    canAccessEventOps(user.roleKey, entity) &&
    canEditEventInfo(user, entity) &&
    userHasPermission(user.roleKey, user.permissions, ['event.create', 'everything']);

  const events = useLoad(() => api<EventRow[]>(`/events?entity=${entity}&scope=${scope}`), [entity, scope]);
  const today = startOfToday();
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (Array.isArray(events.data) ? events.data : [])
      .filter((e) => scope === 'all' || isPastEvent(e, today) === (scope === 'past'))
      .filter((e) => !revision || (e.pendingAuthorizedChecklists ?? 0) > 0)
      .filter(
        (e) =>
          !n ||
          e.name.toLowerCase().includes(n) ||
          (e.artist || '').toLowerCase().includes(n) ||
          (e.venue || '').toLowerCase().includes(n),
      )
      .sort((a, b) => {
        const ta = a.startsAt ? new Date(a.startsAt).getTime() : Number.MAX_SAFE_INTEGER;
        const tb = b.startsAt ? new Date(b.startsAt).getTime() : Number.MAX_SAFE_INTEGER;
        return scope === 'past' ? tb - ta : ta - tb;
      });
  }, [events.data, scope, q, revision, today]);
  /** Funciones del mismo show el mismo día: a la que no tiene hora se le dice «sin hora» para distinguirla. */
  const twins = useMemo(() => {
    const seen = new Map<string, number>();
    for (const e of list) if (e.startsAt) seen.set(twinKey(e), (seen.get(twinKey(e)) ?? 0) + 1);
    return new Set([...seen].filter(([, n]) => n > 1).map(([k]) => k));
  }, [list]);

  const loaded = events.data !== undefined;
  const failed = events.status === 'error' && !loaded;
  const title = revision ? 'Formatos por autorizar' : SCOPE_TITLE[scope];

  function body() {
    if (failed) {
      return (
        <ErrorState title="No pudimos cargar los eventos" detail="Revisa tu conexión e inténtalo otra vez." onRetry={events.reload} />
      );
    }
    if (!loaded) return <Skeleton shape="list" count={6} label="Cargando eventos" />;
    if (!list.length && revision && !q) {
      return (
        <div className="surface">
          <EmptyLite icon="✓" title="Nada espera autorización" text="Los formatos entregados ya están autorizados.">
            <Link className="btn ghost btn-sm" href="/events?scope=active">
              Ver eventos actuales
            </Link>
          </EmptyLite>
        </div>
      );
    }
    if (!list.length && (!canCreate || scope !== 'active' || q)) {
      return (
        <div className="surface">
          <EmptyLite
            icon="◷"
            title={q ? 'Nada con esa búsqueda' : scope === 'past' ? 'Aún no hay eventos pasados' : 'Aún no hay eventos'}
            text={q ? 'Prueba con el nombre del artista o del recinto.' : 'Cuando haya, aparecerán aquí con su arte.'}
          />
        </div>
      );
    }
    return (
      <ul className="cartel" aria-label={title}>
        {scope === 'active' && canCreate && !q && !revision ? (
          <li>
            <Link className="cartel__item cartel__new" href="/events/new">
              + Crear evento
            </Link>
          </li>
        ) : null}
        {list.map((e) => (
          <li key={e.id}>
            <Link
              className="cartel__item"
              href={revision ? `/events/${e.id}?tab=checklists&ver=revision` : `/events/${e.id}`}
            >
              <span className="cartel__art">
                {e.posterUrl ? (
                  <img src={e.posterUrl} alt="" loading="lazy" decoding="async" />
                ) : (
                  <span className="cartel__noart" aria-hidden>
                    <span className="cartel__q">?</span>
                    <b>{e.name}</b>
                  </span>
                )}
              </span>
              <span className="cartel__body">
                <span className="cartel__name">{e.name}</span>
                <span className="cartel__date">
                  {e.status === 'CANCELLED' ? 'Cancelado · ' : ''}
                  {e.startsAt ? withYear(cap(eventWhen(e.startsAt, e.endsAt).split(' · ')[0]), e.startsAt) : 'Sin fecha'}
                  {showTime(e.startsAt) ? (
                    <span className="cartel__time"> · {hhmm(e.startsAt)}</span>
                  ) : e.startsAt && twins.has(twinKey(e)) ? (
                    <span className="cartel__time"> · sin hora</span>
                  ) : null}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <AppShell title={title}>
      <div className="sx-stack page-workspace">
        <PageHeader title={title}>
          {/* Minuta 09-12-2026 (borrador): el concentrado del año vive junto a los eventos pasados. */}
          {scope === 'past' && canViewClosing(user) ? (
            <Link className="btn ghost btn-sm" href="/events/concentrado">
              Concentrado del año
            </Link>
          ) : null}
          {list.length > 6 || q ? (
            <FieldSearch value={q} onChange={setQ} placeholder="Buscar evento…" label="Buscar evento" maxWidth={280} />
          ) : null}
        </PageHeader>
        {body()}
      </div>
    </AppShell>
  );
}
