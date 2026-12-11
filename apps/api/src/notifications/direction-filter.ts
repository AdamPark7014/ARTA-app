/**
 * Minuta del 09-12-2026 (Christian): «a la dirección solo le deben llegar las órdenes de compra por
 * autorizar y los mensajes directos», sin recordatorios de checklists incompletos ni avisos de rutina.
 *
 * Aplica a dirección general (`dir_general`), quien autoriza las OC. Dirección adjunta (Leida y Sol)
 * sigue recibiendo lo de formatos porque son quienes los aprueban.
 *
 * Lo que pasa:
 * - OC por autorizar (nueva, editada o regresada a autorización) y anticipos por autorizar.
 * - Lo que viene de una persona directo a él: menciones y referencias en el chat, que lo agreguen a un
 *   grupo, una tarea que le asignen o en la que lo mencionen, y el «visto» de lo que él mandó.
 * Los mensajes del chat no pasan por aquí (van como push directo), así que siempre le llegan.
 */
const DIRECTION_ALLOWED_EXACT = new Set([
  'po.requested',
  'po.updated',
  'po.reverted',
  'advance.requested',
  'task.assigned',
  'task.mention',
  'notice.seen',
]);

export function directionReceives(type: string): boolean {
  if (DIRECTION_ALLOWED_EXACT.has(type)) return true;
  return type.startsWith('chat.');
}

export function isQuietDirectionRole(roleKey: string | null | undefined): boolean {
  return roleKey === 'dir_general';
}
