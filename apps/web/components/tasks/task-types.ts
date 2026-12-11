export type TaskEvidence = {
  id: string;
  fileUrl: string;
  label?: string | null;
  note?: string | null;
  createdAt?: string;
  uploadedBy?: { id: string; fullName: string } | null;
};

export type TaskActivity = {
  id: string;
  action: string;
  detail?: string | null;
  metaJson?: Record<string, unknown> | null;
  createdAt: string;
  actor?: { id: string; fullName: string } | null;
};

export type TaskRecord = {
  id: string;
  title: string;
  module?: string | null;
  detail?: string | null;
  status: string;
  dueAt?: string | null;
  seenAt?: string | null;
  submittedAt?: string | null;
  completionNote?: string | null;
  rejectionNote?: string | null;
  approvedAt?: string | null;
  rejectedAt?: string | null;
  assigneeId?: string | null;
  assignee?: { id: string; fullName: string; email?: string } | null;
  /** Todos los responsables, el principal primero (correcciones 30-09-2026). */
  assigneeIds?: string[];
  assignees?: Array<{ id: string; fullName: string; email?: string | null }>;
  createdById?: string | null;
  createdBy?: { id: string; fullName: string } | null;
  approvedBy?: { id: string; fullName: string } | null;
  rejectedBy?: { id: string; fullName: string } | null;
  event?: { id: string; name: string; status: string; entity?: string } | null;
  evidences?: TaskEvidence[];
  activities?: TaskActivity[];
};

type AssigneeFields = Pick<TaskRecord, 'assigneeId' | 'assignee' | 'assigneeIds' | 'assignees'>;

/** Responsables de la tarea (1 o más), el principal primero. */
export function taskAssigneeIds(t: AssigneeFields): string[] {
  if (t.assigneeIds?.length) return t.assigneeIds;
  return t.assigneeId ? [t.assigneeId] : [];
}

export function taskAssigneeNames(t: AssigneeFields): string[] {
  if (t.assignees?.length) return t.assignees.map((p) => p.fullName);
  return t.assignee?.fullName ? [t.assignee.fullName] : [];
}

export function isTaskAssignee(t: AssigneeFields, userId?: string | null): boolean {
  return !!userId && taskAssigneeIds(t).includes(userId);
}

/** Hay quien pidió y no está entre los responsables → hace falta visto bueno. */
export function taskNeedsApproval(t: AssigneeFields & Pick<TaskRecord, 'createdById'>) {
  return !!t.createdById && !isTaskAssignee(t, t.createdById);
}

export const TASK_STATUS_LABEL: Record<string, string> = {
  OPEN: 'Pendiente',
  IN_PROGRESS: 'En curso',
  PENDING_APPROVAL: 'Por aprobar',
  DONE: 'Hecha',
  BLOCKED: 'Bloqueada',
};

/** Columnas del tablero y opciones de «Mover a»: el plural de las mismas palabras. */
export const TASK_STATUS_PLURAL: Record<string, string> = {
  OPEN: 'Pendientes',
  IN_PROGRESS: 'En curso',
  BLOCKED: 'Bloqueadas',
  PENDING_APPROVAL: 'Por aprobar',
  DONE: 'Hechas',
};

/** Bitácora: «Ana Robles aprobó la entrega». Verbo en minúscula, va después del nombre. */
export const TASK_ACTION_LABEL: Record<string, string> = {
  created: 'creó la tarea',
  assigned: 'la asignó a',
  self_assigned: 'se la autoasignó',
  reassigned: 'cambió a quién le toca',
  status_changed: 'cambió el estado',
  submitted: 'la entregó para revisión',
  completed: 'la marcó como hecha',
  approved: 'aprobó la entrega',
  rejected: 'pidió cambios a la entrega',
  evidence_added: 'agregó evidencia',
  comment: 'comentó',
  deleted: 'la eliminó',
};

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** `YYYY-MM-DD` de hoy en la hora local (las fechas límite se guardan como medianoche UTC). */
export function todayKey(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function daysBetween(fromKey: string, toKey: string) {
  return Math.round((Date.parse(`${toKey}T00:00:00Z`) - Date.parse(`${fromKey}T00:00:00Z`)) / 86400000);
}

/** «21 nov» (con año si no es el de hoy) a partir de la parte `YYYY-MM-DD`, sin desfase de zona. */
export function dayLabel(key: string, today: string) {
  const [y, m, d] = key.split('-').map(Number);
  if (!y || !m || !d) return '';
  const base = `${d} ${MONTHS[m - 1]}`;
  return today.slice(0, 4) === key.slice(0, 4) ? base : `${base} ${y}`;
}

/**
 * Fecha límite en palabras, igual en lista, tablero y detalle: «venció 21 nov», «vence hoy»,
 * «vence mañana», «vence 25 nov». El estado va en el texto: el rojo solo lo refuerza.
 */
export function taskDueInfo(t: Pick<TaskRecord, 'dueAt' | 'status'>, today: string): { text: string; late: boolean; key: string } | null {
  const key = t.dueAt && /^\d{4}-\d{2}-\d{2}/.test(t.dueAt) ? t.dueAt.slice(0, 10) : '';
  if (!key) return null;
  const diff = daysBetween(today, key);
  const done = t.status === 'DONE';
  if (done) return { text: dayLabel(key, today), late: false, key };
  if (diff < 0) return { text: diff === -1 ? 'venció ayer' : `venció ${dayLabel(key, today)}`, late: true, key };
  if (diff === 0) return { text: 'vence hoy', late: false, key };
  if (diff === 1) return { text: 'vence mañana', late: false, key };
  return { text: `vence ${dayLabel(key, today)}`, late: false, key };
}
