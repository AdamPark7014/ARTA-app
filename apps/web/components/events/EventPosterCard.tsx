'use client';

import { useRef, useState } from 'react';
import { api, userMessage } from '@/lib/api';
import type { EventPanelProps } from './event-detail.types';

/**
 * «Arte del evento» arriba del Checklist (minuta del 09-12-2026): lo que se sube aquí es lo que se ve en
 * Eventos actuales, en el ícono del evento. Si nadie lo sube, la cartelera usa la imagen más reciente de los
 * formatos Evento General o Info Artes Shows; si tampoco hay, el nombre con «?».
 */
export function EventPosterCard({ event, closed, onChanged, flash, canEdit }: EventPanelProps & { canEdit: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const editable = canEdit && !closed;

  async function upload(file: File) {
    if (!file.type.startsWith('image/')) {
      flash('El arte va en imagen (JPG o PNG).', 'error');
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('eventId', event.id);
      fd.append('module', 'poster');
      await api('/uploads', { method: 'POST', body: fd });
      await onChanged();
      flash('Listo: el arte ya sale en Eventos actuales.', 'success');
    } catch (e) {
      flash(userMessage(e, 'subir el arte'), 'error');
    } finally {
      setBusy(false);
    }
  }

  if (!editable && !event.posterUrl) return null;

  return (
    <section className="ev-poster" aria-label="Arte del evento">
      <span className="ev-poster__thumb" aria-hidden>
        {event.posterUrl ? <img src={event.posterUrl} alt="" /> : '?'}
      </span>
      <div className="ev-poster__text">
        <strong>Arte del evento</strong>
        <p>{event.posterUrl ? 'Es el que se ve en Eventos actuales.' : 'Súbelo y aparecerá en Eventos actuales.'}</p>
      </div>
      {editable ? (
        <>
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void upload(f);
            }}
          />
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? 'Subiendo…' : event.posterUrl ? 'Cambiar arte' : 'Subir arte'}
          </button>
        </>
      ) : null}
    </section>
  );
}
