'use client';

import { FormEvent, Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/app-shell/AppShell';
import {
  EventFields,
  emptyEventForm,
  eventFormErrors,
  eventPayload,
  type EventFormErrors,
} from '@/components/events/EventFields';
import { focusFirstInvalid } from '@/components/ui/Field';
import { FlashMessage } from '@/components/ui/PageChrome';
import { api, userMessage } from '@/lib/api';
import { useUser } from '@/lib/user-context';

type PastEvent = { venue?: string | null; promoter?: string | null; startsAt?: string | null; updatedAt?: string };

/** Los recintos y promotores ya usados, del más reciente al más viejo, sin repetir. */
function recent(rows: PastEvent[], key: 'venue' | 'promoter'): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const sorted = [...rows].sort((a, b) => (b.startsAt || b.updatedAt || '').localeCompare(a.startsAt || a.updatedAt || ''));
  for (const r of sorted) {
    const v = (r[key] || '').trim();
    if (!v || seen.has(v.toLowerCase())) continue;
    seen.add(v.toLowerCase());
    out.push(v);
  }
  return out.slice(0, 30);
}

export default function NewEventPage() {
  return (
    <Suspense fallback={<AppShell title="Nuevo evento">{null}</AppShell>}>
      <NewEventInner />
    </Suspense>
  );
}

/**
 * Alta de evento: el botón principal nunca se apaga para validar. Al enviar con faltantes se marca cada
 * campo con su línea y el foco va al primero. `?date=YYYY-MM-DD` (desde el calendario) precarga la fecha.
 * Al crear abre los formatos del evento con el aviso «Evento creado».
 */
function NewEventInner() {
  const { entity } = useUser();
  const router = useRouter();
  const searchParams = useSearchParams();
  const formRef = useRef<HTMLFormElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<EventFormErrors>({});
  const [tried, setTried] = useState(false);
  const preDate = searchParams.get('date');
  const [form, setForm] = useState(() =>
    emptyEventForm(preDate && /^\d{4}-\d{2}-\d{2}$/.test(preDate) ? { date: preDate } : {}),
  );
  const [suggest, setSuggest] = useState<{ venues: string[]; promoters: string[] }>({ venues: [], promoters: [] });
  const touchedVenue = useRef(false);

  // Recintos y promotores ya usados en esta entidad; en el Auditorio el recinto llega puesto.
  useEffect(() => {
    let alive = true;
    api<PastEvent[]>(`/events?entity=${entity}&scope=all`)
      .then((rows) => {
        if (!alive || !Array.isArray(rows)) return;
        const venues = recent(rows, 'venue');
        setSuggest({ venues, promoters: recent(rows, 'promoter') });
        if (entity === 'EXPLANADA' && venues[0] && !touchedVenue.current) {
          setForm((f) => (f.venue ? f : { ...f, venue: venues[0] }));
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [entity]);

  function change(next: typeof form) {
    if (next.venue !== form.venue) touchedVenue.current = true;
    setForm(next);
    // Ya intentó enviar: los avisos se apagan en cuanto el campo queda bien.
    if (tried) setErrors(eventFormErrors(next));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const found = eventFormErrors(form);
    setTried(true);
    setErrors(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => focusFirstInvalid(formRef.current));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { endsAt, ...payload } = eventPayload(form);
      const created = await api<{ id: string }>('/events', {
        method: 'POST',
        body: JSON.stringify({
          ...payload,
          ...(endsAt ? { endsAt } : {}),
          functions: payload.functions ?? undefined,
          entity,
        }),
      });
      // Lo que sigue tras crear: elegir sus formatos.
      router.push(`/events/${created.id}?tab=checklists&nuevo=1`);
    } catch (err) {
      setError(userMessage(err, 'crear el evento'));
      setBusy(false);
    }
  }

  function cancel() {
    if (typeof window !== 'undefined' && window.history.length > 1) router.back();
    else router.push('/events');
  }

  return (
    <AppShell title="Nuevo evento">
      <div className="page-workspace new-event">
        <form className="surface new-event__card" onSubmit={onSubmit} noValidate ref={formRef}>
          <header className="new-event__head">
            <h2 className="new-event__title">Nuevo evento</h2>
            <p className="new-event__lead">Nombre y fecha bastan para empezar; lo demás se completa después.</p>
          </header>

          <EventFields value={form} onChange={change} autoFocus errors={errors} suggest={suggest} />

          {error ? <FlashMessage variant="error">{error}</FlashMessage> : null}

          <div className="fx-actions">
            <button className="btn ghost" type="button" onClick={cancel}>
              Cancelar
            </button>
            <button className="btn" type="submit" disabled={busy} aria-busy={busy || undefined}>
              {busy ? 'Creando…' : 'Crear evento'}
            </button>
          </div>
        </form>
      </div>
    </AppShell>
  );
}
