'use client';

import { useEffect, useId, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { userMessage } from '@/lib/api';
import { dateInputValue, dueFromInput, type AssignPatch, type AssignPerson } from '@/components/events/ChecklistPicker';
import type { Checklist } from '@/components/events/event-detail.types';

type Props = {
  open: boolean;
  /** Formatos que aún se llenan (los entregados o listos ya no se asignan). */
  checklists: Checklist[];
  people: AssignPerson[];
  /** Fecha del evento: la fecha límite propuesta es una semana antes. */
  eventStartsAt?: string | null;
  onClose: () => void;
  onAssign: (c: Checklist, patch: AssignPatch) => Promise<void>;
  /** Terminó: cuántos, a quién y para cuándo (para la confirmación). */
  onDone: (summary: { count: number; person: string; due: string | null }) => void | Promise<void>;
};

/** Una semana antes del evento, nunca antes de hoy. */
function proposedDue(startsAt?: string | null): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (!startsAt) return '';
  const d = new Date(startsAt);
  if (Number.isNaN(d.getTime())) return '';
  d.setDate(d.getDate() - 7);
  return dateInputValue((d < today ? today : d).toISOString());
}

const plural = (n: number) => (n === 1 ? '1 formato' : `${n} formatos`);

/**
 * Asignar varios formatos de un jalón: se marcan, se elige a la persona y la fecha
 * (por defecto una semana antes del evento) y se manda la misma asignación que el
 * renglón, una por formato. Antes eran 4 toques por formato.
 */
export function FormatAssignModal({ open, checklists, people, eventStartsAt, onClose, onAssign, onDone }: Props) {
  const ids = useId();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [ownerId, setOwnerId] = useState('');
  const [due, setDue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    // Propuesta: los que no tienen responsable.
    const free = checklists.filter((c) => !c.owner && !c.ownerId).map((c) => c.id);
    setPicked(new Set(free.length ? free : checklists.map((c) => c.id)));
    setOwnerId('');
    setDue(proposedDue(eventStartsAt));
    setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submit() {
    if (busy) return;
    if (!ownerId) {
      setError('Elige a quién le toca.');
      document.getElementById(`${ids}-who`)?.focus();
      return;
    }
    if (!picked.size) {
      setError('Marca al menos un formato.');
      return;
    }
    setBusy(true);
    setError('');
    const queue = checklists.filter((c) => picked.has(c.id));
    let done = 0;
    try {
      for (const c of queue) {
        await onAssign(c, { ownerId, dueAt: dueFromInput(due) });
        done += 1;
      }
      const person = people.find((p) => p.id === ownerId)?.fullName ?? '';
      await onDone({ count: done, person, due: due || null });
    } catch (e) {
      setError(
        `${done ? `Se asignaron ${plural(done)}. ` : ''}No se pudo asignar «${queue[done]?.title ?? 'el formato'}»: ${userMessage(e)}`,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      title="Asignar responsables"
      description="Marca los formatos, elige a la persona y para cuándo. Le llega el aviso."
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button className="btn ghost" type="button" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button className="btn" type="button" disabled={busy} aria-busy={busy || undefined} onClick={() => void submit()}>
            {busy ? 'Asignando…' : picked.size ? `Asignar ${plural(picked.size)}` : 'Asignar'}
          </button>
        </>
      }
    >
      <div className="fmt-assign-bulk">
        <div className="fmt-assign-bulk__fields">
          <label className="fmt-assign-bulk__field" htmlFor={`${ids}-who`}>
            <span>Responsable</span>
            <select id={`${ids}-who`} value={ownerId} disabled={busy} onChange={(e) => setOwnerId(e.target.value)}>
              <option value="">Elige a una persona…</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName}
                </option>
              ))}
            </select>
          </label>
          <label className="fmt-assign-bulk__field" htmlFor={`${ids}-due`}>
            <span>Fecha límite</span>
            <input id={`${ids}-due`} type="date" value={due} disabled={busy} onChange={(e) => setDue(e.target.value)} />
          </label>
        </div>
        <ul className="fmt-pick__list" role="list" aria-label="Formatos por asignar">
          {checklists.map((c) => (
            <li key={c.id}>
              <label className="fmt-pick__row">
                <input type="checkbox" checked={picked.has(c.id)} disabled={busy} onChange={() => toggle(c.id)} />
                <span className="fmt-pick__name">{c.title}</span>
                <span className="fmt-pick__note">{c.owner ? c.owner.fullName : 'Sin responsable'}</span>
              </label>
            </li>
          ))}
        </ul>
        {error ? (
          <p className="fx-problem" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
