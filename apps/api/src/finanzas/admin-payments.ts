import { BadRequestException } from '@nestjs/common';

/** De dónde salió el dinero (minuta del 14-12-2026). «Otra» cubre la que falte por nombrar. */
export const CASH_BOXES = { VENTA: 'Venta', CAJA_CHICA: 'Caja chica', AUDITORIO: 'Auditorio', BARRA: 'Barra', OTRA: 'Otra' } as const;
export type CashBox = keyof typeof CASH_BOXES;

export type PaymentInput = {
  eventId?: string | null;
  concept?: string | null;
  amount?: number | string | null;
  cashBox?: string | null;
  owedTo?: string | null;
  deliveredBy?: string | null;
  deliveredAt?: string | null;
};

const text = (v: string | null | undefined, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) || null : null);

function cashBoxOf(v: string | null | undefined): CashBox | null {
  if (!v) return null;
  if (!(v in CASH_BOXES)) throw new BadRequestException('Elige de qué caja salió el dinero');
  return v as CashBox;
}

/** Día de calendario a mediodía de Puebla: así no brinca de fecha al leerse en otra zona. */
export function dayOf(v: string | null | undefined): Date | null {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  const d = m ? new Date(`${m[1]}-${m[2]}-${m[3]}T18:00:00.000Z`) : null;
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v.slice(0, 10)) {
    throw new BadRequestException('La fecha de entrega no es válida');
  }
  return d;
}

/** De qué caja salió, quién entregó y cuándo. Entregado sin caja o sin nombre no se puede: es justo lo que se controla. */
export function deliveryData(b: PaymentInput) {
  const cashBox = cashBoxOf(b.cashBox);
  const deliveredBy = text(b.deliveredBy, 160);
  const deliveredAt = dayOf(b.deliveredAt);
  if (deliveredAt && !cashBox) throw new BadRequestException('Elige de qué caja salió el dinero');
  if (deliveredAt && !deliveredBy) throw new BadRequestException('Escribe quién entregó el dinero');
  return { cashBox, owedTo: text(b.owedTo, 160), deliveredBy, deliveredAt };
}

/** Pago capturado en Administración, sin orden detrás: ahí sí se escriben concepto y monto. */
export function manualData(b: PaymentInput) {
  const concept = text(b.concept, 300);
  const amount = Math.round(Number(b.amount) * 100) / 100;
  if (!concept) throw new BadRequestException('Escribe el concepto del pago');
  if (!(amount > 0) || amount > 999_999_999) throw new BadRequestException('Escribe un monto mayor a cero');
  const delivery = deliveryData(b);
  if (!delivery.owedTo) throw new BadRequestException('Escribe a quién se le debe');
  return { concept, amount, ...delivery };
}
