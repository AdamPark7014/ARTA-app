import { hasPermission, isDirectionRole, type Permission, type RoleKey } from '@arta/rbac';

/** Igual que `apps/api/src/cierre/cierre.controller.ts`: el cierre es de dirección y de quien ve finanzas. */
export function canViewClosing(u: { roleKey?: string | null; permissions?: string[] } | null | undefined): boolean {
  if (!u?.roleKey) return false;
  const role = u.roleKey as RoleKey;
  const perms = u.permissions ?? [];
  return isDirectionRole(role) || hasPermission(role, perms, 'finance.view' as Permission) || hasPermission(role, perms, 'finanzas.view' as Permission);
}

export type CierreRow = {
  id: string;
  name: string;
  city: string | null;
  venue: string | null;
  startsAt: string | null;
  estatus: 'Realizado' | 'Cancelado' | 'Pospuesto' | 'Por realizar';
  venta: number | null;
  inversion: number;
  adendums: number;
  resultado: number | null;
  nivel: 'Alta' | 'Media' | 'Baja' | null;
  asistentes: number | null;
};

export type AdendumLine = { to: string; amount: number; orders: number };

export type EventCierre = {
  row: CierreRow;
  /** Lo pedido a la boletera por adendum, por persona. */
  adendums?: AdendumLine[];
  closing: {
    ticketSales: number | null;
    attendance: number | null;
    capacity?: number | null;
    partners?: string | null;
    postponed: boolean;
    notes: string | null;
    aiSummary: string | null;
    aiAt: string | null;
  } | null;
  canEdit: boolean;
  aiReady: boolean;
};

export type Concentrado = {
  entity: string;
  year: number;
  rows: CierreRow[];
  counts: Record<CierreRow['estatus'], number> & { total: number };
  totals: { venta: number; inversion: number; adendums: number; resultado: number; sinVenta: number };
  aiReady: boolean;
};
