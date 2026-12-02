'use client';

import { askConfirm } from '@/components/ui/AskDialog';
import { AvatarStack } from '@/components/ui/AvatarStack';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EmptyLite, Pill, SectionHead } from '@/components/ui/Lite';
import { FigureStrip } from '@/components/ui/FigureStrip';
import { AssigneesPicker } from '@/components/ui/AssigneesPicker';
import { DueChip } from '@/components/tasks/DueChip';
import { TaskMenu, type TaskMenuItem } from '@/components/tasks/TaskMenu';
import { taskStateLabel } from '@/components/tasks/TaskRow';
import { TaskApprovalActions } from '@/components/tasks/TaskApprovalActions';
import { TaskActivityTimeline } from '@/components/tasks/TaskActivityTimeline';
import { TaskDeliveryModal } from '@/components/tasks/TaskDeliveryModal';
import {
  isTaskAssignee,
  taskAssigneeIds,
  taskAssigneeNames,
  taskDueInfo,
  taskNeedsApproval,
  todayKey,
} from '@/components/tasks/task-types';
import type { DirUser, Task } from '@/components/events/event-detail.types';

type TaskForm = { title: string; module: string; assigneeIds: string[]; dueAt: string; detail: string };

type EventTasksPanelProps = {
  /** `?task=<id>`, la liga de los avisos y del chat: abre esa tarea. `?do=deliver`: su entrega. */
  focusTaskId?: string | null;
  focusDo?: string | null;
  closed: boolean;
  tasks: Task[];
  directory: DirUser[];
  currentUserId?: string;
  taskForm: TaskForm;
  setTaskForm: (form: TaskForm) => void;
  onCreateTask: () => Promise<void>;
  onSetTaskStatus: (taskId: string, status: string) => Promise<void>;
  /** Responsables de la tarea: 1 o más personas, la primera es la principal. */
  onReassignTask?: (taskId: string, assigneeIds: string[]) => Promise<void>;
  onSetTaskDue?: (taskId: string, dueAt: string) => Promise<void>;
  onEditTask?: (taskId: string, patch: { title: string; detail: string }) => Promise<void>;
  /** Eliminar la tarea (DELETE /tasks/:id). La ve quien la pidió o dirección. */
  onDeleteTask?: (taskId: string) => Promise<void>;
  /** Dirección: puede borrar tareas que no pidió. */
  canDeleteAnyTask?: boolean;
  onTaskUpdated?: (task: Task) => void;
};

type Section = 'open' | 'approval' | 'done';

function dueKey(iso?: string | null) {
  return iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : '';
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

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
 * Tareas del evento (megapasada 16), con las mismas piezas que /tasks: el alta en una línea
 * que se abre al escribir, la franja de cifras como filtro (la tinta para lo abierto, con lo
 * vencido en rojo) y la lista en UN mosaico con renglones de 64 px y el círculo de 44 px.
 * El detalle se abre debajo del renglón, sin salir del evento.
 */
export function EventTasksPanel({
  closed,
  tasks,
  directory,
  currentUserId,
  taskForm,
  setTaskForm,
  onCreateTask,
  onSetTaskStatus,
  onReassignTask,
  onSetTaskDue,
  onEditTask,
  onDeleteTask,
  canDeleteAnyTask = false,
  onTaskUpdated,
  focusTaskId,
  focusDo,
}: EventTasksPanelProps) {
  const [section, setSection] = useState<Section>('open');
  const [composing, setComposing] = useState(false);
  const [more, setMore] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [deliveryTask, setDeliveryTask] = useState<Task | null>(null);
  const [editing, setEditing] = useState<{ id: string; title: string; detail: string } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const today = todayKey();

  const groups = useMemo(() => {
    const sorted = [...(tasks || [])].sort((a, b) => {
      const ad = dueKey(a.dueAt) || '9999-12-31';
      const bd = dueKey(b.dueAt) || '9999-12-31';
      return ad.localeCompare(bd);
    });
    return {
      open: sorted.filter((t) => t.status !== 'DONE' && t.status !== 'PENDING_APPROVAL'),
      approval: sorted.filter((t) => t.status === 'PENDING_APPROVAL'),
      done: sorted.filter((t) => t.status === 'DONE'),
    };
  }, [tasks]);

  const focusedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!focusTaskId || focusedRef.current === focusTaskId) return;
    const found = (tasks || []).find((t) => t.id === focusTaskId);
    if (!found) return;
    focusedRef.current = focusTaskId;
    setSection(found.status === 'DONE' ? 'done' : found.status === 'PENDING_APPROVAL' ? 'approval' : 'open');
    setOpenId(found.id);
    if (focusDo === 'deliver' && isTaskAssignee(found, currentUserId) && found.status !== 'DONE') setDeliveryTask(found);
    window.requestAnimationFrame(() => document.getElementById(`task-${found.id}`)?.scrollIntoView({ block: 'center' }));
  }, [focusTaskId, focusDo, tasks, currentUserId]);

  const overdue = groups.open.filter((t) => dueKey(t.dueAt) && dueKey(t.dueAt) < today).length;
  const list = groups[section];
  const composerOpen = composing || !!taskForm.title;

  async function submit() {
    if (!taskForm.title.trim() || creating) {
      titleRef.current?.focus();
      return;
    }
    setCreating(true);
    try {
      await onCreateTask();
      setSection('open');
      titleRef.current?.focus();
    } finally {
      setCreating(false);
    }
  }

  function complete(t: Task) {
    if (t.status === 'DONE' || t.status === 'PENDING_APPROVAL') {
      void onSetTaskStatus(t.id, 'OPEN');
      return;
    }
    if (taskNeedsApproval(t) && isTaskAssignee(t, currentUserId)) {
      setDeliveryTask(t);
      return;
    }
    void onSetTaskStatus(t.id, 'DONE');
  }

  async function saveEdit() {
    if (!editing || !onEditTask) return;
    const title = editing.title.trim();
    if (!title) return;
    setSavingEdit(true);
    try {
      await onEditTask(editing.id, { title, detail: editing.detail.trim() });
      setEditing(null);
    } finally {
      setSavingEdit(false);
    }
  }

  async function remove(t: Task) {
    if (!onDeleteTask || deletingId) return;
    const ok = await askConfirm({
      title: `¿Eliminar la tarea «${t.title}»?`,
      body: 'Desaparece para todos; a los responsables les llega el aviso.',
      confirmLabel: 'Eliminar tarea',
      danger: true,
    });
    if (!ok) return;
    setDeletingId(t.id);
    try {
      await onDeleteTask(t.id);
      if (openId === t.id) setOpenId(null);
    } finally {
      setDeletingId(null);
    }
  }

  const emptyTitle =
    section === 'open'
      ? tasks?.length
        ? 'Nada abierto en este evento'
        : 'Aún no hay tareas en este evento'
      : section === 'approval'
        ? 'Nada espera tu visto bueno'
        : 'Nada terminado aún';
  const emptyText =
    section === 'open'
      ? tasks?.length
        ? 'Todo lo pedido está hecho o esperando aprobación.'
        : closed
          ? 'El evento está cerrado; ya no se piden tareas.'
          : 'Escribe arriba qué hay que hacer y elige a quién se lo pides.'
      : section === 'approval'
        ? 'Cuando alguien entregue una tarea que pediste, aparece aquí para revisarla.'
        : 'Las tareas que se marquen como hechas quedan aquí.';

  return (
    <div className="sx-stack tasks et-panel">
      <SectionHead title="Tareas" />

      {tasks?.length ? (
        <div className="et-figs">
          <FigureStrip
            label="Tareas del evento"
            items={[
              {
                label: 'Abiertas',
                value: groups.open.length,
                sub: overdue ? <span className="et-late">{plural(overdue, 'vencida', 'vencidas')}</span> : 'Ninguna vencida',
                onClick: () => setSection('open'),
                pressed: section === 'open',
              },
              {
                label: 'Por aprobar',
                value: groups.approval.length,
                onClick: () => setSection('approval'),
                pressed: section === 'approval',
              },
              {
                label: 'Hechas',
                value: groups.done.length,
                onClick: () => setSection('done'),
                pressed: section === 'done',
              },
            ]}
          />
        </div>
      ) : null}

      {!closed ? (
        <section className={`tk-compose ${composerOpen ? 'is-open' : ''}`} aria-label="Nueva tarea">
          <div className="tk-compose__line">
            <svg className="tk-compose__plus" viewBox="0 0 24 24" width="20" height="20" aria-hidden focusable="false">
              <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            <input
              ref={titleRef}
              className="tk-compose__title"
              value={taskForm.title}
              placeholder="Nueva tarea: escribe qué hay que hacer"
              aria-label="Nueva tarea"
              enterKeyHint="send"
              onFocus={() => setComposing(true)}
              onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void submit();
                }
                if (e.key === 'Escape' && !taskForm.title) {
                  setComposing(false);
                  setMore(false);
                  e.currentTarget.blur();
                }
              }}
            />
          </div>
          {composerOpen && more ? (
            <div className="tk-compose__more">
              <label className="tk-field">
                <span>Detalle · opcional</span>
                <textarea
                  className="field"
                  rows={2}
                  value={taskForm.detail}
                  onChange={(e) => setTaskForm({ ...taskForm, detail: e.target.value })}
                  placeholder="Contexto, contacto o referencia."
                />
              </label>
              <label className="tk-field">
                <span>Área · opcional</span>
                <input
                  className="field"
                  value={taskForm.module}
                  onChange={(e) => setTaskForm({ ...taskForm, module: e.target.value })}
                  placeholder="Ej.: producción, hospitality"
                />
              </label>
            </div>
          ) : null}
          {composerOpen ? (
            <div className="tk-compose__bar">
              <AssigneesPicker
                value={taskForm.assigneeIds}
                directory={directory}
                onChange={(ids) => setTaskForm({ ...taskForm, assigneeIds: ids })}
                label="Asignar a"
                className="tk-compose__who"
              />
              <DueChip value={taskForm.dueAt} onChange={(v) => setTaskForm({ ...taskForm, dueAt: v })} />
              <button className="btn-quiet tk-compose__toggle" type="button" aria-expanded={more} onClick={() => setMore((v) => !v)}>
                {more ? 'Menos campos' : 'Más campos'}
              </button>
              <span className="tk-compose__hint" aria-hidden>
                <kbd>Enter</kbd> para asignar
              </span>
              <button
                className="btn tk-compose__send"
                type="button"
                disabled={creating}
                aria-busy={creating || undefined}
                onClick={() => void submit()}
              >
                {creating ? 'Asignando…' : 'Asignar tarea'}
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {!list.length ? (
        <div className="surface">
          <EmptyLite icon="✓" title={emptyTitle} text={emptyText}>
            {section === 'open' && !tasks?.length && !closed ? (
              <button className="btn ghost" type="button" onClick={() => titleRef.current?.focus()}>
                Escribir la primera tarea
              </button>
            ) : null}
          </EmptyLite>
        </div>
      ) : (
        <section className="et-list" aria-label={section === 'open' ? 'Tareas abiertas' : section === 'approval' ? 'Tareas por aprobar' : 'Tareas hechas'}>
          <ul className="tk-list">
            {list.map((t) => {
              const done = t.status === 'DONE';
              const pending = t.status === 'PENDING_APPROVAL';
              const isClosed = done || pending;
              const due = taskDueInfo(t, today);
              const late = section === 'open' && !!due?.late;
              const state = taskStateLabel(t);
              const names = taskAssigneeNames(t);
              const open = openId === t.id;
              const needsDelivery = taskNeedsApproval(t) && isTaskAssignee(t, currentUserId);
              const canReview = pending && t.createdById === currentUserId && !isTaskAssignee(t, t.createdById);
              const isEditing = editing?.id === t.id;
              const canDelete =
                !!onDeleteTask && !closed && (canDeleteAnyTask || (!!currentUserId && t.createdById === currentUserId));
              const menu: TaskMenuItem[] = [];
              if (!isClosed && !closed) {
                menu.push(
                  t.status === 'BLOCKED'
                    ? { label: 'Desbloquear', onSelect: () => void onSetTaskStatus(t.id, 'OPEN') }
                    : { label: 'Marcar bloqueada', onSelect: () => void onSetTaskStatus(t.id, 'BLOCKED') },
                );
              }
              menu.push({ label: open ? 'Cerrar detalle' : 'Abrir detalle', onSelect: () => setOpenId(open ? null : t.id) });
              if (canDelete) menu.push({ label: 'Eliminar tarea', danger: true, onSelect: () => void remove(t) });

              return [
                <li
                  key={t.id}
                  id={`task-${t.id}`}
                  className={`tk-row et-row ${done ? 'is-done' : ''} ${pending ? 'is-pending' : ''} ${late ? 'is-late' : ''} ${
                    open ? 'is-open' : ''
                  }`}
                >
                  <button
                    type="button"
                    className={`tk-check ${isClosed ? 'is-on' : ''} ${needsDelivery && !isClosed ? 'is-deliver' : ''}`}
                    disabled={closed}
                    aria-label={isClosed ? `Reabrir ${t.title}` : needsDelivery ? `Entregar ${t.title}` : `Marcar ${t.title} como hecha`}
                    title={isClosed ? 'Reabrir' : needsDelivery ? 'Entregar con evidencia' : 'Marcar hecha'}
                    onClick={() => complete(t)}
                  >
                    <span className="tk-check__dot" aria-hidden>
                      {isClosed ? <CheckIcon /> : needsDelivery ? <UpIcon /> : null}
                    </span>
                  </button>
                  <button type="button" className="tk-row__main" aria-expanded={open} onClick={() => setOpenId(open ? null : t.id)}>
                    <span className="tk-row__title">{t.title}</span>
                    <span className="tk-row__meta">
                      {due ? <span className={`tk-row__due-inline ${late ? 'is-late' : ''}`}>{due.text}</span> : null}
                      <span className="tk-row__event" title={t.module || names.join(', ') || undefined}>
                        <span>{t.module || (names.length ? (names.length === 1 ? names[0] : plural(names.length, 'persona', 'personas')) : 'Sin responsable')}</span>
                      </span>
                      {state && state.label !== 'Sin responsable' ? (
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
                  <span className={`tk-row__due ${late ? 'is-late' : ''}`}>{due ? due.text : 'Sin fecha'}</span>
                  <span className="tk-row__act">
                    {canReview && onTaskUpdated ? (
                      <button type="button" className="btn ghost btn-sm" onClick={() => setOpenId(t.id)}>
                        Revisar entrega
                      </button>
                    ) : needsDelivery && !isClosed && !closed ? (
                      <button type="button" className="btn ghost btn-sm" onClick={() => setDeliveryTask(t)}>
                        Entregar
                      </button>
                    ) : null}
                  </span>
                  <span className="tk-row__more">
                    <TaskMenu items={menu} label={`Más acciones de ${t.title}`} />
                  </span>
                </li>,
                open ? (
                  <li key={`${t.id}-detail`} className="et-detail">
                    {isEditing ? (
                      <div className="fx">
                        <label>
                          Qué hay que hacer
                          <input
                            autoFocus
                            value={editing.title}
                            onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setEditing(null);
                              if (e.key === 'Enter') void saveEdit();
                            }}
                          />
                        </label>
                        <label>
                          Detalle
                          <textarea
                            rows={2}
                            value={editing.detail}
                            onChange={(e) => setEditing({ ...editing, detail: e.target.value })}
                            placeholder="Contexto, medidas, a quién buscar…"
                          />
                        </label>
                        <div className="fx-actions">
                          <button className="btn ghost btn-sm" type="button" onClick={() => setEditing(null)}>
                            Cancelar
                          </button>
                          <button
                            className="btn btn-sm"
                            type="button"
                            disabled={savingEdit || !editing.title.trim()}
                            onClick={() => void saveEdit()}
                          >
                            {savingEdit ? 'Guardando…' : 'Guardar'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {t.detail ? <p className="et-detail__text">{t.detail}</p> : null}
                        {t.rejectionNote ? <p className="et-detail__text et-detail__text--warn">Corrección: {t.rejectionNote}</p> : null}
                        <div className="et-detail__controls">
                          {onReassignTask && !closed ? (
                            <div className="et-detail__control">
                              <span>Responsables</span>
                              <AssigneesPicker
                                value={taskAssigneeIds(t)}
                                directory={directory}
                                onChange={(ids) => void onReassignTask(t.id, ids)}
                                label={`Responsables de ${t.title}`}
                                commitOnClose
                              />
                            </div>
                          ) : null}
                          {onSetTaskDue && !closed ? (
                            <div className="et-detail__control">
                              <span>Para cuándo</span>
                              <DueChip
                                value={dueKey(t.dueAt)}
                                label={`Fecha límite de ${t.title}`}
                                onChange={(v) => void onSetTaskDue(t.id, v)}
                              />
                            </div>
                          ) : null}
                        </div>
                        <div className="et-detail__actions">
                          {needsDelivery && !isClosed && !closed ? (
                            <button className="btn btn-sm" type="button" onClick={() => setDeliveryTask(t)}>
                              Entregar
                            </button>
                          ) : null}
                          {onEditTask && !closed ? (
                            <button
                              className="btn-quiet"
                              type="button"
                              onClick={() => setEditing({ id: t.id, title: t.title, detail: t.detail || '' })}
                            >
                              Editar
                            </button>
                          ) : null}
                          {!isClosed && !closed ? (
                            <button
                              className="btn-quiet"
                              type="button"
                              onClick={() => onSetTaskStatus(t.id, t.status === 'BLOCKED' ? 'OPEN' : 'BLOCKED')}
                            >
                              {t.status === 'BLOCKED' ? 'Desbloquear' : 'Bloquear'}
                            </button>
                          ) : null}
                          {canDelete ? (
                            <button className="btn-quiet btn-danger" type="button" disabled={deletingId === t.id} onClick={() => void remove(t)}>
                              {deletingId === t.id ? 'Eliminando…' : 'Eliminar tarea'}
                            </button>
                          ) : null}
                          {t.createdBy ? <span className="et-detail__from">Lo pidió {t.createdBy.fullName}</span> : null}
                        </div>
                        {canReview && onTaskUpdated ? <TaskApprovalActions task={t} onDone={onTaskUpdated} /> : null}
                        {(t.activities?.length ?? 0) > 0 ? (
                          <TaskActivityTimeline task={t} expanded onToggle={() => setOpenId(null)} onUpdated={onTaskUpdated} />
                        ) : null}
                      </>
                    )}
                  </li>
                ) : null,
              ];
            })}
          </ul>
        </section>
      )}

      {deliveryTask && onTaskUpdated ? (
        <TaskDeliveryModal
          task={deliveryTask}
          onClose={() => setDeliveryTask(null)}
          onDone={(task) => {
            onTaskUpdated(task);
            setDeliveryTask(null);
          }}
        />
      ) : null}
    </div>
  );
}
