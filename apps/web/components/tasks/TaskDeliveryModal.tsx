'use client';

import { FormEvent, useId, useRef, useState } from 'react';
import { api, userMessage } from '@/lib/api';
import { Modal } from '@/components/ui/Modal';
import { FilePick } from '@/components/ui/UploadButton';
import type { TaskRecord } from './task-types';

type Props = {
  task: TaskRecord;
  onClose: () => void;
  onDone: (task: TaskRecord) => void;
};

/**
 * Entregar una tarea con evidencia: qué se hizo y, si hace falta, archivos. Ventana del
 * sistema (Esc, foco al campo, Tab atrapado); en el teléfono es hoja desde abajo.
 */
export function TaskDeliveryModal({ task, onClose, onDone }: Props) {
  const [note, setNote] = useState(task.completionNote || '');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const formId = useId();
  const noteId = useId();
  const errId = useId();
  const reviewer = task.createdBy?.fullName;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!note.trim() && !files.length && !task.evidences?.length) {
      setError('Escribe qué hiciste o adjunta al menos un archivo.');
      noteRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      for (const file of files) {
        const fd = new FormData();
        fd.append('file', file);
        await api(`/tasks/${task.id}/evidence`, { method: 'POST', body: fd });
      }
      const updated = await api<TaskRecord>(`/tasks/${task.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ completionNote: note }),
      });
      onDone(updated);
      onClose();
    } catch (err) {
      setError(userMessage(err, 'entregar la tarea'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      title="Entregar tarea"
      description={
        <>
          <strong>{task.title}</strong>
          {reviewer ? `. La revisa ${reviewer}.` : ''}
        </>
      }
      onClose={onClose}
      busy={busy}
      initialFocus={noteRef}
      className="tk-deliver"
      footer={
        <>
          <button className="btn ghost" type="button" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button className="btn" type="submit" form={formId} disabled={busy} aria-busy={busy || undefined}>
            {busy ? 'Enviando…' : 'Enviar entrega'}
          </button>
        </>
      }
    >
      <form id={formId} className="tk-deliver__form" onSubmit={onSubmit} noValidate>
        {task.rejectionNote ? (
          <div className="tk-detail__note" role="note">
            <strong>Cambios pedidos</strong>
            <span>{task.rejectionNote}</span>
          </div>
        ) : null}
        <div className="tk-deliver__field">
          <label htmlFor={noteId}>Qué hiciste</label>
          <textarea
            id={noteId}
            ref={noteRef}
            className="field"
            rows={4}
            value={note}
            aria-invalid={error && !note.trim() ? true : undefined}
            aria-describedby={error ? errId : undefined}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ej.: cotización enviada a 3 proveedores; elegí Sonido Quetzal."
          />
        </div>
        <FilePick
          label="Evidencia · opcional"
          files={files}
          onChange={setFiles}
          multiple
          accept="image/*,application/pdf,.xlsx,.xls,.doc,.docx"
          hint={
            task.evidences?.length
              ? `Fotos, PDF o Excel. Ya hay ${task.evidences.length} ${task.evidences.length === 1 ? 'archivo' : 'archivos'} en esta tarea.`
              : 'Fotos, PDF o Excel.'
          }
          disabled={busy}
        />
        {error ? (
          <p className="tk-deliver__error" id={errId} role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
