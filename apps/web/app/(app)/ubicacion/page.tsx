'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { NoAccess } from '@/components/ui/EmptyState';
import { FigureStrip, type Figure } from '@/components/ui/FigureStrip';
import { EmptyLite } from '@/components/ui/Lite';
import { ErrorState, Skeleton } from '@/components/ui/LoadState';
import { PageHeader } from '@/components/ui/PageChrome';
import { api, userMessage } from '@/lib/api';
import { useUser } from '@/lib/user-context';
import { canSeeTeamLocation } from '@arta/rbac';
import type { MapMarker } from '@/components/ubicacion/TeamMap';

const TeamMap = dynamic(() => import('@/components/ubicacion/TeamMap').then((m) => m.TeamMap), {
  ssr: false,
  loading: () => <div className="geo-map" aria-hidden />,
});

type Status = 'al_dia' | 'atrasada' | 'sin_permiso' | 'apagada' | 'sin_aceptar' | 'sin_datos' | 'fuera_de_horario';

type Person = {
  id: string;
  fullName: string;
  title?: string | null;
  roleKey: string;
  status: Status;
  count: number;
  last?: { lat: number; lng: number; accuracyM?: number | null; capturedAt: string } | null;
};

type Team = { date: string; inWindow: boolean; startHour: number; endHour: number; people: Person[] };

type Route = {
  date: string;
  person: { id: string; fullName: string };
  points: Array<{ id: string; lat: number; lng: number; accuracyM?: number | null; capturedAt: string }>;
};

/** Sin rojo: nada aquí está «vencido». Lo que pide hablar con la persona lleva punto ámbar. */
const STATUS: Record<Status, { label: string; tone: 'ok' | 'warn' | 'quiet' }> = {
  al_dia: { label: 'Al día', tone: 'ok' },
  atrasada: { label: 'Sin punto reciente', tone: 'warn' },
  sin_permiso: { label: 'Sin permiso', tone: 'warn' },
  apagada: { label: 'Ubicación apagada', tone: 'warn' },
  sin_aceptar: { label: 'No ha aceptado', tone: 'warn' },
  sin_datos: { label: 'Sin datos', tone: 'quiet' },
  fuera_de_horario: { label: 'Fuera de horario', tone: 'quiet' },
};

const NEEDS_REVIEW: Status[] = ['sin_permiso', 'apagada', 'sin_aceptar', 'atrasada'];

/** La fecha de hoy en Puebla, que es la que cuenta el servidor. */
function todayInPuebla() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(new Date());
}

function clock(iso?: string | null) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

function dayLabel(date: string) {
  if (date === todayInPuebla()) return 'hoy';
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
}

/**
 * Ubicación del equipo, de 10:00 a 18:00 (docs/UBICACION.md). Solo Chacho y Arturo: a ellos no se les
 * mide. Primero el último punto de cada quien; al elegir a alguien, su recorrido del día.
 */
export default function UbicacionPage() {
  const { user } = useUser();
  const allowed = canSeeTeamLocation(user?.roleKey);
  const [date, setDate] = useState(todayInPuebla);
  const [team, setTeam] = useState<Team | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [route, setRoute] = useState<Route | null>(null);
  const [error, setError] = useState('');
  const [routeError, setRouteError] = useState('');
  const loadedAt = useRef(0);

  const load = useCallback(async () => {
    try {
      setError('');
      setTeam(await api<Team>(`/ubicacion/equipo?date=${date}`));
      loadedAt.current = Date.now();
    } catch (e) {
      setError(userMessage(e));
    }
  }, [date]);

  useEffect(() => {
    if (!allowed) return;
    setTeam(null);
    void load();
    // Dentro del horario entra un punto cada media hora: basta refrescar cada 5 minutos, y solo con la
    // pestaña a la vista. Al volver a ella, si pasó ese rato, se pide de nuevo.
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 5 * 60_000);
    function onVisible() {
      if (!document.hidden && Date.now() - loadedAt.current > 5 * 60_000) void load();
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [allowed, load]);

  useEffect(() => {
    setRouteError('');
    if (!selected) {
      setRoute(null);
      return;
    }
    let live = true;
    setRoute(null);
    api<Route>(`/ubicacion/persona/${selected}?date=${date}`)
      .then((r) => {
        if (live) setRoute(r);
      })
      .catch((e) => {
        if (live) setRouteError(userMessage(e));
      });
    return () => {
      live = false;
    };
  }, [selected, date]);

  const markers = useMemo<MapMarker[]>(() => {
    if (selected) {
      return (route?.points ?? []).map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, label: clock(p.capturedAt) }));
    }
    return (team?.people ?? [])
      .filter((p) => p.last)
      .map((p) => ({ id: p.id, lat: p.last!.lat, lng: p.last!.lng, label: p.fullName.split(' ')[0] }));
  }, [selected, route, team]);

  const people = team?.people ?? [];
  const live = people.filter((p) => p.status === 'al_dia').length;
  const problems = people.filter((p) => NEEDS_REVIEW.includes(p.status)).length;
  const selectedPerson = people.find((p) => p.id === selected);
  const today = todayInPuebla();

  return (
    <AppShell title="Ubicación">
      <div className="stack page-workspace op-geo">
        <PageHeader
          title="Ubicación del equipo"
          description="Lo que registran las apps de 10:00 a 18:00, un punto cada media hora. Solo dirección general lo ve."
          pending={allowed && !team && !error}
          lead={
            allowed && team && people.length ? (
              <>
                <strong>
                  {live} de {people.length}
                </strong>{' '}
                al día {dayLabel(date) === 'hoy' ? 'hoy' : `el ${dayLabel(date)}`}.
              </>
            ) : undefined
          }
        >
          {allowed ? (
            <label className="op-geo__day">
              <span>Día</span>
              <input
                className="input"
                type="date"
                value={date}
                max={today}
                onChange={(e) => {
                  if (!e.target.value) return;
                  setSelected(null);
                  setDate(e.target.value);
                }}
              />
            </label>
          ) : null}
        </PageHeader>

        {!allowed ? (
          <div className="eq-tile">
            <NoAccess what="la ubicación del equipo" ask="La ven Chacho y Arturo." />
          </div>
        ) : error ? (
          <ErrorState title="No pudimos cargar la ubicación" detail={error} onRetry={load} />
        ) : !team ? (
          <>
            <Skeleton shape="figs" count={2} label="Cargando ubicación" />
            <Skeleton shape="list" count={5} label="Cargando al equipo" />
          </>
        ) : !people.length ? (
          <div className="eq-tile">
            <EmptyLite
              icon="◷"
              title={date === today ? 'Nadie ha compartido su ubicación hoy' : `Nadie compartió su ubicación el ${dayLabel(date)}`}
              text="Se registra desde la app del teléfono, de 10:00 a 18:00. Elige otro día arriba para ver recorridos anteriores."
            >
              {date !== today ? (
                <button className="btn ghost" type="button" onClick={() => setDate(today)}>
                  Ver hoy
                </button>
              ) : null}
            </EmptyLite>
          </div>
        ) : (
          <>
            <FigureStrip
              label="Cifras de ubicación"
              items={
                [
                  { label: 'Al día', value: live, ink: true, sub: `de ${people.length} ${people.length === 1 ? 'persona' : 'personas'}` },
                  {
                    label: 'Por revisar',
                    value: problems,
                    sub: problems ? 'sin permiso, sin aceptar o sin punto reciente' : 'Nadie pendiente',
                  },
                ] satisfies Figure[]
              }
            />
            <div className="geo-layout">
              <section className="eq-tile op-geo__list" aria-label="Personas">
                <div className="geo-list" role="list">
                  {selected ? (
                    <button className="btn-quiet op-geo__back" type="button" onClick={() => setSelected(null)}>
                      Ver a todos
                    </button>
                  ) : null}
                  {people.map((p) => {
                    const status = STATUS[p.status];
                    return (
                      <button
                        key={p.id}
                        type="button"
                        role="listitem"
                        className={`geo-row ${selected === p.id ? 'is-on' : ''}`}
                        aria-pressed={selected === p.id}
                        onClick={() => setSelected(p.id)}
                      >
                        <span className="geo-row__name">{p.fullName}</span>
                        <span className={`eq-state eq-state--${status.tone}`}>
                          <i aria-hidden />
                          {status.label}
                        </span>
                        <span className="geo-row__sub">
                          {p.last ? `Último punto ${clock(p.last.capturedAt)} · ${p.count} en el día` : p.title || 'Sin puntos en este día'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
              <section className="eq-tile op-geo__map" aria-label={selectedPerson ? `Recorrido de ${selectedPerson.fullName}` : 'Mapa del equipo'}>
                <TeamMap markers={markers} route={!!selected} />
                {routeError ? (
                  <div className="op-pad">
                    <ErrorState compact title="No pudimos cargar el recorrido" detail={routeError} />
                  </div>
                ) : null}
                {route?.points.length ? (
                  <ul className="geo-points" aria-label={`Puntos de ${route.person.fullName}`}>
                    {route.points.map((p) => (
                      <li key={p.id}>
                        <span>{clock(p.capturedAt)}</span>
                        <a href={`https://www.google.com/maps?q=${p.lat},${p.lng}`} target="_blank" rel="noreferrer">
                          Abrir en Google Maps
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
