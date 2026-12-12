'use client';

import Link from 'next/link';
import { fromDayKey, longDayLabel } from '@/components/ui/MonthCalendar';
import { shortName } from '@/components/ui/UserChip';
import { hhmm, shortDate, shortDateTime } from '@/lib/format';

export type EventRow = {
  id: string;
  name: string;
  status: string;
  startsAt?: string | null;
  endsAt?: string | null;
  /** Arte del evento (mismo cartel de la lista de eventos). */
  posterUrl?: string | null;
};

export type NoteRow = {
  id: string;
  date: string;
  text: string;
  createdBy?: { id: string; fullName: string } | null;
  updatedBy?: { id: string; fullName: string } | null;
  createdAt: string;
  updatedAt: string;
};

const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

/** «mié 25 nov» */
export function dayShort(key: string) {
  const d = fromDayKey(key);
  return `${WEEKDAYS[d.getDay()]} ${shortDate(d)}`;
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function localDay(iso?: string | null) {
  if (!iso) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Shows que tocan el día (los de varios días también), por hora de inicio. */
export function showsOnDay(events: EventRow[], day: string) {
  return events
    .filter((e) => {
      const from = localDay(e.startsAt);
      const to = localDay(e.endsAt) || from;
      return !!from && from <= day && (to && to >= from ? to : from) >= day;
    })
    .sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt)));
}

/** Hora del renglón: la de inicio el primer día; los siguientes, «Sigue». */
function showTime(e: EventRow, day: string) {
  const from = localDay(e.startsAt);
  if (from && from < day) return 'Sigue';
  const t = hhmm(e.startsAt);
  // Sin hora capturada (medianoche) no se inventa una.
  return t && t !== '00:00' ? t : '—';
}

function showSub(e: EventRow, day: string) {
  const from = localDay(e.startsAt);
  const to = localDay(e.endsAt);
  if (!from || !to || to <= from) return null;
  return to > day ? `Hasta el ${dayShort(to)}` : 'Último día';
}

/**
 * La agenda del día elegido: los shows con su hora (enlace al evento) y las notas del equipo,
 * cada una con quién la dejó. Es donde se agrega o se cambia una nota: nunca dentro de la casilla.
 * Al pie, junto a «Agregar nota», el alta de un evento en ese día para quien puede crearlos.
 */
export function DayAgenda({
  day,
  today,
  events,
  notes,
  readOnly,
  failed,
  loading,
  onAdd,
  onEdit,
  newEventHref,
}: {
  day: string;
  today: string;
  events: EventRow[];
  notes: NoteRow[];
  readOnly: boolean;
  failed: boolean;
  loading: boolean;
  onAdd: () => void;
  onEdit: (note: NoteRow) => void;
  /** Alta de evento con este día ya puesto (flujos-09); solo para quien puede crear eventos. */
  newEventHref?: string;
}) {
  const shows = showsOnDay(events, day);
  const empty = !shows.length && !notes.length;
  return (
    <section className="cal-day" aria-labelledby="cal-day-title">
      <header className="cal-day__head">
        <h3 id="cal-day-title" className="cal-day__title">
          {capitalize(longDayLabel(day))}
        </h3>
        {day === today ? <span className="cal-day__today">Hoy</span> : null}
      </header>

      {loading ? (
        <div className="cal-day__skel" aria-hidden>
          <span />
          <span />
        </div>
      ) : failed ? (
        <p className="cal-day__empty">No pudimos cargar la agenda de este día.</p>
      ) : empty ? (
        <p className="cal-day__empty">
          {readOnly ? 'Nada programado este día.' : 'Nada programado. Deja una nota para el equipo si hace falta.'}
        </p>
      ) : (
        <ul className="cal-day__list">
          {shows.map((e) => {
            const time = showTime(e, day);
            // Con arte, el cartel ocupa la columna de la hora y la hora baja al renglón de abajo.
            const sub = [e.posterUrl && time !== '—' ? time : null, showSub(e, day)].filter(Boolean).join(' · ');
            const body = (
              <>
                {e.posterUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="cal-day__art" src={e.posterUrl} alt="" loading="lazy" decoding="async" />
                ) : (
                  <span className="cal-day__time">{time}</span>
                )}
                <span className="cal-day__copy">
                  <span className="cal-day__name">{e.name}</span>
                  {sub ? <span className="cal-day__sub">{sub}</span> : null}
                </span>
              </>
            );
            return (
              <li key={e.id} className="cal-day__row cal-day__row--show">
                {readOnly ? (
                  <div className="cal-day__item">{body}</div>
                ) : (
                  <Link className="cal-day__item" href={`/events/${e.id}`}>
                    {body}
                  </Link>
                )}
              </li>
            );
          })}
          {notes.map((n) => {
            const who = n.updatedBy?.fullName || n.createdBy?.fullName;
            const body = (
              <>
                <span className="cal-day__time cal-day__time--note">Nota</span>
                <span className="cal-day__copy">
                  <span className="cal-day__note">{n.text}</span>
                  <span className="cal-day__sub">
                    {who ? `${shortName(who)} · ` : ''}
                    {shortDateTime(n.updatedAt || n.createdAt)}
                  </span>
                </span>
              </>
            );
            return (
              <li key={n.id} className="cal-day__row cal-day__row--note">
                {readOnly ? (
                  <div className="cal-day__item">{body}</div>
                ) : (
                  <button type="button" className="cal-day__item" onClick={() => onEdit(n)} aria-label={`Editar nota: ${n.text}`}>
                    {body}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {readOnly ? null : (
        <div className="cal-day__foot">
          <button type="button" className="btn ghost cal-day__add" onClick={onAdd}>
            Agregar nota
          </button>
          {newEventHref ? (
            <Link className="btn ghost cal-day__add" href={newEventHref}>
              Nuevo evento este día
            </Link>
          ) : null}
        </div>
      )}
    </section>
  );
}
