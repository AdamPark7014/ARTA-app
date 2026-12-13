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
import { PosterDrop } from '@/components/events/PosterDrop';

type PastEvent = { venue?: string | null; promoter?: string | null; startsAt?: string | null; updatedAt?: string };

/** Lo que se copia de un evento al duplicarlo: datos fijos y sus formatos, nunca la fecha ni los horarios. */
type SourceEvent = {
  id: string;
  name: string;
  venue?: string | null;
  city?: string | null;
  promoter?: string | null;
  description?: string | null;
  checklists?: Array<{ template?: { id?: string; key: string } | null }>;
};

type TemplateRow = { id: string; key: string };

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
 * `?desde=<id>` («Duplicar evento» del menú «Más», flujos-36) precarga nombre, recinto, ciudad, promotor y
 * descripción del original y, al crear, le copia sus formatos (sin responsables). Al crear abre los formatos
 * del evento con el aviso «Evento creado».
 */
function NewEventInner() {
  const { entity } = useUser();
  const router = useRouter();
  const searchParams = useSearchParams();
  const formRef = useRef<HTMLFormElement | null>(null);
  const [poster, setPoster] = useState<File | null>(null);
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
  const fromId = searchParams.get('desde');
  const [source, setSource] = useState<SourceEvent | null>(null);

  // Duplicar: se llena con lo del original en cuanto llega; lo que la persona ya escribió no se pisa.
  useEffect(() => {
    if (!fromId) return;
    let alive = true;
    api<SourceEvent>(`/events/${encodeURIComponent(fromId)}`)
      .then((ev) => {
        if (!alive || !ev?.id) return;
        setSource(ev);
        touchedVenue.current = true;
        setForm((f) => ({
          ...f,
          name: f.name || ev.name || '',
          venue: ev.venue || f.venue,
          city: ev.city || f.city,
          promoter: f.promoter || ev.promoter || '',
          description: f.description || ev.description || '',
        }));
      })
      .catch(() => setError('No pudimos leer el evento original. Puedes crear este desde cero.'));
    return () => {
      alive = false;
    };
  }, [fromId]);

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
      const copied = source ? await copyFormats(created.id, source) : null;
      // El arte se sube ya con el evento creado; si falla, el evento queda y se puede subir desde su ficha.
      let posterFailed = false;
      if (poster) {
        try {
          const fd = new FormData();
          fd.append('file', poster);
          fd.append('eventId', created.id);
          fd.append('module', 'poster');
          await api('/uploads', { method: 'POST', body: fd });
        } catch {
          posterFailed = true;
        }
      }
      // Lo que sigue tras crear: elegir sus formatos (o, si se duplicó, asignarles responsables).
      const next = new URLSearchParams({ tab: 'checklists', nuevo: '1' });
      if (source && copied !== null) {
        next.set('copiados', String(copied));
        next.set('de', source.name);
      }
      if (posterFailed) next.set('arte', 'pendiente');
      router.push(`/events/${created.id}?${next.toString()}`);
    } catch (err) {
      setError(userMessage(err, 'crear el evento'));
      setBusy(false);
    }
  }

  /**
   * Copia al evento nuevo los formatos del original, uno por plantilla. La lista del evento trae solo la
   * clave de la plantilla: el id sale del catálogo de esta entidad. Lo que no se pueda copiar se omite
   * (el evento ya quedó creado); el aviso dice cuántos sí.
   */
  async function copyFormats(eventId: string, from: SourceEvent): Promise<number> {
    const keys = (from.checklists ?? []).map((c) => c.template).filter(Boolean) as Array<{ id?: string; key: string }>;
    if (!keys.length) return 0;
    const catalog = await api<TemplateRow[]>(`/checklists/templates?entity=${encodeURIComponent(entity)}`).catch(
      () => [] as TemplateRow[],
    );
    const ids = [...new Set(keys.map((t) => t.id || catalog.find((row) => row.key === t.key)?.id).filter(Boolean))];
    let copied = 0;
    for (const templateId of ids) {
      try {
        await api(`/checklists/event/${eventId}/from-template`, {
          method: 'POST',
          body: JSON.stringify({ templateId }),
        });
        copied += 1;
      } catch {
        /* sigue con los demás */
      }
    }
    return copied;
  }

  function cancel() {
    if (typeof window !== 'undefined' && window.history.length > 1) router.back();
    else router.push('/events');
  }

  return (
    <AppShell title={fromId ? 'Duplicar evento' : 'Nuevo evento'}>
      <div className="page-workspace new-event">
        <form className="surface new-event__card" onSubmit={onSubmit} noValidate ref={formRef}>
          <header className="new-event__head">
            <h1 className="new-event__title">{fromId ? 'Duplicar evento' : 'Nuevo evento'}</h1>
            <p className="new-event__lead">
              {source
                ? `Con los datos y los formatos de «${source.name}». Solo faltan la fecha y los horarios.`
                : 'Nombre, fecha, funciones y su horario; lo demás se completa después.'}
            </p>
          </header>

          <EventFields value={form} onChange={change} autoFocus errors={errors} suggest={suggest} />

          <PosterDrop file={poster} onChange={setPoster} />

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
