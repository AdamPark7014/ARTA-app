/**
 * Avisos que se quitan solos (Adam, 11-12-2026: «como Instagram: en cuanto respondes, se quita»). Cuando el
 * pendiente se resuelve, sus avisos de «te toca» se marcan leídos para todos los que los recibieron; así la
 * campana solo enseña lo que de verdad falta.
 */
export type ResolveKind = 'po' | 'task' | 'advance';

const PO_ASK = ['po.requested', 'po.updated', 'po.aging', 'po.reverted'];
const PO_PAY = ['po.to_pay', 'po.to_transfer'];
const TASK_TODO = [
  'task.assigned',
  'task.reassigned',
  'task.due_soon',
  'task.overdue',
  'task.rejected',
  'task.reopened',
  'task.due_changed',
  'task.blocked',
  'task.team_overdue',
];
const ADV_ASK = ['advance.requested'];
const ADV_PAY = ['advance.to_pay'];

/** Qué avisos deja de necesitar un pendiente al pasar a `state`. Vacío = nada que quitar. */
export function resolvedTypes(kind: ResolveKind, state: string): string[] {
  const s = state.toUpperCase();
  if (kind === 'po') {
    if (s === 'PAID' || s === 'DELETED') return [...PO_ASK, ...PO_PAY];
    if (s === 'AUTHORIZED') return PO_ASK;
    if (s === 'REJECTED' || s === 'CANCELLED' || s === 'DRAFT') return [...PO_ASK, ...PO_PAY];
    return [];
  }
  if (kind === 'task') {
    // Entregada: ya no le toca a quien la hacía. Aprobada, hecha o borrada: tampoco a quien revisa.
    if (s === 'SUBMITTED' || s === 'PENDING_APPROVAL') return TASK_TODO;
    if (s === 'APPROVED' || s === 'DONE' || s === 'DELETED' || s === 'CANCELLED') return [...TASK_TODO, 'task.submitted'];
    if (s === 'REJECTED') return ['task.submitted'];
    return [];
  }
  if (s === 'APPROVED' || s === 'AUTHORIZED') return ADV_ASK;
  if (s === 'PAID' || s === 'REJECTED' || s === 'CANCELLED' || s === 'DELETED') return [...ADV_ASK, ...ADV_PAY];
  return [];
}
