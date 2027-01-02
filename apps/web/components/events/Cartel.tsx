import { eventWhen, hhmm } from '@/lib/format';

export type CartelEvent = {
  id: string;
  name: string;
  status: string;
  startsAt?: string | null;
  endsAt?: string | null;
  /** Arte del evento (minuta 09-12-2026). Sin arte: el nombre con «?». */
  posterUrl?: string | null;
};

const cap = (s: string) => (s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : s);

export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function isPastEvent(e: CartelEvent, today: number) {
  if (e.status === 'CLOSED' || e.status === 'CANCELLED') return true;
  if (!e.startsAt) return false;
  return new Date(e.endsAt || e.startsAt).getTime() < today;
}

/** «Sáb 12 dic 2026»: siempre con año (Adam, 12-12-2026). */
function dayLabel(e: CartelEvent) {
  if (!e.startsAt) return 'Sin fecha';
  const label = cap(eventWhen(e.startsAt, e.endsAt).split(' · ')[0]);
  return /\b\d{4}\b/.test(label) ? label : `${label} ${new Date(e.startsAt).getFullYear()}`;
}

/** El arte del evento; sin arte, el nombre con un signo de interrogación. */
export function CartelArt({ event }: { event: CartelEvent }) {
  return (
    <span className="cartel__art">
      {event.posterUrl ? (
        <img src={event.posterUrl} alt="" loading="lazy" decoding="async" />
      ) : (
        <span className="cartel__noart" aria-hidden>
          <span className="cartel__q">?</span>
          <b>{event.name}</b>
        </span>
      )}
    </span>
  );
}

/**
 * Fecha y hora de la función (Adam, 12-12-2026: «que afuera de la imagen aparezca el horario… en todos»).
 * Medianoche = sin hora; `twin` = hay otra función igual ese día, así que se dice «sin hora» para distinguirlas.
 */
export function CartelDate({ event, twin = false }: { event: CartelEvent; twin?: boolean }) {
  const time = hhmm(event.startsAt);
  return (
    <span className="cartel__date">
      {event.status === 'CANCELLED' ? 'Cancelado · ' : ''}
      {dayLabel(event)}
      {time && time !== '00:00' ? (
        <span className="cartel__time"> · {time}</span>
      ) : event.startsAt && twin ? (
        <span className="cartel__time"> · sin hora</span>
      ) : null}
    </span>
  );
}
