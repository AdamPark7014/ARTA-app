'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell/AppShell';
import { askConfirm } from '@/components/ui/AskDialog';
import { ErrorState, useLoad } from '@/components/ui/LoadState';
import { Modal } from '@/components/ui/Modal';
import { MonthCalendar, dayKey, longDayLabel, type CalendarItem } from '@/components/ui/MonthCalendar';
import { FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { api, userMessage } from '@/lib/api';
import { canAccessEventOps, userHasPermission } from '@/lib/access-matrix';
import { canEditEventInfo } from '@arta/rbac';
import { hhmm } from '@/lib/format';
import { useUser } from '@/lib/user-context';
import { DayAgenda, dayShort, type EventRow, type NoteRow } from './DayAgenda';

const MONTH_NAMES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

const isDay = (v: string | null | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * Calendario de shows: el mes con cada show en sus días y, al lado (abajo en el teléfono), la
 * agenda del día elegido. Los cancelados no salen.
 *
 * Junta 27-09-2026 (Adam): «que el equipo pueda escribir sobre el calendario». Cualquier día se
 * elige y se deja una nota corta — un recordatorio compartido, no una tarea con flujo. Todo el
 * equipo con acceso a la entidad la ve y la puede editar o borrar. La nota se escribe en una
 * ventana (hoja desde abajo en el teléfono), nunca dentro de la casilla.
 *
 * Junta 23-10-2026: el practicante (sitio y redes) lo consulta en solo lectura para preparar
 * publicaciones: los shows salen de `/calendar/events`, sin abrir el evento y sin notas nuevas.
 *
 * `useSearchParams` (el aviso que lleva a un día) pide Suspense en el build.
 */
export default function EventsCalendarPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Calendario">
          <div className="sx-stack page-workspace cal-page" />
        </AppShell>
      }
    >
      <EventsCalendarPageInner />
    </Suspense>
  );
}

type Dialog = { day: string; note: NoteRow | null };
type Toast = { text: string; tone: 'success' | 'error' };

function EventsCalendarPageInner() {
  const { entity, user } = useUser();
  /** El aviso de una nota (o Inicio) lleva a su día (`?date=YYYY-MM-DD`). */
  const focusParam = useSearchParams()?.get('date') ?? null;
  const focusDay = isDay(focusParam) ? focusParam : null;
  const today = dayKey(new Date());
  const [selected, setSelected] = useState<string>(() => focusDay ?? today);
  const [viewMonth, setViewMonth] = useState<string>(() => (focusDay ?? today).slice(0, 7));
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const [toast, setToast] = useState<Toast | null>(null);
  // Sin operación de eventos (practicante): solo lectura, sin entrar al evento ni dejar notas.
  const eventOps = user ? canAccessEventOps(user.roleKey, entity) : false;
  const readOnly = !!user && !eventOps;
  // La misma regla que el «Nuevo evento» de Inicio.
  const canCreateEvent =
    !!user &&
    eventOps &&
    canEditEventInfo(user, entity) &&
    userHasPermission(user.roleKey, user.permissions || [], ['event.create', 'everything']);

  const load = useLoad(
    () =>
      Promise.all([
        api<EventRow[]>(readOnly ? `/calendar/events?entity=${entity}` : `/events?entity=${entity}&scope=all`),
        api<NoteRow[]>(`/calendar/notes?entity=${entity}`),
      ]).then(([events, dayNotes]) => ({ events, notes: dayNotes })),
    [entity, readOnly],
    { enabled: !!user && !!entity },
  );
  const loading = load.status === 'loading';
  const failed = load.status === 'error' && !load.data;

  useEffect(() => {
    if (load.data) setNotes(load.data.notes);
  }, [load.data]);

  useEffect(() => {
    if (!focusDay) return;
    setSelected(focusDay);
    setViewMonth(focusDay.slice(0, 7));
  }, [focusDay]);

  const events = useMemo(
    () => (load.data?.events ?? []).filter((e) => e.startsAt && e.status !== 'CANCELLED'),
    [load.data],
  );

  const items = useMemo<CalendarItem[]>(
    () =>
      events.map((e) => ({
        key: e.id,
        label: e.name,
        from: e.startsAt as string,
        to: e.endsAt || e.startsAt,
        tone: 'show' as const,
        href: readOnly ? undefined : `/events/${e.id}`,
        image: e.posterUrl ?? null,
        sub: hhmm(e.startsAt) && hhmm(e.startsAt) !== '00:00' ? hhmm(e.startsAt) : undefined,
      })),
    [events, readOnly],
  );

  const notesByDay = useMemo(() => {
    const map = new Map<string, NoteRow[]>();
    for (const n of notes) {
      const list = map.get(n.date) || [];
      list.push(n);
      map.set(n.date, list);
    }
    return map;
  }, [notes]);

  /** El dato que manda: cuántos shows empiezan en el mes que se ve y cuál es el que sigue. */
  const monthShows = useMemo(
    () => events.filter((e) => dayKey(new Date(e.startsAt as string)).slice(0, 7) === viewMonth).length,
    [events, viewMonth],
  );
  const nextShow = useMemo(() => {
    const now = Date.now();
    return (
      events
        .filter((e) => new Date((e.endsAt || e.startsAt) as string).getTime() >= now)
        .sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt)))[0] ?? null
    );
  }, [events]);
  const monthName = MONTH_NAMES[Number(viewMonth.slice(5, 7)) - 1] ?? '';

  const selectDay = useCallback((day: string) => {
    setSelected(day);
    setViewMonth(day.slice(0, 7));
  }, []);

  const changeMonth = useCallback(
    (first: string) => {
      setViewMonth(first.slice(0, 7));
      setSelected(today.slice(0, 7) === first.slice(0, 7) ? today : first);
    },
    [today],
  );

  function openNew(day: string) {
    setDialog({ day, note: null });
    setDraft('');
    setDialogError('');
  }

  function openEdit(note: NoteRow) {
    setDialog({ day: note.date, note });
    setDraft(note.text);
    setDialogError('');
  }

  function closeDialog() {
    if (saving) return;
    setDialog(null);
    setDialogError('');
  }

  async function saveNote() {
    if (!dialog) return;
    const text = draft.trim();
    if (!text) {
      setDialogError('Escribe la nota antes de guardar.');
      return;
    }
    setSaving(true);
    setDialogError('');
    try {
      if (dialog.note) {
        const id = dialog.note.id;
        const updated = await api<NoteRow>(`/calendar/notes/${id}`, { method: 'PATCH', body: JSON.stringify({ text }) });
        setNotes((prev) => prev.map((n) => (n.id === id ? updated : n)));
      } else {
        const created = await api<NoteRow>('/calendar/notes', {
          method: 'POST',
          body: JSON.stringify({ entity, date: dialog.day, text }),
        });
        setNotes((prev) => [...prev, created]);
      }
      setToast({ text: `Nota guardada en el ${dayShort(dialog.day)}.`, tone: 'success' });
      setDialog(null);
    } catch (e) {
      setDialogError(userMessage(e, 'guardar la nota'));
    } finally {
      setSaving(false);
    }
  }

  async function removeNote() {
    const note = dialog?.note;
    if (!note) return;
    if (!(await askConfirm({ title: '¿Quitar esta nota del calendario?', confirmLabel: 'Quitar nota', danger: true }))) return;
    setSaving(true);
    setDialogError('');
    try {
      // Se quita de la pantalla solo cuando el servidor la borró: si falla, la nota sigue ahí y se dice.
      await api(`/calendar/notes/${note.id}`, { method: 'DELETE' });
      setNotes((prev) => prev.filter((n) => n.id !== note.id));
      setToast({ text: `Nota quitada del ${dayShort(note.date)}.`, tone: 'success' });
      setDialog(null);
    } catch (e) {
      setDialogError(userMessage(e, 'quitar la nota'));
    } finally {
      setSaving(false);
    }
  }

  const entityName = entity === 'EXPLANADA' ? 'Auditorio' : 'Arta';

  return (
    <AppShell title="Calendario">
      <div className="sx-stack page-workspace cal-page">
        <PageHeader
          title="Calendario"
          className="cal-ph"
          description={
            readOnly
              ? `Eventos de ${entityName} · solo consulta, para preparar publicaciones del sitio`
              : `Eventos de ${entityName} · elige un día para ver su agenda`
          }
        >
          {readOnly ? null : (
            <Link className="btn ghost" href="/events">
              Ver lista
            </Link>
          )}
        </PageHeader>

        {failed ? (
          <ErrorState
            compact
            title="No pudimos cargar los eventos de este mes"
            detail={!load.error || /^No pudimos cargar esto/.test(load.error) ? 'Intenta de nuevo en un momento.' : load.error}
            onRetry={load.reload}
          />
        ) : null}

        <div className="cal-layout">
          <section className="cal-ink" aria-label="Resumen del mes">
            <p className="cal-ink__label">Eventos en {monthName}</p>
            <p className="cal-ink__value">
              {loading || failed ? (
                <>
                  <span aria-hidden>—</span>
                  <span className="sr-only">Sin dato</span>
                </>
              ) : (
                monthShows
              )}
            </p>
            <div className="cal-ink__next">
              {loading ? (
                <span className="cal-ink__muted">Buscando el siguiente evento…</span>
              ) : failed ? (
                <span className="cal-ink__muted">Sin datos</span>
              ) : nextShow ? (
                <>
                  <span className="cal-ink__muted">Sigue</span>
                  {readOnly ? (
                    <span className="cal-ink__name">{nextShow.name}</span>
                  ) : (
                    <Link className="cal-ink__name" href={`/events/${nextShow.id}`}>
                      {nextShow.name}
                    </Link>
                  )}
                  <button
                    type="button"
                    className="cal-ink__when"
                    onClick={() => selectDay(dayKey(new Date(nextShow.startsAt as string)))}
                  >
                    {dayShort(dayKey(new Date(nextShow.startsAt as string)))}
                    {hhmm(nextShow.startsAt) && hhmm(nextShow.startsAt) !== '00:00' ? ` · ${hhmm(nextShow.startsAt)}` : ''}
                  </button>
                </>
              ) : (
                <span className="cal-ink__muted">No hay eventos próximos programados.</span>
              )}
            </div>
          </section>

          <div className="cal-month">
            <MonthCalendar
              items={items}
              focusDay={focusDay}
              selectedDay={selected}
              loading={loading}
              onDayClick={selectDay}
              onMonthChange={changeMonth}
              noteCount={(day) => notesByDay.get(day)?.length ?? 0}
              renderDay={(day) => {
                const dayNotes = notesByDay.get(day) || [];
                if (!dayNotes.length) return null;
                return (
                  <span className="mcal__notes" aria-hidden>
                    <span className="mcal__note" title={dayNotes[0].text}>{dayNotes[0].text}</span>
                    {dayNotes.length > 1 ? <span className="mcal__note-more">+{dayNotes.length - 1} nota{dayNotes.length > 2 ? 's' : ''}</span> : null}
                  </span>
                );
              }}
            />
          </div>

          <DayAgenda
            day={selected}
            today={today}
            events={events}
            notes={notesByDay.get(selected) || []}
            readOnly={readOnly}
            failed={failed}
            loading={loading}
            onAdd={() => openNew(selected)}
            onEdit={openEdit}
            newEventHref={canCreateEvent ? `/events/new?date=${selected}` : undefined}
          />
        </div>
      </div>

      <Modal
        open={!!dialog}
        title={dialog?.note ? 'Editar nota' : 'Nueva nota'}
        description={dialog ? `Para el ${longDayLabel(dialog.day)}. La ve todo el equipo de ${entityName}.` : undefined}
        onClose={closeDialog}
        busy={saving}
        size="sm"
        footer={
          <>
            {dialog?.note ? (
              <button type="button" className="btn ghost btn-danger cal-note__remove" disabled={saving} onClick={() => void removeNote()}>
                Quitar nota
              </button>
            ) : null}
            <button type="button" className="btn ghost" disabled={saving} onClick={closeDialog}>
              Cancelar
            </button>
            <button type="submit" className="btn" form="cal-note-form" disabled={saving} aria-busy={saving || undefined}>
              {saving ? 'Guardando…' : 'Guardar nota'}
            </button>
          </>
        }
      >
        <form
          id="cal-note-form"
          className="cal-note"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void saveNote();
          }}
        >
          <label className="fieldx__label" htmlFor="cal-note-text">
            Nota
          </label>
          <textarea
            id="cal-note-text"
            className="field cal-note__text"
            value={draft}
            maxLength={500}
            rows={4}
            data-autofocus
            placeholder="Ej. Corte de taquilla a las 12:00"
            aria-invalid={dialogError ? true : undefined}
            aria-describedby={dialogError ? 'cal-note-error' : 'cal-note-hint'}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void saveNote();
              }
            }}
          />
          {dialogError ? (
            <p className="fieldx__error" id="cal-note-error" role="alert">
              {dialogError}
            </p>
          ) : (
            <p className="fieldx__hint" id="cal-note-hint">
              {500 - draft.length} caracteres libres.
            </p>
          )}
        </form>
      </Modal>

      {toast ? (
        <FlashMessage variant={toast.tone} onDismiss={() => setToast(null)}>
          {toast.text}
        </FlashMessage>
      ) : null}
    </AppShell>
  );
}

