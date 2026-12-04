'use client';

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell/AppShell';
import { EmptyLite, Pill, Seg } from '@/components/ui/Lite';
import { ErrorState, Skeleton, useLoad } from '@/components/ui/LoadState';
import { FieldSearch, PageHeader } from '@/components/ui/PageChrome';
import { api } from '@/lib/api';
import { eventWhen, hhmm, pct } from '@/lib/format';
import { canAccessEventOps, userHasPermission } from '@/lib/access-matrix';
import { canEditEventInfo } from '@arta/rbac';
import { useUser } from '@/lib/user-context';

type EventRow = {
  id: string;
  name: string;
  artist?: string | null;
  venue?: string | null;
  city?: string | null;
  status: string;
  startsAt?: string | null;
  endsAt?: string | null;
  schedule?: string | null;
  updatedAt: string;
  /** Formatos entregados que esperan autorización (un API viejo no lo manda: cuenta como 0). */
  pendingAuthorizedChecklists?: number;
};

type HealthItem = {
  id: string;
  avgProgress: number;
  risk: 'critical' | 'watch' | 'healthy';
  checklistCount?: number;
  todoChecklists?: number;
  reviewChecklists?: number;
  overdueChecklists?: number;
  worstChecklist?: { title: string; pct: number; owner?: string | null; dueAt?: string | null } | null;
};

/**
 * «Lo siguiente» del evento (maqueta aprobada 11-11-2026), una sola idea: el formato más atrasado y quién
 * lo debe. El avance del evento ya va en la barra; aquí no se repite otro porcentaje.
 */
function nextLine(h: HealthItem | undefined): string {
  if (!h || h.checklistCount == null) return '';
  if (!h.checklistCount) return 'Sin formatos todavía';
  const todo = h.todoChecklists ?? 0;
  const review = h.reviewChecklists ?? 0;
  if (todo && h.worstChecklist) {
    // Solo el nombre de pila: el renglón es angosto.
    const who = h.worstChecklist.owner ? ` (${h.worstChecklist.owner.split(' ')[0]})` : ', sin responsable';
    const more = todo > 1 ? ` y ${todo - 1} más` : '';
    return `Falta: ${h.worstChecklist.title}${who}${more}`;
  }
  if (review) return `${review} ${review === 1 ? 'formato' : 'formatos'} por autorizar`;
  return 'Formatos al día';
}

type Scope = 'active' | 'past' | 'all';

const SCOPE_TITLE: Record<Scope, string> = {
  active: 'Eventos',
  past: 'Eventos pasados',
  all: 'Todos los eventos',
};

const STATUS: Record<string, { label: string; tone: string }> = {
  DRAFT: { label: 'Borrador', tone: 'draft' },
  CLOSED: { label: 'Cerrado', tone: 'quiet' },
  CANCELLED: { label: 'Cancelado', tone: 'quiet' },
};

const DAY = 86400000;

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function dayStart(iso: string) {
  const d = new Date(iso);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * Junta 2026-08-28: el menú separa «Eventos actuales» de «Eventos Pasados».
 * Pasado = cerrado/cancelado, o con fecha de show anterior a hoy.
 */
function isPastEvent(e: EventRow, today: number) {
  if (e.status === 'CLOSED' || e.status === 'CANCELLED') return true;
  if (!e.startsAt) return false;
  return new Date(e.endsAt || e.startsAt).getTime() < today;
}

const cap = (s: string) => (s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : s);

/**
 * Cuándo, en un renglón y sin punto medio: «Hoy, 21:00», «Mañana, 20:30», «Mié 25 nov, en 3 días»,
 * «1 – 3 ene 2027, en 40 días». Un cancelado con fecha futura no dice «en 25 días»: «Cancelado, era el jue 17 dic».
 */
function whenText(e: EventRow, today: number): string {
  if (!e.startsAt) return 'Sin fecha';
  const days = Math.round((dayStart(e.startsAt) - today) / DAY);
  const base = eventWhen(e.startsAt, e.endsAt);
  const date = base.split(' · ')[0];
  if (e.status === 'CANCELLED') return days >= 0 ? `Cancelado, era el ${date}` : cap(date);
  const time = hhmm(e.startsAt);
  const at = time && time !== '00:00' ? `, ${time}` : '';
  const multi = !!e.endsAt && dayStart(e.endsAt) > dayStart(e.startsAt);
  if (days === 0 && !multi) return `Hoy${at}`;
  if (days === 1 && !multi) return `Mañana${at}`;
  return cap(base.replace(' · ', ', '));
}

/** Lugar sin repetir la ciudad de casa: «Teatro de la Ciudad, Cholula», «Auditorio Metropolitano». */
function placeText(e: EventRow): string {
  const city = e.city && !/^puebla$/i.test(e.city.trim()) ? e.city.trim() : '';
  return [e.venue?.trim(), city].filter(Boolean).join(', ');
}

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

/** Fecha en texto sobre superficie suave (no un cuadro de tinta por evento). */
function DateChip({ iso }: { iso?: string | null }) {
  const d = iso ? new Date(iso) : null;
  return (
    <span className="ev-row__date" aria-hidden>
      {d ? (
        <>
          <span className="ev-row__day t-num">{d.getDate()}</span>
          <span className="ev-row__month">{d.toLocaleDateString('es-MX', { month: 'short' }).replace('.', '')}</span>
        </>
      ) : (
        <span className="ev-row__month">—</span>
      )}
    </span>
  );
}

/**
 * Lista de eventos en Mosaico: arriba, el show más cercano en el mosaico de tinta (el dato que manda) y
 * cuántos vienen; debajo, todos en un solo mosaico blanco como lista de renglones. La lista se pinta en
 * cuanto llega `/events`; el avance y «Lo siguiente» se completan cuando contesta `/analytics/overview`.
 */
function EventsPageInner() {
  const { entity, user } = useUser();
  const router = useRouter();
  const searchParams = useSearchParams();
  const scopeParam = searchParams.get('scope');
  const scope: Scope = scopeParam === 'past' || scopeParam === 'all' ? scopeParam : 'active';
  /** `?ver=revision` (la fila «Formatos entregados» del inicio): solo los eventos con formatos por autorizar. */
  const revision = searchParams.get('ver') === 'revision';
  const [q, setQ] = useState('');
  /** En el teléfono el buscador es una lupa de 44 que abre el campo; en escritorio siempre está. */
  const [searchOpen, setSearchOpen] = useState(false);

  const canCreate =
    !!user &&
    canAccessEventOps(user.roleKey, entity) &&
    canEditEventInfo(user, entity) &&
    userHasPermission(user.roleKey, user.permissions, ['event.create', 'everything']);

  const events = useLoad(() => api<EventRow[]>(`/events?entity=${entity}&scope=${scope}`), [entity, scope]);
  // El avance es un complemento: si tarda o falla, la lista ya está en pantalla.
  const overview = useLoad(
    () =>
      api<{ eventHealth?: HealthItem[] }>(`/analytics/overview?entity=${entity}`).then(
        (o) => new Map((Array.isArray(o?.eventHealth) ? o.eventHealth : []).map((h) => [h.id, h])),
      ),
    [entity],
  );
  const health = overview.data;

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

  const loaded = events.data !== undefined;
  const failed = events.status === 'error' && !loaded;
  const pageTitle = revision ? 'Formatos por autorizar' : SCOPE_TITLE[scope];

  // El dato que manda: en actuales, el show más cercano; en revisión, cuántos formatos esperan.
  const lead =
    !revision && !q && scope === 'active'
      ? list.find((e) => e.status !== 'CANCELLED' && e.startsAt && dayStart(e.endsAt || e.startsAt) >= today) ?? null
      : null;
  const pendingTotal = list.reduce((n, e) => n + (e.pendingAuthorizedChecklists ?? 0), 0);
  const rows = lead ? list.filter((e) => e.id !== lead.id) : list;
  const within = (days: number) =>
    list.filter((e) => e.startsAt && e.status !== 'CANCELLED' && dayStart(e.startsAt) - today >= 0 && dayStart(e.startsAt) - today < days * DAY).length;
  const atRisk = health ? list.filter((e) => ['critical', 'watch'].includes(health.get(e.id)?.risk ?? '')).length : null;

  // Pasados: los cancelados al final, en su propio grupo.
  const groups =
    scope === 'past'
      ? [
          { key: 'done', title: null as string | null, rows: rows.filter((e) => e.status !== 'CANCELLED') },
          { key: 'cancelled', title: 'Cancelados', rows: rows.filter((e) => e.status === 'CANCELLED') },
        ].filter((g) => g.rows.length)
      : [{ key: 'all', title: null as string | null, rows }];

  const search = (
    <FieldSearch value={q} onChange={setQ} placeholder="Buscar por evento, artista o recinto…" label="Buscar evento" maxWidth={320} />
  );

  function leadHealth(e: EventRow) {
    const h = health?.get(e.id);
    return { h, next: nextLine(h) };
  }

  function body() {
    if (failed) {
      // El genérico de `userMessage` repetiría el título: en su lugar, qué hacer. Un motivo concreto (permiso) se deja.
      const detail =
        events.error && !/^No pudimos cargar esto|^Algo salió mal/.test(events.error)
          ? events.error
          : 'Revisa tu conexión e inténtalo otra vez.';
      return <ErrorState title="No pudimos cargar los eventos" detail={detail} onRetry={events.reload} />;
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
    if (!list.length) {
      const who = entity === 'ARTA' ? 'Arta' : 'el Auditorio';
      return (
        <div className="surface">
          {q ? (
            <EmptyLite icon="◷" title="Nada con esa búsqueda" text="Prueba con el nombre del artista o del recinto.">
              <button type="button" className="btn ghost btn-sm" onClick={() => setQ('')}>
                Borrar búsqueda
              </button>
            </EmptyLite>
          ) : scope === 'past' ? (
            <EmptyLite icon="◷" title="Aún no hay eventos pasados" text="Los eventos aparecen aquí al terminar o al cancelarse.">
              <Link className="btn ghost btn-sm" href="/events">
                Ver actuales
              </Link>
            </EmptyLite>
          ) : (
            <EmptyLite
              icon="◷"
              title={`Aún no hay eventos en ${who}`}
              text="Cada evento reúne sus formatos, órdenes de compra, campaña y tareas."
            >
              {canCreate ? (
                <Link className="btn btn-sm" href="/events/new">
                  Nuevo evento
                </Link>
              ) : null}
            </EmptyLite>
          )}
        </div>
      );
    }

    return (
      <>
        {revision ? (
          <div className="mz ev-top">
            <section className="mz-tile ev-lead ev-lead--wide" aria-labelledby="ev-lead-title">
              <p className="ev-lead__eyebrow">Esperan tu visto bueno</p>
              <p className="ev-lead__title" id="ev-lead-title">
                <span className="ev-lead__figure t-num">{pendingTotal}</span>{' '}
                {pendingTotal === 1 ? 'formato entregado' : 'formatos entregados'}
              </p>
              <div className="ev-lead__foot">
                <p className="ev-lead__note">
                  {list.length === 1 ? `En ${list[0].name}.` : `En ${list.length} eventos. Empieza por el más cercano.`}
                </p>
                <Link className="ev-lead__go" href={`/events/${list[0].id}?tab=checklists&ver=revision`}>
                  {list.length === 1 ? 'Revisar formatos' : 'Revisar el primero'}
                </Link>
              </div>
            </section>
          </div>
        ) : lead ? (
          <div className="mz ev-top">
            <section className="mz-tile ev-lead" aria-labelledby="ev-lead-title">
              <p className="ev-lead__eyebrow">{whenText(lead, today)}</p>
              <p className="ev-lead__title" id="ev-lead-title" title={lead.name}>
                {lead.name}
              </p>
              {placeText(lead) ? <p className="ev-lead__place">{placeText(lead)}</p> : null}
              <div className="ev-lead__foot">
                <div className="ev-lead__progress">
                  {leadHealth(lead).h ? (
                    <>
                      <span className="ev-lead__progress-head">
                        <span>Avance de formatos</span>
                        <span className="t-num">{pct(leadHealth(lead).h!.avgProgress)}</span>
                      </span>
                      <span className="ev-lead__bar" aria-hidden>
                        <i style={{ width: `${Math.max(0, Math.min(100, leadHealth(lead).h!.avgProgress))}%` }} />
                      </span>
                      {leadHealth(lead).next ? <span className="ev-lead__next">{leadHealth(lead).next}</span> : null}
                    </>
                  ) : (
                    <span className="ev-lead__progress-head ev-fade">
                      <span>{overview.status === 'error' ? 'Avance no disponible' : 'Avance de formatos'}</span>
                    </span>
                  )}
                </div>
                <Link className="ev-lead__go" href={`/events/${lead.id}`}>
                  Abrir evento
                </Link>
              </div>
            </section>

            <section className="mz-tile ev-sum" aria-labelledby="ev-sum-title">
              <div className="mz-tile__head">
                <h2 id="ev-sum-title">Lo que viene</h2>
              </div>
              <dl className="ev-sum__list">
                <div>
                  <dt>Próximos 7 días</dt>
                  <dd className="t-num">{within(7)}</dd>
                </div>
                <div>
                  <dt>Próximos 30 días</dt>
                  <dd className="t-num">{within(30)}</dd>
                </div>
                <div>
                  <dt>En riesgo</dt>
                  <dd className="t-num">{atRisk ?? '—'}</dd>
                </div>
              </dl>
            </section>
          </div>
        ) : null}

        {rows.length ? (
          <section className="mz-tile ev-listtile" aria-label={revision ? 'Eventos con formatos por autorizar' : pageTitle}>
            {lead ? <h2 className="ev-listtile__title">Después</h2> : null}
            {groups.map((g) => (
              <div key={g.key} className="ev-group">
                {g.title ? (lead ? <h3 className="ev-group__title">{g.title}</h3> : <h2 className="ev-group__title">{g.title}</h2>) : null}
                <ul className="ev-list">
                  {g.rows.map((e) => {
                    const h = health?.get(e.id);
                    const status = STATUS[e.status];
                    const place = placeText(e);
                    const pendingAuth = e.pendingAuthorizedChecklists ?? 0;
                    // En revisión el renglón abre los formatos por autorizar de ese evento.
                    const href = revision ? `/events/${e.id}?tab=checklists&ver=revision` : `/events/${e.id}`;
                    const next = revision
                      ? `${pendingAuth} ${pendingAuth === 1 ? 'formato espera' : 'formatos esperan'} tu visto bueno`
                      : scope !== 'past'
                        ? nextLine(h)
                        : '';
                    const showProgress = !!h && scope !== 'past' && e.status !== 'CANCELLED';
                    return (
                      <li key={e.id}>
                        <Link className="ev-row" href={href}>
                          <DateChip iso={e.startsAt} />
                          <span className="ev-row__main">
                            <span className="ev-row__name">{e.name}</span>
                            <span className="ev-row__meta">
                              <span className="ev-row__when">{whenText(e, today)}</span>
                              {place ? <span className="ev-row__place">{place}</span> : null}
                            </span>
                          </span>
                          <span className={`ev-row__next ${next ? 'ev-fade' : ''}`}>{next}</span>
                          <span className="ev-row__end">
                            {showProgress ? (
                              <span className="ev-row__progress ev-fade" aria-label={`${pct(h!.avgProgress)} de avance`}>
                                <span className="meter">
                                  <span style={{ width: `${Math.max(0, Math.min(100, h!.avgProgress))}%` }} />
                                </span>
                                <span className="t-num">{pct(h!.avgProgress)}</span>
                              </span>
                            ) : null}
                            <span className="ev-row__flag">
                              {revision && pendingAuth > 0 ? (
                                <Pill tone="review">{pendingAuth} por autorizar</Pill>
                              ) : status ? (
                                <Pill tone={status.tone}>{status.label}</Pill>
                              ) : h?.risk === 'critical' ? (
                                <Pill tone="review">Urgente</Pill>
                              ) : h?.risk === 'watch' ? (
                                <Pill tone="quiet">Atrasado</Pill>
                              ) : h?.checklistCount && scope !== 'past' ? (
                                <Pill tone="ok">A tiempo</Pill>
                              ) : null}
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        ) : null}
      </>
    );
  }

  return (
    <AppShell title={pageTitle}>
      <div className="sx-stack page-workspace ev-page">
        <PageHeader
          title={pageTitle}
          pending={!loaded}
          description={
            !list.length && !q
              ? undefined
              : revision
              ? `${list.length} ${list.length === 1 ? 'evento' : 'eventos'} con formatos entregados`
              : `${list.length} ${list.length === 1 ? 'evento' : 'eventos'}`
          }
          below={
            revision ? undefined : (
              <div className="ev-tools">
                <Seg
                  label="Qué eventos ver"
                  value={scope}
                  onChange={(next) => {
                    const params = new URLSearchParams();
                    if (next !== 'active') params.set('scope', next);
                    const qs = params.toString();
                    router.push(qs ? `/events?${qs}` : '/events');
                  }}
                  options={[
                    { key: 'active', label: 'Actuales' },
                    { key: 'past', label: 'Pasados' },
                    { key: 'all', label: 'Todos' },
                  ]}
                />
                <button
                  type="button"
                  className="icon-btn ev-tools__lupa"
                  aria-label={searchOpen || q ? 'Cerrar búsqueda' : 'Buscar evento'}
                  aria-expanded={searchOpen || !!q}
                  onClick={() => {
                    if (searchOpen || q) {
                      setQ('');
                      setSearchOpen(false);
                    } else setSearchOpen(true);
                  }}
                >
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden focusable="false">
                    <path
                      d={searchOpen || q ? 'M6 6l12 12M18 6L6 18' : 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4'}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
                <div className={`ev-tools__search ${searchOpen || q ? 'is-open' : ''}`}>{search}</div>
              </div>
            )
          }
        >
          {revision ? (
            <Link className="btn ghost" href="/events">
              Ver todos los eventos
            </Link>
          ) : canCreate && (list.length > 0 || !loaded || failed) ? (
            <Link className="btn ghost ev-create" href="/events/new">
              Nuevo evento
            </Link>
          ) : null}
        </PageHeader>

        {body()}
      </div>
    </AppShell>
  );
}
