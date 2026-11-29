'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { EventFields, eventFormErrors, eventFormFromDetail, eventPayload } from '@/components/events/EventFields';
import { api, userMessage } from '@/lib/api';
import type { EventDetail } from './event-detail.types';

type Props = {
  event: EventDetail;
  open: boolean;
  onClose: () => void;
  /** Recarga el evento después de guardar. */
  onSaved: () => unknown;
  flash: (text: string, variant?: 'success' | 'error' | 'info' | 'warn') => void;
};

/**
 * «Editar datos del evento» en una ventana (critica-1-40, formularios-46): antes el formulario aparecía
 * dentro del mosaico «Datos del evento», a media página y fuera de la vista. Ahora se abre donde está la
 * persona —en cualquier pestaña—, con los mismos campos, y al guardar se cierra y avisa.
 */
export function EventEditModal({ event, open, onClose, onSaved, flash }: Props) {
  const [form, setForm] = useState(() => eventFormFromDetail(event));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    // Solo al abrir: recargar el evento mientras se escribe no debe borrar lo tecleado.
    setForm(eventFormFromDetail(event));
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const errors = eventFormErrors(form);
  const blocked = !!(errors.name || errors.date || errors.endDate);
  // El formulario llega lleno: un error aparece solo si la persona rompe algo, y se marca en su campo.

  async function save() {
    if (blocked || saving) return;
    setSaving(true);
    setError('');
    try {
      await api(`/events/${event.id}`, { method: 'PATCH', body: JSON.stringify(eventPayload(form)) });
      onClose();
      flash('Datos del evento guardados');
      await onSaved();
    } catch (e) {
      setError(userMessage(e, 'guardar los datos'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Editar datos del evento"
      size="md"
      busy={saving}
      className="ev-edit"
      footer={
        <>
          <button className="btn ghost" type="button" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button className="btn" type="submit" form="ev-edit-form" disabled={saving || blocked}>
            {saving ? 'Guardando…' : 'Guardar'}
          </button>
        </>
      }
    >
      <form
        id="ev-edit-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <EventFields value={form} onChange={setForm} errors={errors} largeName={false} />
        {error ? (
          <p className="fx-problem" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
