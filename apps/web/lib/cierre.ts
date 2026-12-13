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

export type Localidad = { name: string; capacity: number; sold: number; courtesies: number; price: number };
export type Socio = { name: string; pct: number };
export type CierreDetail = {
  localidades?: Localidad[];
  scanned?: number | null;
  vatIncluded?: boolean;
  boleteraPct?: number | null;
  bankPct?: number | null;
  showTaxPct?: number | null;
  authorsPct?: number | null;
  sponsorship?: number | null;
  otherIncome?: number | null;
  advances?: number | null;
  socios?: Socio[];
};

/** Igual que `apps/api/src/cierre/liquidacion.ts`. */
export type Liquidacion = {
  taquilla: {
    localidades: (Localidad & { gross: number; issued: number; occupancy: number | null })[];
    capacity: number;
    sold: number;
    courtesies: number;
    issued: number;
    scanned: number | null;
    occupancy: number | null;
    gross: number;
    averagePrice: number | null;
  };
  deducciones: { iva: number; showTax: number; boletera: number; bank: number; authors: number; total: number };
  netTicketing: number;
  ingresos: { taquilla: number; sponsorship: number; other: number; total: number };
  gastos: { rubros: { rubro: string; amount: number }[]; adendums: number; total: number };
  resultado: number;
  margen: number | null;
  socios: (Socio & { amount: number })[];
  sociosPct: number;
  boletera: { gross: number; retained: number; adendums: number; advances: number; deposit: number };
  indicadores?: { netPerTicket: number | null; costPerAttendee: number | null; breakEvenTickets: number | null; breakEvenOccupancy: number | null };
};

export type EventCierre = {
  row: CierreRow;
  liquidacion?: Liquidacion;
  /** Lo pedido a la boletera por adendum, por persona. */
  adendums?: AdendumLine[];
  closing: {
    ticketSales: number | null;
    attendance: number | null;
    capacity?: number | null;
    partners?: string | null;
    postponed: boolean;
    notes: string | null;
    detail?: CierreDetail | null;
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
