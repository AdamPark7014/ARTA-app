'use client';

import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/app-shell/AppShell';
import { EmptyLite } from '@/components/ui/Lite';
import { ErrorState } from '@/components/ui/LoadState';
import { LoadingBlock } from '@/components/ui/LoadingBlock';
import { FlashMessage, PageHeader } from '@/components/ui/PageChrome';
import { EventWitnessPanel } from '@/components/events/lazy-panels';
import { userHasPermission } from '@/lib/access-matrix';
import { api } from '@/lib/api';
import { useUser } from '@/lib/user-context';

type WitnessEvent = {
  id: string;
  name: string;
  entity: string;
  status?: string;
  startsAt?: string | null;
  count: number;
};

function dayLabel(iso?: string | null) {
  if (!iso) return 'Sin fecha';
  return new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Testigos de publicidad fuera del evento: la pantalla del practicante, que no abre eventos.
 * Elige el show y sube ahí mismo.
 */
export default function TestigosPage() {
  const { entity, user } = useUser();
  const [events, setEvents] = useState<WitnessEvent[] | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [eventId, setEventId] = useState('');
  const [msg, setMsg] = useState<{ text: string; variant: 'success' | 'error' | 'info' | 'warn' } | null>(null);

  const load = useCallback(async () => {
    try {
      const rows = await api<WitnessEvent[]>(`/testigos/events?entity=${entity}`);
      setEvents(rows);
      setLoadError(null);
      setEventId((prev) => (rows.some((e) => e.id === prev) ? prev : rows[0]?.id ?? ''));
    } catch (e) {
      // La falla se dice en su lugar, con «Reintentar»; no como «Sin eventos».
      setLoadError(e);
    }
  }, [entity]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = events?.find((e) => e.id === eventId);
  const canEdit = userHasPermission(user?.roleKey || '', user?.permissions || [], ['testigos.edit', 'everything']);

  return (
    <AppShell title="Testigos de publicidad">
      <div className="stack page-workspace">
        <PageHeader
          title="Testigos de publicidad"
          description="Sube la foto o captura de cada anuncio publicado, por evento."
        />
        {msg ? (
          <FlashMessage variant={msg.variant} onDismiss={() => setMsg(null)}>
            {msg.text}
          </FlashMessage>
        ) : null}

        {loadError ? (
          <ErrorState title="No pudimos cargar los eventos" error={loadError} onRetry={load} />
        ) : events === null ? (
          <LoadingBlock rows={4} label="Cargando eventos…" />
        ) : !events.length ? (
          <div className="surface">
            <EmptyLite
              icon="+"
              title="Aún no hay eventos con campaña"
              text="Cuando haya shows en este negocio, aquí eliges el evento y subes sus testigos."
            />
          </div>
        ) : selected ? (
          <EventWitnessPanel
            key={selected.id}
            eventId={selected.id}
            closed={selected.status === 'CANCELLED'}
            canEdit={canEdit}
            flash={(text, variant = 'success') => setMsg({ text, variant })}
            lead={
              <label className="wt-picker">
                <span>Evento</span>
                <select value={eventId} onChange={(e) => setEventId(e.target.value)}>
                  {events.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name} · {dayLabel(e.startsAt)} · {e.count} {e.count === 1 ? 'testigo' : 'testigos'}
                    </option>
                  ))}
                </select>
              </label>
            }
          />
        ) : null}
      </div>
    </AppShell>
  );
}
