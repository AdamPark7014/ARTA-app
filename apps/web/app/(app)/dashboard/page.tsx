'use client';

import Link from 'next/link';
import { useMemo, type ReactNode } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { EmptyLite, Pill } from '@/components/ui/Lite';
import { ErrorState, useLoad } from '@/components/ui/LoadState';
import { PageHeader } from '@/components/ui/PageChrome';
import { api } from '@/lib/api';
import { canAccessEventOps, userHasPermission, visibleNavItems } from '@/lib/access-matrix';
import { canApproveFormat, canEditEventInfo, canSeeModule } from '@arta/rbac';
import { useUser } from '@/lib/user-context';
import { ModuleLauncher } from '@/components/app-shell/ModuleLauncher';
import { useChatUnread } from '@/components/app-shell/useChatUnread';
import { moneyKpi, pct } from '@/lib/format';

/** Lo que el inicio usa de `/analytics/overview` (la API trae más; aquí no se inventa nada). */
type Overview = {
  kpis: {
    eventsActive: number;
    upcoming14d: number;
    avgOpsProgress: number;
    pendingAuthorized: number;
    openTasks: number;
    overdueTasks: number;
    poPipelineAmount: number;
    poAgingOver7: number;
  };
  atRisk: Array<{ id: string; name: string; avgProgress: number; risk: string; daysToShow: number | null }>;
  upcoming: Array<{ id: string; name: string; artist?: string | null; startsAt: string; avgProgress: number }>;
  /** Activos y borradores con su fecha: de aquí salen los shows de hoy que ya empezaron. */
  eventHealth: Array<{
    id: string;
    name: string;
    artist?: string | null;
    startsAt: string | null;
    avgProgress: number;
    /** Formatos entregados que esperan visto bueno en ese evento. */
    reviewChecklists?: number;
  }>;
  alerts: Array<{ severity: string; code: string; message: string; href?: string }>;
  /** OC por estado preciso (`po-state.ts`); un API viejo no lo manda. */
  poStates?: Array<{ key: string; count: number; amount: number; over7: number; oldestDays: number }>;
};

const ZERO_KPIS: Overview['kpis'] = {
  eventsActive: 0,
  upcoming14d: 0,
  avgOpsProgress: 0,
  pendingAuthorized: 0,
  openTasks: 0,
  overdueTasks: 0,
  poPipelineAmount: 0,
  poAgingOver7: 0,
};

const list = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);

/**
 * La respuesta tal como llegue (organización nueva, API vieja o a medias): listas vacías y
 * cifras en cero en vez de romper la pantalla («data.upcoming is not iterable»).
 */
function normalize(raw: unknown): Overview {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<Overview>;
  const kpis = { ...ZERO_KPIS };
  for (const key of Object.keys(ZERO_KPIS) as Array<keyof Overview['kpis']>) {
    const n = Number(o.kpis?.[key]);
    kpis[key] = Number.isFinite(n) ? n : 0;
  }
  return {
    kpis,
    atRisk: list(o.atRisk),
    upcoming: list<Overview['upcoming'][number]>(o.upcoming).filter((e) => !!e?.startsAt),
    eventHealth: list(o.eventHealth),
    alerts: list(o.alerts),
    poStates: Array.isArray(o.poStates) ? o.poStates : undefined,
  };
}

/** Lo que el inicio lee de `/tasks/mine` para quien no ve las tareas del equipo. */
type MineTask = { status: string; dueAt?: string | null };

/** Lo que el inicio lee de `/finance/advances/pending`: solo lo que esta persona puede aprobar o pagar. */
type PendingAdvance = { id: string; amount?: string | number | null; advanceStatus?: string | null };

/**
 * Filas de OC en «Te toca a ti», una por lo que falta (junta 23-10-2026:
 * «más específicas, como sin pagar, sin tal»). Cada una lleva a la torre ya
 * filtrada. `who`: quién puede moverla (autoriza o paga).
 */
const PO_APPROVAL_ROWS: Array<{ key: string; who: 'authorize' | 'pay'; title: string; hint: string; verb: string }> = [
  // Las mismas palabras que la torre y el evento: «Por autorizar», «Por pagar», «Por comprobar» (textos-11).
  { key: 'unauthorized', who: 'authorize', title: 'OC por autorizar', hint: 'esperan tu visto bueno', verb: 'Autorizar' },
  { key: 'no_proof', who: 'pay', title: 'OC por pagar sin comprobante', hint: 'súbelo para poder pagar', verb: 'Subir' },
  { key: 'unpaid', who: 'pay', title: 'OC por pagar', hint: 'listas para pagar hoy', verb: 'Pagar' },
  { key: 'off_pay_day', who: 'pay', title: 'OC fuera de día de cobro', hint: 'se pagan el próximo día de cobro', verb: 'Ver' },
  { key: 'paid_no_proof', who: 'pay', title: 'OC por comprobar', hint: 'pagadas; falta subir el comprobante', verb: 'Subir' },
];

/** Qué hay detrás del monto comprometido: una barra por lo que le falta a cada grupo de órdenes. */
const PO_BAR_LABEL: Record<string, string> = {
  unauthorized: 'Por autorizar',
  no_proof: 'Por pagar sin comprobante',
  unpaid: 'Por pagar',
  off_pay_day: 'Fuera de día de cobro',
};

const ordenes = (n: number) => `${n} ${n === 1 ? 'orden' : 'órdenes'}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type DayEvent = { id: string; name: string; artist?: string | null; startsAt: string; avgProgress: number };

/** Avisos que el inicio ya muestra como fila propia (OC, formatos, tareas, eventos en riesgo). */
const COVERED_ALERTS = new Set(['EVENT_RISK', 'PO_AGING', 'SIG_BACKLOG', 'TASK_OVERDUE']);

/** Quién ve «Todas las tareas» (mismo conjunto que `tasks/page.tsx`): sus ligas abren la vista del equipo. */
const TEAM_ROLES = new Set(['super_admin', 'dir_general', 'dir_adjunta', 'gerente_arta', 'dir_auditorio', 'convenios']);

/** `2026-11-07` en la zona de la empresa, para abrir el calendario en el día de hoy. */
function todayInMexico(now: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(now);
}

function startOfDay(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function daysUntil(iso: string, now: Date) {
  return Math.round((startOfDay(new Date(iso)).getTime() - startOfDay(now).getTime()) / 86400000);
}

function daysLabel(days: number) {
  if (days === 0) return 'hoy';
  if (days === 1) return 'mañana';
  if (days < 0) return 'ya pasó';
  return `en ${days} días`;
}

function greeting(now: Date) {
  const h = now.getHours();
  if (h < 12) return 'Buenos días';
  if (h < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

function longDate(now: Date) {
  const weekday = now.toLocaleDateString('es-MX', { weekday: 'long' });
  const month = now.toLocaleDateString('es-MX', { month: 'long' });
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${now.getDate()} de ${month}`;
}

function hhmm(iso: string) {
  return new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace('.', '');
}

function shortWeekday(iso: string) {
  const w = new Date(iso).toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', '');
  return `${w.charAt(0).toUpperCase()}${w.slice(1)}`;
}

const clampPct = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/**
 * Mosaico de tinta: el saludo, el show que sigue y cómo va. La hora es lo más grande (lo que más se
 * consulta), el nombre debajo; un solo botón relleno en toda la pantalla.
 */
function HeroTile({
  show,
  now,
  hello,
  date,
  empty,
}: {
  show: DayEvent | null;
  now: Date;
  hello: string;
  date: string;
  /** Sin show cerca: título, línea y la acción que toca. */
  empty: { title: string; text: string; action?: { href: string; label: string } };
}) {
  const days = show ? daysUntil(show.startsAt, now) : 0;
  const progress = show ? clampPct(show.avgProgress) : 0;
  const evening = show ? new Date(show.startsAt).getHours() >= 19 : false;
  const when = !show
    ? ''
    : days <= 0
      ? `${evening ? 'Esta noche' : 'Hoy'} a las ${hhmm(show.startsAt)}`
      : days === 1
        ? `Mañana a las ${hhmm(show.startsAt)}`
        : `${shortWeekday(show.startsAt)} ${shortDate(show.startsAt)}, ${hhmm(show.startsAt)}`;
  return (
    <section className="mz-tile mz-hero" aria-labelledby="home-hello">
      <div className="mz-hero__top">
        <h1 className="mz-hero__hello" id="home-hello">
          {hello}
        </h1>
        <p className="mz-hero__date">{date}</p>
      </div>
      {show ? (
        <>
          <p className="mz-hero__headline">
            <span className="mz-hero__when t-num">{when}</span>
            <span className="mz-hero__name" title={show.name}>
              {show.name}
            </span>
          </p>
          <div className="mz-hero__foot">
            <div className="mz-hero__progress">
              <div className="mz-hero__progress-head">
                <span>
                  Avance de formatos
                  {days > 1 ? <span className="mz-hero__days">, {daysLabel(days)}</span> : null}
                </span>
                <span className="t-num">{pct(progress)}</span>
              </div>
              <span className="mz-hero__bar" aria-hidden>
                <i style={{ width: `${progress}%` }} />
              </span>
              {show.artist && !show.name.toLowerCase().includes(show.artist.toLowerCase()) ? (
                <p className="mz-hero__note" title={show.artist}>
                  {show.artist}
                </p>
              ) : null}
            </div>
            <Link className="mz-hero__go" href={`/events/${show.id}`}>
              Abrir evento
            </Link>
          </div>
        </>
      ) : (
        <>
          <p className="mz-hero__headline">
            <span className="mz-hero__when">{empty.title}</span>
            <span className="mz-hero__name">{empty.text}</span>
          </p>
          {empty.action ? (
            <div className="mz-hero__foot mz-hero__foot--end">
              <Link className="mz-hero__go" href={empty.action.href}>
                {empty.action.label}
              </Link>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

type Turn = {
  key: string;
  title: string;
  count?: number;
  sub?: string;
  verb: string;
  href?: string;
};

/** Renglón de «Te toca a ti»: cuántas, qué son y el verbo que las resuelve (pista, no botón: el renglón entero es la liga). */
function TurnRow({ title, count, sub, verb, href }: Omit<Turn, 'key'>) {
  const body = (
    <>
      {count != null ? (
        <span className="mz-turn__n t-num">{count}</span>
      ) : (
        <span className="mz-turn__n mz-turn__n--mark" aria-hidden>
          $
        </span>
      )}
      <span className="mz-turn__main">
        <span className="mz-turn__title">{title}</span>
        {sub ? <small className="mz-turn__sub" title={sub}>{sub}</small> : null}
      </span>
      <span className="mz-turn__act">
        <span className="mz-turn__verb">{verb}</span>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden focusable="false">
          <path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </>
  );
  return (
    <li>
      {href ? (
        <Link className="mz-turn" href={href}>
          {body}
        </Link>
      ) : (
        <div className="mz-turn">{body}</div>
      )}
    </li>
  );
}

const DAY_LETTER = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

function isoDay(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Los próximos 14 días en una tira: un punto por show y un toque para abrir el día. */
function FortnightStrip({ events, now }: { events: DayEvent[]; now: Date }) {
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = startOfDay(now);
    d.setDate(d.getDate() + i);
    return { d, i, shows: events.filter((e) => daysUntil(e.startsAt, now) === i) };
  });
  const total = days.reduce((n, x) => n + x.shows.length, 0);
  return (
    <section className="mz-tile mz-days" aria-labelledby="home-days">
      <div className="mz-tile__head">
        <h2 id="home-days">Próximos 14 días</h2>
        <span className="mz-tile__meta">{total === 0 ? 'Sin eventos' : plural(total, 'evento', 'eventos')}</span>
      </div>
      <ol className="mz-days__row">
        {days.map(({ d, i, shows }) => {
          const label = `${d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })}${
            shows.length ? `, ${shows.length === 1 ? shows[0].name : `${shows.length} eventos`}` : ', sin eventos'
          }`;
          const href = shows.length === 1 ? `/events/${shows[0].id}` : `/calendar?date=${isoDay(d)}`;
          return (
            <li key={i}>
              <Link
                className={`mz-day ${i === 0 ? 'is-today' : ''} ${shows.length ? 'has-shows' : ''}`}
                href={href}
                aria-current={i === 0 ? 'date' : undefined}
                title={shows.map((e) => e.name).join('\n') || undefined}
              >
                {/* El nombre empieza con lo que se ve («M 2») y sigue con la fecha completa para el lector. */}
                <span className="mz-day__w">{DAY_LETTER[d.getDay()]}</span>
                <span className="mz-day__n t-num">{d.getDate()}</span>
                <span className="sr-only">, {label}</span>
                <span className="mz-day__dots" aria-hidden>
                  {shows.slice(0, 3).map((e) => (
                    <i key={e.id} />
                  ))}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Renglón de «Requiere atención»: qué, cómo va y su estado en una píldora con punto (nunca relleno). */
function AttentionRow({ title, sub, state, tone, href }: { title: string; sub?: string; state: string; tone: string; href?: string }) {
  const body = (
    <>
      <span className="mz-row__main">
        <span className="mz-row__title">{title}</span>
        {sub ? <small className="mz-row__sub">{sub}</small> : null}
      </span>
      <Pill tone={tone}>{state}</Pill>
    </>
  );
  return (
    <li>
      {href ? (
        <Link className="mz-row" href={href}>
          {body}
        </Link>
      ) : (
        <div className="mz-row">{body}</div>
      )}
    </li>
  );
}

function TileHead({ id, title, link }: { id: string; title: string; link?: { href: string; label: string } }) {
  return (
    <div className="mz-tile__head">
      <h2 id={id}>{title}</h2>
      {link ? (
        <Link className="mz-tile__link" href={link.href}>
          {link.label}
        </Link>
      ) : null}
    </div>
  );
}

/** Esqueleto con la misma retícula que el inicio cargado: nada salta al llegar los datos. */
function HomeSkeleton() {
  return (
    <div className="home-skeleton" aria-busy="true" aria-label="Cargando el inicio">
      <div className="mz mz--top">
        <div className="mz-tile mz-hero mz-skel">
          <div className="skeleton skeleton--label" style={{ width: '38%' }} />
          <div className="skeleton skeleton--value" style={{ width: '56%', height: 40, marginTop: 24 }} />
          <div className="skeleton skeleton--value" style={{ width: '72%', height: 28, marginTop: 8 }} />
        </div>
        <div className="mz-tile mz-turns">
          <div className="skeleton skeleton--label" style={{ width: '40%' }} />
          <div className="skeleton-stack">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="skeleton skeleton--row" style={{ height: 40, marginTop: 16 }} />
            ))}
          </div>
        </div>
      </div>
      <div className="mz mz--figs" data-count={3}>
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="mz-tile mz-fig">
            <div className="skeleton skeleton--label" />
            <div className="skeleton skeleton--value" style={{ height: 40, width: '55%' }} />
            <div className="skeleton skeleton--row" style={{ width: '100%', height: 12, marginTop: 'auto' }} />
          </div>
        ))}
      </div>
      <div className="mz-tile mz-days">
        <div className="skeleton skeleton--label" style={{ width: '18%' }} />
        <div className="skeleton skeleton--row" style={{ height: 64, borderRadius: 16, marginTop: 16 }} />
      </div>
    </div>
  );
}

/**
 * Inicio (SISTEMA-VISUAL, «Mosaico»): el show que sigue en tinta, lo que te toca, tres cifras, la tira de
 * 14 días, lo que requiere atención y hoy. Todo sale de `/analytics/overview`; quien no ve las tareas del
 * equipo cuenta las suyas con `/tasks/mine`, para que la cifra coincida con la lista a la que lleva.
 */
export default function DashboardPage() {
  const { entity, user } = useUser();
  const launchItems = useMemo(
    () => (user ? visibleNavItems(user, entity)
            // Los de todos los días: sin Inicio (ya estás), ni «Nuevo evento» (está en «+») ni «Eventos pasados» (pestaña de Eventos).
            .filter((i) => !i.hidden && i.href !== '/dashboard' && i.href !== '/events/new' && i.query !== 'scope=past')
            .slice(0, 8) : []),
    [user, entity],
  );
  const chatUnread = useChatUnread(launchItems.some((i) => i.href === '/chat'));

  const role = user?.roleKey || '';
  const perms = user?.permissions || [];
  const eventOps = canAccessEventOps(role, entity);
  const canCreate =
    eventOps && !!user && canEditEventInfo(user, entity) && userHasPermission(role, perms, ['event.create', 'everything']);
  const canSeePo = !!user && canSeeModule(user, entity, 'po');
  const canAuthorizePo = userHasPermission(role, perms, ['po.authorize', 'everything']);
  const canPayPo = userHasPermission(role, perms, ['po.mark_paid', 'everything']);
  // Quien no autoriza formatos no ve «Autorizar»: la hoja no le daría el botón (callejón).
  const canApprove = !!user && canApproveFormat(user, entity, 'CUSTOM');
  const canSeeTasks = useMemo(
    () => (user ? visibleNavItems(user, entity).some((item) => item.href === '/tasks') : false),
    [user, entity],
  );
  const team = TEAM_ROLES.has(role);
  // Las ligas a Tareas abren la vista que esa persona puede ver: el equipo o solo las suyas.
  const tasksVista = team ? 'equipo' : 'mias';
  const showMosaic = eventOps && role !== 'practicante';

  const load = useLoad(() => api<unknown>(`/analytics/overview?entity=${entity}`).then(normalize), [entity], {
    enabled: !!user && showMosaic,
  });
  const mine = useLoad(() => api<MineTask[]>(`/tasks/mine?entity=${entity}`), [entity], {
    enabled: !!user && showMosaic && canSeeTasks && !team,
  });
  // Entregas de tareas que pedí y esperan que las apruebe (flujos-17).
  const requested = useLoad(() => api<MineTask[]>(`/tasks/requested?entity=${entity}`), [entity], {
    enabled: !!user && showMosaic && canSeeTasks,
  });
  // Anticipos que esta persona aprueba o paga (flujos-18); la API ya filtra por quién puede moverlos.
  const canSeeAdvances = useMemo(
    () => (user ? visibleNavItems(user, entity).some((item) => item.href === '/advances') : false),
    [user, entity],
  );
  const advances = useLoad(() => api<PendingAdvance[]>(`/finance/advances/pending?entity=${entity}`), [entity], {
    enabled: !!user && showMosaic && canSeeAdvances,
  });

  const now = useMemo(() => new Date(), []);
  const firstName = user?.fullName?.split(' ')[0] || 'equipo';
  const data = load.data;

  const agenda = useMemo(() => {
    if (!data) return { today: [] as DayEvent[], next: [] as DayEvent[] };
    const seen = new Set<string>();
    const all: DayEvent[] = [];
    for (const e of [...data.upcoming, ...data.eventHealth]) {
      if (!e?.startsAt || seen.has(e.id)) continue;
      seen.add(e.id);
      all.push({ id: e.id, name: e.name, artist: e.artist, startsAt: e.startsAt, avgProgress: e.avgProgress });
    }
    const byTime = (a: DayEvent, b: DayEvent) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
    const today = all.filter((e) => daysUntil(e.startsAt, now) === 0).sort(byTime);
    const todayIds = new Set(today.map((e) => e.id));
    // «Próximos» respeta la ventana de 14 días que ya calcula la API.
    const next = data.upcoming
      .filter((e) => !todayIds.has(e.id) && daysUntil(e.startsAt, now) > 0)
      .map((e) => ({ id: e.id, name: e.name, artist: e.artist, startsAt: e.startsAt, avgProgress: e.avgProgress }))
      .sort(byTime);
    return { today, next };
  }, [data, now]);

  // Tareas: las del equipo para quien lo ve; las propias para los demás (la cifra = la lista a la que lleva).
  const tasks = useMemo(() => {
    if (!data) return null;
    if (team) return { open: data.kpis.openTasks, overdue: data.kpis.overdueTasks };
    if (!mine.data) return null;
    const today = todayInMexico(now);
    const open = mine.data.filter((t) => t.status !== 'DONE');
    return { open: open.length, overdue: open.filter((t) => !!t.dueAt && t.dueAt.slice(0, 10) < today).length };
  }, [data, team, mine.data, now]);

  const actions = (
    <>
      {canSeeTasks ? (
        <Link className="btn ghost" href="/tasks?nueva=1">
          Nueva tarea
        </Link>
      ) : null}
      {canCreate ? (
        <Link className="btn" href="/events/new">
          Nuevo evento
        </Link>
      ) : null}
    </>
  );

  function content(): ReactNode {
    if (role === 'practicante') {
      // Junta 23-10-2026: el practicante prepara el sitio (Studio) y sube los testigos de publicidad.
      return (
        <section className="surface">
          <EmptyLite
            icon="✎"
            title="El sitio y los testigos"
            text="Prepara noticias, eventos destacados y slides en Studio; dirección los publica. Sube los testigos de publicidad de cada evento en cuanto los tengas."
          >
            <Link className="btn btn-sm" href="/studio">
              Abrir Studio
            </Link>
            <Link className="btn ghost btn-sm" href="/testigos">
              Subir testigos
            </Link>
            <Link className="btn ghost btn-sm" href="/calendar">
              Ver calendario
            </Link>
          </EmptyLite>
        </section>
      );
    }
    if (!eventOps) {
      return (
        <section className="surface">
          <EmptyLite
            icon="▤"
            title="Tus carpetas"
            text={
              role === 'solo_carpetas'
                ? 'Tu acceso es a las carpetas generales de Arta y del Auditorio.'
                : 'En esta entidad tu acceso es a las carpetas generales.'
            }
          >
            <Link className="btn btn-sm" href="/folders">
              Abrir carpetas
            </Link>
          </EmptyLite>
        </section>
      );
    }
    if (load.status === 'error' && !data) {
      return (
        <ErrorState
          title="No pudimos cargar tu inicio"
          detail="Revisa tu conexión e inténtalo otra vez."
          onRetry={load.reload}
        />
      );
    }
    if (!data) return <HomeSkeleton />;

    const k = data.kpis;
    const riskIds = new Set(data.atRisk.map((e) => `/events/${e.id}`));
    const otherAlerts = data.alerts.filter((a) => !COVERED_ALERTS.has(a.code) && !(a.href && riskIds.has(a.href)));

    // Con estados precisos, un renglón por lo que falta y solo lo que esta persona puede mover.
    const poRows: Turn[] | null = data.poStates
      ? PO_APPROVAL_ROWS.flatMap((row) => {
          const st = data.poStates?.find((x) => x.key === row.key);
          if (!st || st.count === 0) return [];
          if (row.who === 'authorize' ? !canAuthorizePo : !canPayPo) return [];
          return [
            {
              key: `po-${row.key}`,
              title: row.title,
              count: st.count,
              sub: `${moneyKpi(st.amount)}; ${st.over7 ? `${st.over7} con más de 7 días` : row.hint}`,
              verb: row.verb,
              href: `/purchase-orders?estado=${row.key}`,
            },
          ];
        })
      : null;

    const deliveries = (requested.data ?? []).filter((t) => t.status === 'PENDING_APPROVAL').length;
    // Anticipos: uno por aprobar y otro por pagar; con uno solo, la liga lo abre.
    const advanceRows: Turn[] = (['PENDING', 'APPROVED'] as const).flatMap((status) => {
      const rows = (advances.data ?? []).filter((a) => a.advanceStatus === status);
      if (!rows.length) return [];
      const amount = rows.reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
      const approve = status === 'PENDING';
      return [
        {
          key: `advances-${status}`,
          title: approve ? 'Anticipos por aprobar' : 'Anticipos por pagar',
          count: rows.length,
          sub: moneyKpi(amount),
          verb: approve ? 'Aprobar' : 'Pagar',
          href: rows.length === 1 ? `/advances?advance=${encodeURIComponent(rows[0].id)}` : '/advances',
        },
      ];
    });

    // «Formatos por autorizar → Autorizar»: con un solo evento por revisar, directo a sus formatos.
    const reviewEvents = data.eventHealth.filter((e) => (e.reviewChecklists ?? 0) > 0);
    const formatsHref =
      reviewEvents.length === 1
        ? `/events/${reviewEvents[0].id}?tab=checklists&ver=revision`
        : '/events?scope=active&ver=revision';

    const approvals: Turn[] = [
      ...(poRows ?? []),
      ...(!poRows && canSeePo && (canAuthorizePo || canPayPo) && k.poPipelineAmount > 0
        ? [
            {
              key: 'po',
              title: 'Órdenes por autorizar o pagar',
              // Corto: en el teléfono el renglón mide 258 px.
              sub: `${moneyKpi(k.poPipelineAmount)}${k.poAgingOver7 ? `; ${k.poAgingOver7} con más de 7 días` : ''}`,
              verb: 'Ver órdenes',
              // Con órdenes viejas se ve todo; si no, lo que falta autorizar.
              href: k.poAgingOver7 ? '/purchase-orders?seccion=all' : '/purchase-orders?seccion=auth',
            },
          ]
        : []),
      ...advanceRows,
      ...(canApprove && k.pendingAuthorized > 0
        ? [
            {
              key: 'formats',
              // «Por autorizar», «Autorizado» y «Sellado»: las palabras de DocStatusControl.
              title: 'Formatos por autorizar',
              count: k.pendingAuthorized,
              sub:
                reviewEvents.length === 1
                  ? `Entregados en ${reviewEvents[0].name}`
                  : 'Entregados; esperan tu autorización',
              verb: 'Autorizar',
              href: formatsHref,
            },
          ]
        : []),
      ...(deliveries > 0
        ? [
            {
              key: 'deliveries',
              title: deliveries === 1 ? 'Entrega por aprobar' : 'Entregas por aprobar',
              count: deliveries,
              sub: 'De tareas que pediste',
              verb: 'Revisar',
              href: '/tasks?filtro=por-aprobar&vista=pedidas',
            },
          ]
        : []),
      ...(canSeeTasks && tasks && tasks.overdue > 0
        ? [
            {
              key: 'tasks',
              title: team ? 'Vencidas del equipo' : tasks.overdue === 1 ? 'Tarea vencida' : 'Tareas vencidas',
              count: tasks.overdue,
              sub: `de ${tasks.open} abiertas`,
              verb: 'Ver vencidas',
              href: `/tasks?filtro=vencidas&vista=${tasksVista}`,
            },
          ]
        : []),
    ];
    const waiting = approvals.reduce((n, a) => n + (a.count ?? 0), 0);

    // El que sigue: hoy el que aún no empieza; si ya pasaron todos, el próximo.
    const nextShow =
      agenda.today.find((e) => new Date(e.startsAt).getTime() > now.getTime()) ?? agenda.next[0] ?? agenda.today[0] ?? null;
    const noEvents = data.upcoming.length === 0 && data.eventHealth.length === 0 && k.eventsActive === 0;
    const heroEmpty = noEvents
      ? {
          title: 'Aún no hay eventos',
          text: 'Crea el primer evento: aquí verás cuál sigue y cómo van sus formatos.',
          action: canCreate ? { href: '/events/new', label: 'Crear el primer evento' } : undefined,
        }
      : {
          title: 'Sin eventos cerca',
          text: 'No hay eventos en los próximos 14 días.',
          action: { href: '/events', label: 'Ver eventos' },
        };

    const poBars = (data.poStates ?? [])
      .filter((x) => PO_BAR_LABEL[x.key] && x.amount > 0)
      .map((x) => ({ key: x.key, label: PO_BAR_LABEL[x.key], amount: x.amount, count: x.count }));
    const poBarMax = Math.max(1, ...poBars.map((b) => b.amount));
    const onTime = tasks ? Math.max(0, tasks.open - tasks.overdue) : 0;
    const stripEvents = [...agenda.today, ...data.upcoming.filter((e) => daysUntil(e.startsAt, now) > 0)];
    const hasRisks = data.atRisk.length > 0 || otherAlerts.length > 0;
    const figCount = 1 + (canSeePo ? 1 : 0) + (canSeeTasks ? 1 : 0);
    const nextAfterToday = agenda.next[0];

    return (
      <>
        <div className="mz mz--top">
          <HeroTile
            show={nextShow}
            now={now}
            hello={`${greeting(now)}, ${firstName}`}
            date={longDate(now)}
            empty={heroEmpty}
          />

          {/* Teléfono (04-12-2026): los módulos a un toque, con su color y su número, debajo del show de hoy. */}
          <ModuleLauncher className="home-launch" items={launchItems} badges={{ '/chat': chatUnread }} label="Tus módulos" />

          <section className="mz-tile mz-turns" aria-labelledby="home-approvals">
            <div className="mz-tile__head">
              <h2 id="home-approvals">Te toca a ti</h2>
              <span className="mz-tile__meta">
                {waiting ? plural(waiting, 'pendiente', 'pendientes') : approvals.length ? '' : 'Al día'}
              </span>
            </div>
            {approvals.length ? (
              <ul className="mz-turns__list">
                {approvals.map(({ key, ...row }) => (
                  <TurnRow key={key} {...row} />
                ))}
              </ul>
            ) : (
              <div className="home-calm">
                <span>Nada espera tu visto bueno.</span>
                <small>Las órdenes, formatos y tareas que te toquen aparecen aquí.</small>
                {(canCreate && !noEvents) || canSeeTasks ? (
                  <span className="home-calm__actions">
                    {canCreate && !noEvents ? (
                      <Link className="btn ghost btn-sm" href="/events/new">
                        Nuevo evento
                      </Link>
                    ) : null}
                    {canSeeTasks ? (
                      <Link className="btn ghost btn-sm" href="/tasks?nueva=1">
                        Nueva tarea
                      </Link>
                    ) : null}
                  </span>
                ) : null}
              </div>
            )}
          </section>
        </div>

        <div className="mz mz--figs" data-count={figCount}>
          {canSeePo ? (
            <section className="mz-tile mz-fig" aria-labelledby="home-fig-po">
              <Link className="mz-fig__head" href="/purchase-orders">
                <span className="mz-fig__label" id="home-fig-po">
                  Comprometido sin pagar
                </span>
                <span className="mz-fig__line">
                  <span className="mz-fig__value t-num">{moneyKpi(k.poPipelineAmount)}</span>
                  {!poBars.length && k.poAgingOver7 ? (
                    <span className="mz-fig__calm">{`${k.poAgingOver7} con más de 7 días`}</span>
                  ) : null}
                </span>
              </Link>
              {poBars.length ? (
                <ul className="mz-bars">
                  {poBars.map((b) => (
                    <li key={b.key}>
                      <Link className="mz-bars__row" href={`/purchase-orders?estado=${b.key}`}>
                        <span className="mz-bars__top">
                          <span>
                            {b.label} <small>{ordenes(b.count)}</small>
                          </span>
                          <span className="t-num">{moneyKpi(b.amount)}</span>
                        </span>
                        <span className="mz-bars__bar" aria-hidden>
                          <i style={{ width: `${Math.max(4, Math.round((b.amount / poBarMax) * 100))}%` }} />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mz-fig__foot">
                  <p className="mz-fig__sub">
                    {k.poPipelineAmount
                      ? 'Suma de las órdenes que faltan por autorizar o por pagar.'
                      : 'No hay órdenes por autorizar ni por pagar.'}
                  </p>
                  <Link className="mz-tile__link" href="/purchase-orders">
                    Ver órdenes
                  </Link>
                </div>
              )}
            </section>
          ) : null}

          {canSeeTasks ? (
            <Link className="mz-tile mz-fig" href={`/tasks?filtro=abiertas&vista=${tasksVista}`}>
              <span className="mz-fig__label">{team ? 'Tareas abiertas del equipo' : 'Tus tareas abiertas'}</span>
              <span className="mz-fig__line">
                <span className="mz-fig__value t-num">{tasks ? tasks.open : '—'}</span>
                {!tasks ? (
                  <span className="mz-fig__calm">Sin datos</span>
                ) : tasks.overdue ? (
                  <span className="mz-fig__flag">{plural(tasks.overdue, 'vencida', 'vencidas')}</span>
                ) : (
                  <span className="mz-fig__calm">Al día</span>
                )}
              </span>
              {tasks && tasks.open ? (
                <>
                  <span className="mz-seg" aria-hidden>
                    {tasks.overdue ? <i className="is-late" style={{ flexGrow: tasks.overdue }} /> : null}
                    {onTime ? <i style={{ flexGrow: onTime }} /> : null}
                  </span>
                  <span className="mz-legend">
                    <span>
                      <i className="is-late" aria-hidden />
                      Vencidas {tasks.overdue}
                    </span>
                    <span>
                      <i aria-hidden />
                      En tiempo {onTime}
                    </span>
                  </span>
                </>
              ) : (
                <span className="mz-fig__sub mz-fig__sub--end">
                  {tasks ? 'No hay tareas abiertas.' : 'No pudimos contar tus tareas.'}
                </span>
              )}
            </Link>
          ) : null}

          <Link
            className="mz-tile mz-fig"
            href={canApprove && k.pendingAuthorized > 0 ? formatsHref : '/events?scope=active'}
          >
            <span className="mz-fig__label">Avance de formatos</span>
            <span className="mz-ringrow">
              <span className="mz-ring" style={{ ['--pct' as string]: clampPct(k.avgOpsProgress) }} aria-hidden>
                <span className="mz-ring__in t-num">{pct(clampPct(k.avgOpsProgress))}</span>
              </span>
              <span className="mz-ringrow__list">
                <strong>{k.pendingAuthorized ? `${k.pendingAuthorized} por autorizar` : 'Nada por autorizar'}</strong>
                <span>{plural(data.atRisk.length, 'evento en riesgo', 'eventos en riesgo')}</span>
                <span>{plural(k.eventsActive, 'evento activo', 'eventos activos')}</span>
              </span>
            </span>
            <span className="sr-only">{pct(clampPct(k.avgOpsProgress))} de avance de formatos</span>
          </Link>
        </div>

        <FortnightStrip events={stripEvents} now={now} />

        <div className={`mz mz--bottom ${hasRisks ? '' : 'is-single'}`}>
          {hasRisks ? (
            <section className="mz-tile mz-attn" aria-labelledby="home-risks">
              <TileHead id="home-risks" title="Requiere atención" link={{ href: '/events?scope=active', label: 'Ver eventos en riesgo' }} />
              <ul className="mz-rows">
                {data.atRisk.slice(0, 4).map((e) => (
                  <AttentionRow
                    key={e.id}
                    title={e.name}
                    sub={`${pct(clampPct(e.avgProgress))} de avance${
                      e.daysToShow != null && e.daysToShow >= 0 ? `, función ${daysLabel(e.daysToShow)}` : ''
                    }`}
                    state={e.risk === 'critical' ? 'Urgente' : 'En riesgo'}
                    tone={e.risk === 'critical' ? 'review' : 'quiet'}
                    href={`/events/${e.id}?tab=checklists&ver=pendientes`}
                  />
                ))}
                {otherAlerts.slice(0, 3).map((a) => (
                  <AttentionRow
                    key={`${a.code}-${a.message}`}
                    title={a.message}
                    state={a.severity === 'critical' ? 'Urgente' : 'Aviso'}
                    tone={a.severity === 'critical' ? 'review' : 'quiet'}
                    href={a.href}
                  />
                ))}
              </ul>
            </section>
          ) : null}

          <section className="mz-tile mz-today" aria-labelledby="home-today">
            <TileHead id="home-today" title="Hoy" link={{ href: `/calendar?date=${todayInMexico(now)}`, label: 'Abrir calendario' }} />
            {agenda.today.length ? (
              <ol className="tl mz-tl">
                {agenda.today.map((e) => {
                  const started = new Date(e.startsAt).getTime() <= now.getTime();
                  return (
                    <li key={e.id}>
                      <Link className="tl__row" href={`/events/${e.id}`}>
                        <span className="tl__time t-num">{hhmm(e.startsAt)}</span>
                        <span className={`tl__dot ${started ? 'is-on' : ''}`} aria-hidden />
                        <span className="tl__body">
                          <span className="tl__title">{e.name}</span>
                          <small>
                            {e.artist && !e.name.toLowerCase().includes(e.artist.toLowerCase()) ? `${e.artist}. ` : ''}
                            {pct(clampPct(e.avgProgress))} de avance
                          </small>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            ) : nextAfterToday ? (
              <p className="home-calm">
                <span>Hoy no hay función.</span>
                <small>
                  La siguiente es <Link href={`/events/${nextAfterToday.id}`}>{nextAfterToday.name}</Link>,{' '}
                  {daysLabel(daysUntil(nextAfterToday.startsAt, now))}.
                </small>
              </p>
            ) : (
              <p className="home-calm">
                <span>Hoy no hay función.</span>
                <small>Tampoco hay eventos en los próximos 14 días.</small>
              </p>
            )}
          </section>
        </div>
      </>
    );
  }

  // La cabecera aparte solo cuando no hay mosaico (el saludo vive en el mosaico de tinta).
  const header = !showMosaic || (load.status === 'error' && !data);

  return (
    <AppShell title="Inicio">
      <div className="page-workspace home">
        {header ? (
          <PageHeader
            eyebrow={longDate(now)}
            title={
              <>
                {greeting(now)}, <b>{firstName}</b>
              </>
            }
          >
            {showMosaic ? actions : null}
          </PageHeader>
        ) : null}
        {content()}
      </div>
    </AppShell>
  );
}
