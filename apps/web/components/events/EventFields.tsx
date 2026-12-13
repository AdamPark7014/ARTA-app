'use client';

import { useId } from 'react';
import { Field } from '@/components/ui/Field';
import type { EventDetail } from './event-detail.types';

/**
 * Adam (12-12-2026): un show quedó capturado con el año equivocado. Bajo la fecha se dice el año completo
 * y, si ya pasó, se avisa para revisarlo antes de guardar.
 */
function yearHint(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const d = new Date(`${date}T12:00:00`);
  const label = d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return d < today ? `${label}. Ojo: esta fecha ya pasó; revisa el año.` : label;
}

/**
 * Datos del evento — el mismo formulario al crear y al editar.
 *
 * Junta 11-09-2026: «Artista» y «Nombre del evento» se fusionan en un solo
 * campo, «Fecha de inicio» pasa a «Fecha del evento», se agregan descripción,
 * horario y funciones, y la campaña ya no se decide aquí.
 *
 * Correcciones 30-09-2026: sin «Horario · cierra» (el cierre no se conoce y
 * varía) y un horario por función — con 2 funciones salen «Función 1» y
 * «Función 2», cada una con su hora.
 */
export type EventFormValue = {
  name: string;
  /** YYYY-MM-DD */
  date: string;
  /** Último día cuando hay varias funciones en días distintos. */
  endDate: string;
  /** HH:MM de cada función, en orden (Función 1, Función 2…). */
  times: string[];
  functions: string;
  venue: string;
  city: string;
  promoter: string;
  description: string;
};

export function emptyEventForm(defaults: Partial<EventFormValue> = {}): EventFormValue {
  return {
    name: '',
    date: '',
    endDate: '',
    times: [''],
    functions: '1',
    venue: '',
    city: 'Puebla',
    promoter: '',
    description: '',
    ...defaults,
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

function localDay(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function localTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Hasta cuántas funciones se piden horario una por una. */
export const MAX_FUNCTION_TIMES = 12;

/** Cuántos horarios pide el formulario según «Funciones» (mínimo 1). */
export function functionCount(functions: string): number {
  const n = Math.round(Number(functions));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_FUNCTION_TIMES) : 1;
}

/**
 * Horarios guardados → uno por función.
 *
 * «Función 1 — 16:00 · Función 2 — 20:00» da ['16:00', '20:00']. Los eventos
 * de antes guardaban «14:00 a 23:00» (abre a cierra): ahí solo cuenta la hora
 * de apertura, el cierre se dejó de capturar.
 */
export function parseSchedule(schedule?: string | null): string[] {
  const text = schedule || '';
  const times = (text.match(/\b\d{1,2}:\d{2}\b/g) || []).map((t) => t.padStart(5, '0'));
  if (/funci[oó]n/i.test(text)) return times;
  return times.length ? [times[0]] : [];
}

/** Lo que se guarda en `Event.schedule` y se lee en boletera, campaña y formatos. */
export function scheduleText(times: string[], functions: string): string {
  const count = functionCount(functions);
  const list = times.slice(0, count).map((t) => t.trim());
  if (count <= 1) return list[0] || '';
  return list
    .map((t, i) => (t ? `Función ${i + 1} — ${t}` : ''))
    .filter(Boolean)
    .join(' · ');
}

export function eventFormFromDetail(e: EventDetail): EventFormValue {
  const startTime = localTime(e.startsAt);
  const date = localDay(e.startsAt);
  const endDay = localDay(e.endsAt);
  const saved = parseSchedule(e.schedule);
  return {
    // Eventos viejos: si el artista no estaba ya dentro del nombre, se une.
    name:
      e.artist && !e.name.toLowerCase().includes(e.artist.toLowerCase())
        ? `${e.artist} · ${e.name}`
        : e.name,
    date,
    endDate: endDay && endDay !== date ? endDay : '',
    times: saved.length ? saved : [startTime !== '00:00' ? startTime : ''],
    functions: e.functions ? String(e.functions) : '1',
    venue: e.venue || '',
    city: e.city || '',
    promoter: e.promoter || '',
    description: e.description || '',
  };
}

function toIso(day: string, time: string): string | undefined {
  if (!day) return undefined;
  const d = new Date(`${day}T${time || '00:00'}`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

/** Lo que espera el API (`POST /events` y `PATCH /events/:id`). */
export function eventPayload(v: EventFormValue) {
  const functions = Number(v.functions);
  const firstTime = v.times.find((t) => t.trim()) || '';
  return {
    name: v.name.trim(),
    // El nombre ya lleva al artista: el campo aparte se vacía para no duplicar.
    artist: '',
    startsAt: toIso(v.date, firstTime),
    endsAt: v.endDate ? toIso(v.endDate, '23:59') ?? null : null,
    schedule: scheduleText(v.times, v.functions),
    functions: Number.isFinite(functions) && functions >= 1 ? Math.round(functions) : null,
    venue: v.venue.trim(),
    city: v.city.trim(),
    promoter: v.promoter.trim(),
    description: v.description.trim(),
  };
}

/** Por qué todavía no se puede guardar, o `null`. */
export function eventFormProblem(v: EventFormValue): string | null {
  const errors = eventFormErrors(v);
  return errors.name || errors.date || errors.functions || errors.times || errors.endDate || null;
}

export type EventFormErrors = Partial<Record<'name' | 'date' | 'endDate' | 'functions' | 'times', string>>;

/** Lo que falta, campo por campo, para marcarlo junto al campo al enviar. */
export function eventFormErrors(v: EventFormValue): EventFormErrors {
  const errors: EventFormErrors = {};
  if (!v.name.trim()) errors.name = 'Escribe el nombre del evento.';
  if (!v.date) errors.date = 'Elige la fecha del evento.';
  if (v.endDate && v.date && v.endDate < v.date) errors.endDate = 'El último día no puede ser antes de la fecha del evento.';
  // Adam, 12-12-2026: cada evento nuevo pide cuántas funciones son y la hora de cada una.
  const n = Number(v.functions);
  if (!Number.isInteger(n) || n < 1) errors.functions = 'Escribe cuántas funciones son (mínimo 1).';
  else {
    const missing = Array.from({ length: functionCount(v.functions) }, (_, i) => i).filter((i) => !v.times[i]);
    if (missing.length) {
      errors.times =
        functionCount(v.functions) === 1
          ? 'Pon la hora del show.'
          : `Falta la hora de la función ${missing.map((i) => i + 1).join(', ')}.`;
    }
  }
  return errors;
}

/**
 * Formulario de datos del evento: renglón del nombre; fecha | horario | funciones; recinto | ciudad;
 * promotor; descripción. Todos los campos a la misma altura (`.field`). `errors` marca cada campo con
 * su línea; `suggest` llena las listas de recintos y promotores ya usados.
 */
export function EventFields({
  value,
  onChange,
  autoFocus,
  errors = {},
  suggest,
  largeName = true,
}: {
  value: EventFormValue;
  onChange: (next: EventFormValue) => void;
  autoFocus?: boolean;
  errors?: EventFormErrors;
  suggest?: { venues: string[]; promoters: string[] };
  /** El nombre a 20 px en el alta; en la ventana «Editar datos» va a 16, como los demás campos (critica-1-40). */
  largeName?: boolean;
}) {
  const set = (patch: Partial<EventFormValue>) => onChange({ ...value, ...patch });
  const multiDay = Number(value.functions) > 1 || !!value.endDate;
  const count = functionCount(value.functions);
  const setTime = (index: number, time: string) => {
    const times = Array.from({ length: Math.max(count, value.times.length) }, (_, i) => value.times[i] || '');
    times[index] = time;
    set({ times });
  };
  const venuesId = useId();
  const promotersId = useId();

  return (
    <div className="fx fx--event">
      <Field label="Nombre del evento" error={errors.name}>
        <input
          className={largeName ? 'field fx-input-lg' : 'field'}
          required
          autoFocus={autoFocus}
          value={value.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder="Artista o nombre del evento"
        />
      </Field>

      <div className="fx-row fx-row--when">
        <Field label="Fecha del evento" error={errors.date} hint={yearHint(value.date)}>
          <input className="field" type="date" required value={value.date} onChange={(e) => set({ date: e.target.value })} />
        </Field>
        {count === 1 ? (
          <Field label="Horario" error={errors.times}>
            <input className="field" type="time" required value={value.times[0] || ''} onChange={(e) => setTime(0, e.target.value)} />
          </Field>
        ) : null}
        <Field label="Funciones" error={errors.functions}>
          <input
            className="field"
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={value.functions}
            onChange={(e) => set({ functions: e.target.value })}
          />
        </Field>
      </div>

      {multiDay ? (
        <div className="fx-row fx-row--times">
          <Field label="Último día" hint="Si son varios días." optional error={errors.endDate}>
            <input
              className="field"
              type="date"
              min={value.date || undefined}
              value={value.endDate}
              onChange={(e) => set({ endDate: e.target.value })}
            />
          </Field>
          {count > 1
            ? Array.from({ length: count }, (_, i) => (
                <Field
                  key={i}
                  label={`Función ${i + 1}, horario`}
                  error={!value.times[i] && errors.times ? 'Pon la hora.' : undefined}
                >
                  <input
                    className="field"
                    type="time"
                    required
                    value={value.times[i] || ''}
                    aria-label={`Horario de la función ${i + 1}`}
                    onChange={(e) => setTime(i, e.target.value)}
                  />
                </Field>
              ))
            : null}
          {Number(value.functions) > MAX_FUNCTION_TIMES ? (
            <p className="fx-hint">
              Se piden los horarios de las primeras {MAX_FUNCTION_TIMES} funciones; el resto va en la descripción.
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="fx-row fx-row--place">
        <Field label="Recinto" optional>
          <input
            className="field"
            value={value.venue}
            list={suggest?.venues.length ? venuesId : undefined}
            onChange={(e) => set({ venue: e.target.value })}
            placeholder="Ej. Auditorio Metropolitano"
          />
        </Field>
        <Field label="Ciudad" optional>
          <input className="field" value={value.city} onChange={(e) => set({ city: e.target.value })} />
        </Field>
      </div>

      <Field label="Promotor" optional>
        <input
          className="field"
          value={value.promoter}
          list={suggest?.promoters.length ? promotersId : undefined}
          onChange={(e) => set({ promoter: e.target.value })}
        />
      </Field>

      <Field label="Descripción" hint="Aparece en la boletera y en la campaña." optional>
        <textarea
          className="field"
          rows={4}
          value={value.description}
          onChange={(e) => set({ description: e.target.value })}
          placeholder="Lo que se cuenta del evento."
        />
      </Field>

      {suggest?.venues.length ? (
        <datalist id={venuesId}>
          {suggest.venues.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      ) : null}
      {suggest?.promoters.length ? (
        <datalist id={promotersId}>
          {suggest.promoters.map((v) => (
            <option key={v} value={v} />
          ))}
        </datalist>
      ) : null}
    </div>
  );
}
