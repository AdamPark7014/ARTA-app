'use client';

import { memo } from 'react';
import { AvatarStack } from '@/components/ui/AvatarStack';
import { Pill } from '@/components/ui/Lite';
import { SelectCheck } from '@/components/ui/BulkBar';
import { Menu as TaskMenu, type MenuItem as TaskMenuItem } from '@/components/ui/Menu';
import { taskAssigneeIds, taskAssigneeNames, taskDueInfo, type TaskRecord } from './task-types';

/** Estado que vale la pena decir en el renglón. Lo normal (pendiente, en curso, vista) va en gris sin punto. */
export function taskStateLabel(t: TaskRecord): { label: string; tone: 'review' | 'warn' | 'quiet' | 'plain' } | null {
  if (t.status === 'DONE') return null;
  if (t.status === 'PENDING_APPROVAL') return { label: 'Por aprobar', tone: 'review' };
  if (t.status === 'BLOCKED') return { label: 'Bloqueada', tone: 'warn' };
  if (t.rejectionNote && t.status === 'OPEN') return { label: 'Pidieron cambios', tone: 'warn' };
  if (!taskAssigneeIds(t).length) return { label: 'Sin responsable', tone: 'quiet' };
  if (t.status === 'IN_PROGRESS') return { label: 'En curso', tone: 'plain' };
  if (!t.seenAt) return { label: 'Sin abrir', tone: 'plain' };
  return { label: 'Vista, sin avance', tone: 'plain' };
}

export type TaskRowProps = {
  task: TaskRecord;
  today: string;
  /** Le toca entregarla con evidencia (es suya y la pidió alguien más). */
  needsDelivery: boolean;
  /** Quien mira puede aprobar o pedir cambios a la entrega. */
  canReview: boolean;
  canDelete: boolean;
  /** Mostrar «pidió X» (en «Mías», cuando la pidió otra persona). */
  showRequester: boolean;
  selecting: boolean;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  onComplete: (t: TaskRecord) => void;
  onOpen: (t: TaskRecord) => void;
  onDeliver: (t: TaskRecord) => void;
  onStatus: (id: string, status: string) => void;
  onDelete: (t: TaskRecord) => void;
};

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden focusable="false">
      <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function UpIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden focusable="false">
      <path d="M12 18V6M7 11l5-5 5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Renglón de tarea de 64 px: círculo para terminar (zona de 44), título y un solo dato de
 * contexto, caras de quien la tiene, la fecha en palabras y, a lo más, una acción. Lo demás
 * (persona, fecha, bloquear, eliminar, comentarios) vive en el detalle que abre el título.
 */
export const TaskRow = memo(function TaskRow({
  task: t,
  today,
  needsDelivery,
  canReview,
  canDelete,
  showRequester,
  selecting,
  selected,
  onToggleSelect,
  onComplete,
  onOpen,
  onDeliver,
  onStatus,
  onDelete,
}: TaskRowProps) {
  const done = t.status === 'DONE';
  const pending = t.status === 'PENDING_APPROVAL';
  const due = taskDueInfo(t, today);
  const state = taskStateLabel(t);
  const names = taskAssigneeNames(t);
  const closed = done || pending;

  const menu: TaskMenuItem[] = [];
  if (!closed && t.status !== 'IN_PROGRESS') menu.push({ label: 'Marcar en curso', onSelect: () => onStatus(t.id, 'IN_PROGRESS') });
  if (!closed) {
    menu.push(
      t.status === 'BLOCKED'
        ? { label: 'Desbloquear', onSelect: () => onStatus(t.id, 'OPEN') }
        : { label: 'Marcar bloqueada', onSelect: () => onStatus(t.id, 'BLOCKED') },
    );
  }
  menu.push({ label: 'Abrir detalle', onSelect: () => onOpen(t) });
  if (canDelete) menu.push({ label: 'Eliminar tarea', onSelect: () => onDelete(t), danger: true });

  const checkLabel = closed ? `Reabrir ${t.title}` : needsDelivery ? `Entregar ${t.title}` : `Marcar ${t.title} como hecha`;

  return (
    <li
      className={`tk-row ${done ? 'is-done' : ''} ${pending ? 'is-pending' : ''} ${due?.late ? 'is-late' : ''} ${
        selected ? 'is-selected' : ''
      } ${selecting ? 'is-selecting' : ''}`}
    >
      {selecting ? (
        <span className="tk-row__select">
          <SelectCheck checked={selected} onChange={() => onToggleSelect(t.id)} label={`Seleccionar ${t.title}`} />
        </span>
      ) : null}
      <button
        type="button"
        className={`tk-check ${closed ? 'is-on' : ''} ${needsDelivery && !closed ? 'is-deliver' : ''}`}
        aria-label={checkLabel}
        title={closed ? 'Reabrir' : needsDelivery ? 'Entregar con evidencia' : 'Marcar hecha'}
        onClick={() => onComplete(t)}
      >
        <span className="tk-check__dot" aria-hidden>
          {closed ? <CheckIcon /> : needsDelivery ? <UpIcon /> : null}
        </span>
      </button>
      {/* Sin aria-label: el nombre es lo que se ve (título, vencimiento, evento y estado), como pide WCAG 2.5.3. */}
      <button type="button" className="tk-row__main" onClick={() => onOpen(t)}>
        <span className="tk-row__title">{t.title}</span>
        <span className="tk-row__meta">
          {due ? <span className={`tk-row__due-inline ${due.late ? 'is-late' : ''}`}>{due.text}</span> : null}
          {/* El texto va en un span interno: el recorte con «…» lo hace el de afuera. */}
          <span className="tk-row__event" title={t.event ? t.event.name : t.module || undefined}>
            <span>{t.event ? t.event.name : t.module || 'Sin evento'}</span>
          </span>
          {showRequester && t.createdBy ? <span className="tk-row__from" title={`pidió ${t.createdBy.fullName}`}><span>pidió {t.createdBy.fullName}</span></span> : null}
          {state ? (
            state.tone === 'plain' ? (
              <span className="tk-row__state">{state.label}</span>
            ) : (
              <Pill tone={state.tone}>{state.label}</Pill>
            )
          ) : null}
        </span>
      </button>
      <span className="tk-row__people" title={names.join(', ') || 'Sin responsable'}>
        {names.length ? <AvatarStack names={names} max={3} /> : <span className="tk-row__nobody" aria-hidden>—</span>}
        <span className="sr-only">{names.length ? `Responsables: ${names.join(', ')}` : 'Sin responsable'}</span>
      </span>
      <span className={`tk-row__due ${due?.late ? 'is-late' : ''}`}>{due ? due.text : 'Sin fecha'}</span>
      <span className="tk-row__act">
        {canReview ? (
          <button type="button" className="btn ghost btn-sm" onClick={() => onOpen(t)}>
            Revisar entrega
          </button>
        ) : needsDelivery && !closed ? (
          <button type="button" className="btn ghost btn-sm" onClick={() => onDeliver(t)}>
            Entregar
          </button>
        ) : null}
      </span>
      <span className="tk-row__more">
        <TaskMenu items={menu} label={`Más acciones de ${t.title}`} />
      </span>
    </li>
  );
});
