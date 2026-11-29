'use client';

import { useId, useState } from 'react';
import { api, userMessage } from '@/lib/api';
import type { TaskRecord } from './task-types';

type Props = {
  task: TaskRecord;
  onDone: (task: TaskRecord) => void;
  /** Para confirmar en la pantalla qué pasó: «Entrega aprobada…». */
  onResult?: (kind: 'approved' | 'rejected', task: TaskRecord) => void;
  /** «Aprobar entrega» relleno: solo donde es el principal de la capa (el detalle). En listas va en contorno. */
  primary?: boolean;
};

/** Aprobar la entrega o pedir cambios (con motivo, que le llega a quien la entregó). */
export function TaskApprovalActions({ task, onDone, onResult, primary = false }: Props) {
  const [busy, setBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const noteId = useId();
  const errId = useId();

  if (task.status !== 'PENDING_APPROVAL') return null;

  async function approve() {
    setBusy(true);
    setError('');
    try {
      const updated = await api<TaskRecord>(`/tasks/${task.id}/approve`, { method: 'POST', body: '{}' });
      onDone(updated);
      onResult?.('approved', updated);
    } catch (e) {
      setError(userMessage(e, 'aprobar la entrega'));
    } finally {
      setBusy(false);
    }
  }

  async function reject() {
    if (!note.trim()) {
      setError('Escribe qué falta o qué hay que corregir.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const updated = await api<TaskRecord>(`/tasks/${task.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ note: note.trim() }),
      });
      onDone(updated);
      onResult?.('rejected', updated);
      setRejectOpen(false);
      setNote('');
    } catch (e) {
      setError(userMessage(e, 'pedir los cambios'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="task-approval">
      {task.completionNote ? (
        <p className="task-approval__note">
          <span className="muted">Lo que hizo:</span> {task.completionNote}
        </p>
      ) : null}
      {task.evidences?.length ? (
        <ul className="task-evidence-list" aria-label="Evidencia">
          {task.evidences.map((ev) => (
            <li key={ev.id}>
              <a href={ev.fileUrl} target="_blank" rel="noreferrer">
                {ev.label || decodeURIComponent(ev.fileUrl.split('/').pop() || 'Archivo')}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {!rejectOpen ? (
        <div className="task-approval__actions">
          <button className={primary ? 'btn' : 'btn ghost'} type="button" disabled={busy} onClick={() => void approve()}>
            {busy ? 'Aprobando…' : 'Aprobar entrega'}
          </button>
          <button className="btn ghost" type="button" disabled={busy} onClick={() => setRejectOpen(true)}>
            Pedir cambios
          </button>
        </div>
      ) : (
        <div className="task-approval__reject">
          <label className="task-approval__label" htmlFor={noteId}>
            Qué falta o qué corregir
          </label>
          <textarea
            id={noteId}
            className="field"
            rows={3}
            value={note}
            autoFocus
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errId : undefined}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ej.: falta el sello del municipio en la segunda hoja."
          />
          <div className="task-approval__actions">
            <button className={primary ? 'btn' : 'btn ghost'} type="button" disabled={busy} onClick={() => void reject()}>
              {busy ? 'Enviando…' : 'Enviar cambios'}
            </button>
            <button className="btn ghost" type="button" disabled={busy} onClick={() => setRejectOpen(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
      {error ? (
        <p className="task-approval__error" id={errId} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
