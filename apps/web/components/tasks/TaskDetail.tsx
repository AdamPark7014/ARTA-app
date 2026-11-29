'use client';

import Link from 'next/link';
import { Modal } from '@/components/ui/Modal';
import { Pill } from '@/components/ui/Lite';
import { AssigneesPicker, type DirectoryUser } from '@/components/ui/AssigneesPicker';
import { DueChip } from './DueChip';
import { TaskActivityTimeline } from './TaskActivityTimeline';
import { TaskApprovalActions } from './TaskApprovalActions';
import { Menu as TaskMenu, type MenuItem as TaskMenuItem } from '@/components/ui/Menu';
import { taskStateLabel } from './TaskRow';
import { TASK_STATUS_LABEL, taskAssigneeIds, taskDueInfo, type TaskRecord } from './task-types';

type Props = {
  task: TaskRecord;
  today: string;
  directory: DirectoryUser[];
  /** Le toca terminarla (es una de las personas responsables). */
  isMine: boolean;
  needsDelivery: boolean;
  canReview: boolean;
  canDelete: boolean;
  onClose: () => void;
  onUpdated: (t: TaskRecord) => void;
  onComplete: (t: TaskRecord) => void;
  onStatus: (id: string, status: string) => void;
  onReassign: (id: string, ids: string[]) => void;
  onDue: (id: string, dueAt: string) => void;
  onDelete: (t: TaskRecord) => void;
  onReviewed?: (kind: 'approved' | 'rejected', t: TaskRecord) => void;
};

/**
 * Detalle de una tarea: panel lateral en escritorio y hoja desde abajo en el teléfono (la
 * ventana del sistema). Aquí viven persona, fecha, bloquear, eliminar, la entrega por aprobar y
 * la conversación; la lista queda quieta detrás.
 */
export function TaskDetail({
  task: t,
  today,
  directory,
  isMine,
  needsDelivery,
  canReview,
  canDelete,
  onClose,
  onUpdated,
  onComplete,
  onStatus,
  onReassign,
  onDue,
  onDelete,
  onReviewed,
}: Props) {
  const done = t.status === 'DONE';
  const pending = t.status === 'PENDING_APPROVAL';
  const closed = done || pending;
  const due = taskDueInfo(t, today);
  const state = taskStateLabel(t);

  const menu: TaskMenuItem[] = [];
  if (!closed && t.status !== 'IN_PROGRESS') menu.push({ label: 'Marcar en curso', onSelect: () => onStatus(t.id, 'IN_PROGRESS') });
  if (!closed) {
    menu.push(
      t.status === 'BLOCKED'
        ? { label: 'Desbloquear', onSelect: () => onStatus(t.id, 'OPEN') }
        : { label: 'Marcar bloqueada', onSelect: () => onStatus(t.id, 'BLOCKED') },
    );
  }
  if (closed && (isMine || canDelete)) menu.push({ label: 'Reabrir tarea', onSelect: () => onComplete(t) });
  if (canDelete) menu.push({ label: 'Eliminar tarea', onSelect: () => onDelete(t), danger: true });

  const primary =
    isMine && !closed ? (
      <button type="button" className="btn" onClick={() => onComplete(t)}>
        {needsDelivery ? 'Entregar' : 'Marcar hecha'}
      </button>
    ) : null;

  return (
    <Modal
      open
      size="md"
      className="tk-drawer"
      title={t.title}
      onClose={onClose}
      description={
        t.createdBy ? `Lo pidió ${t.createdBy.fullName}` : 'Tarea del equipo'
      }
      footer={
        menu.length || primary ? (
          <>
            {menu.length ? <TaskMenu items={menu} label="Más acciones" up /> : null}
            {primary}
          </>
        ) : undefined
      }
    >
      <div className="tk-detail">
        <p className="tk-detail__state" tabIndex={-1} data-autofocus>
          {state && state.tone !== 'plain' ? (
            <Pill tone={state.tone}>{state.label}</Pill>
          ) : (
            <span>{state ? state.label : TASK_STATUS_LABEL[t.status] || 'Pendiente'}</span>
          )}
          {due ? <span className={due.late ? 'is-late' : ''}>{due.text}</span> : null}
        </p>

        <dl className="tk-detail__facts">
          <div>
            <dt>Responsables</dt>
            <dd>
              <AssigneesPicker
                value={taskAssigneeIds(t)}
                directory={directory}
                onChange={(ids) => onReassign(t.id, ids)}
                label="Responsables"
                commitOnClose
              />
            </dd>
          </div>
          <div>
            <dt>Fecha límite</dt>
            <dd className="tk-detail__due">
              <DueChip value={t.dueAt ? t.dueAt.slice(0, 10) : ''} onChange={(v) => onDue(t.id, v)} empty="Sin fecha" />
              {t.dueAt ? (
                <button type="button" className="btn-quiet" aria-label="Quitar fecha límite" onClick={() => onDue(t.id, '')}>
                  Quitar
                </button>
              ) : null}
            </dd>
          </div>
          <div>
            <dt>Evento</dt>
            <dd>
              {t.event ? (
                <Link className="tk-detail__link" href={`/events/${t.event.id}?tab=tasks&task=${t.id}`}>
                  {t.event.name}
                </Link>
              ) : (
                <span className="muted">Sin evento</span>
              )}
            </dd>
          </div>
          {t.module ? (
            <div>
              <dt>Área</dt>
              <dd>{t.module}</dd>
            </div>
          ) : null}
        </dl>

        {t.detail ? <p className="tk-detail__text">{t.detail}</p> : null}

        {t.rejectionNote && !done ? (
          <div className="tk-detail__note" role="note">
            <strong>Cambios pedidos</strong>
            <span>{t.rejectionNote}</span>
          </div>
        ) : null}

        {canReview ? (
          <section className="tk-detail__review" aria-label="Entrega por aprobar">
            <h3 className="tk-detail__h">Entrega por aprobar</h3>
            <TaskApprovalActions task={t} onDone={onUpdated} onResult={onReviewed} primary />
          </section>
        ) : pending && t.completionNote ? (
          <section className="tk-detail__review" aria-label="Entrega">
            <h3 className="tk-detail__h">Entrega</h3>
            <p className="tk-detail__text">{t.completionNote}</p>
          </section>
        ) : null}

        <section className="tk-detail__talk" aria-label="Comentarios e historial">
          <h3 className="tk-detail__h">Comentarios e historial</h3>
          <TaskActivityTimeline task={t} expanded onUpdated={onUpdated} />
        </section>
      </div>
    </Modal>
  );
}
