'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { ErrorState, Skeleton, useLoad } from '@/components/ui/LoadState';
import { EmptyLite } from '@/components/ui/Lite';
import { api, type EntityKey } from '@/lib/api';
import { eventWhen } from '@/lib/format';

type EventOpt = { id: string; name: string; status?: string; startsAt?: string | null; endsAt?: string | null };

const CLOSED_EVENT = new Set(['CLOSED', 'CANCELLED']);

/**
 * «Nueva orden» desde la torre: las órdenes viven en su evento, así que primero se
 * elige el evento (abiertos, el más cercano arriba) y se llega a su pestaña OC con el
 * formulario pedido (`?tab=ocs&nueva=1`). La lista se pide al abrir, no antes.
 */
export function NewOrderPicker({ open, entity, onClose }: { open: boolean; entity: EntityKey; onClose: () => void }) {
  const [q, setQ] = useState('');
  const events = useLoad(() => api<EventOpt[]>(`/events?entity=${entity}`), [entity], { enabled: open });

  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    // Lo de hoy cuenta como próximo aunque ya haya empezado.
    const now = new Date().setHours(0, 0, 0, 0);
    return (events.data ?? [])
      .filter((e) => !CLOSED_EVENT.has(e.status || ''))
      .filter((e) => !n || e.name.toLowerCase().includes(n))
      .sort((a, b) => {
        // Próximos primero (del más cercano al más lejano); los ya pasados al final.
        const ta = a.startsAt ? new Date(a.startsAt).getTime() : Infinity;
        const tb = b.startsAt ? new Date(b.startsAt).getTime() : Infinity;
        const pa = ta < now ? 1 : 0;
        const pb = tb < now ? 1 : 0;
        return pa - pb || (pa ? tb - ta : ta - tb);
      });
  }, [events.data, q]);

  return (
    <Modal open={open} title="Solicitar orden de compra" description="¿Para qué evento es?" onClose={onClose} size="sm" className="oc-layer">
      {events.status === 'loading' ? (
        <Skeleton shape="list" count={4} label="Cargando eventos" />
      ) : events.status === 'error' ? (
        <ErrorState compact title="No pudimos cargar los eventos" error={events.error} onRetry={events.reload} />
      ) : (
        <div className="oc-pick">
          {(events.data?.length ?? 0) > 6 ? (
            <input
              type="search"
              className="field oc-pick__search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar evento"
              aria-label="Buscar evento"
            />
          ) : null}
          {list.length ? (
            <ul className="oc-pick__list">
              {list.map((e) => (
                <li key={e.id}>
                  <Link className="oc-pick__item" href={`/events/${e.id}?tab=ocs&nueva=1`} onClick={onClose}>
                    <span className="oc-pick__name">{e.name}</span>
                    {e.startsAt ? <span className="oc-pick__when">{eventWhen(e.startsAt, e.endsAt)}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          ) : q.trim() ? (
            <p className="oc-pick__none">Ningún evento abierto se llama así.</p>
          ) : (
            <EmptyLite icon="+" title="Sin eventos abiertos" text="Las órdenes se piden sobre un evento abierto. Crea el evento primero.">
              <Link className="btn ghost btn-sm" href="/events/new" onClick={onClose}>
                Crear evento
              </Link>
            </EmptyLite>
          )}
        </div>
      )}
    </Modal>
  );
}
