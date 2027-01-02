/** Respuestas de `/administracion` (API `finanzas/administracion.controller.ts`). */
export type PaymentRow = {
  id: string;
  /** De un evento (orden o addendum: concepto y monto vienen de ahí) o capturado aquí. */
  source: 'ORDEN' | 'ADDENDUM' | 'MANUAL';
  purchaseOrderId?: string | null;
  entity: string;
  event?: { id: string; name: string } | null;
  concept: string;
  amount: number;
  paymentMethod?: string | null;
  paid: boolean;
  cashBox?: string | null;
  owedTo?: string | null;
  deliveredBy?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
};

/** Con su arte: Administración abre con la cartelera de todos los eventos (Adam, 01-01-2027). */
export type AdminEvent = { id: string; name: string; startsAt?: string | null; endsAt?: string | null; status: string; posterUrl?: string | null };

export type CashBox = { key: string; label: string };

export type PaymentsData = {
  cashBoxes: CashBox[];
  events: AdminEvent[];
  totals: {
    pending: { amount: number; count: number };
    delivered: { amount: number; count: number };
    byBox: Array<CashBox & { amount: number; count: number }>;
  };
  rows: PaymentRow[];
};

export type AdminFile = {
  id: string;
  name: string;
  sizeBytes: number;
  createdAt: string;
  updatedAt: string;
  updatedBy?: { fullName: string } | null;
};

export type Notify = (tone: 'success' | 'error', text: string) => void;

/** Una orden ya pagada no se debe, aunque falte anotar de qué caja salió. */
export const isSettled = (r: PaymentRow) => !!r.deliveredAt || r.paid;

export const sumOf = (rows: PaymentRow[]) => rows.reduce((s, r) => s + r.amount, 0);
