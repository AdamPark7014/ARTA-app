/**
 * Cierre del evento y concentrado anual (minuta del 09-12-2026). BORRADOR para revisión de Adam y Arturo:
 * el formato de cierre oficial de Arturo todavía no llega, así que las reglas de abajo son una propuesta.
 *
 * - Inversión: lo que se autorizó o ya se pagó en órdenes de compra (las «No autorizadas» y canceladas no cuentan).
 * - Adendums: la parte de la inversión que paga la boletera (forma de pago ADENDUM).
 * - Venta: la captura a mano quien cierra (venta total de boletos).
 * - Resultado: venta − inversión.
 * - Nivel (alta / media / baja), por resultado económico: alta si gana 10 % o más sobre la inversión,
 *   baja si pierde 10 % o más, media en medio.
 */

import { liquidacion, type CierreDetail } from './liquidacion';

export const COUNTED_PO = ['AUTHORIZED', 'PAID'] as const;

export type CierrePo = {
  amount: unknown;
  status: string;
  paymentMethod?: string | null;
  adendumPerson?: string | null;
  vendorName?: string | null;
  rubro?: string | null;
};

/** Una línea de «a quién se le pidió pagar a la boletera»: suma por persona (minuta: «un millón a uno y quinientos mil a otros»). */
export type AdendumLine = { to: string; amount: number; orders: number };
export type CierreEvent = {
  id: string;
  name: string;
  city?: string | null;
  venue?: string | null;
  startsAt?: Date | null;
  endsAt?: Date | null;
  status: string;
  purchaseOrders?: CierrePo[];
  closing?: { ticketSales?: unknown; attendance?: number | null; postponed?: boolean | null; detail?: unknown } | null;
};

export type Estatus = 'Realizado' | 'Cancelado' | 'Pospuesto' | 'Por realizar';
export type Nivel = 'Alta' | 'Media' | 'Baja';

export type CierreRow = {
  id: string;
  name: string;
  city: string | null;
  venue: string | null;
  startsAt: string | null;
  estatus: Estatus;
  venta: number | null;
  inversion: number;
  adendums: number;
  resultado: number | null;
  nivel: Nivel | null;
  asistentes: number | null;
};

export function money(v: unknown): number {
  if (v == null) return 0;
  const n = typeof v === 'number' ? v : Number(String(v));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

export function estatusOf(e: CierreEvent, now = new Date()): Estatus {
  if (e.status === 'CANCELLED') return 'Cancelado';
  if (e.closing?.postponed) return 'Pospuesto';
  const end = e.endsAt ?? e.startsAt;
  if (e.status === 'CLOSED' || (end && end.getTime() < now.getTime())) return 'Realizado';
  return 'Por realizar';
}

export function nivelOf(resultado: number | null, inversion: number): Nivel | null {
  if (resultado == null) return null;
  const base = Math.max(inversion, 1);
  const pct = resultado / base;
  if (pct >= 0.1) return 'Alta';
  if (pct <= -0.1) return 'Baja';
  return 'Media';
}

export function cierreRow(e: CierreEvent, now = new Date()): CierreRow {
  const pos = (e.purchaseOrders ?? []).filter((p) => (COUNTED_PO as readonly string[]).includes(p.status));
  const inversion = money(pos.reduce((s, p) => s + money(p.amount), 0));
  const adendums = money(pos.filter((p) => p.paymentMethod === 'ADENDUM').reduce((s, p) => s + money(p.amount), 0));
  const rawSales = e.closing?.ticketSales;
  const detail = e.closing?.detail as CierreDetail | null | undefined;
  const hasLiq = !!detail?.localidades?.some((l) => Number(l?.sold) > 0);
  let venta = rawSales == null ? null : money(rawSales);
  let resultado = venta == null ? null : money(venta - inversion);
  let asistentes = e.closing?.attendance ?? null;
  if (hasLiq || (detail && venta != null)) {
    // Con liquidación: venta = taquilla bruta; resultado = ingresos netos (taquilla neta + patrocinios + otros) − gastos.
    const liq = liquidacion(detail, e.purchaseOrders ?? [], venta);
    venta = liq.taquilla.gross;
    resultado = liq.resultado;
    asistentes ??= liq.taquilla.scanned ?? (liq.taquilla.issued || null);
  }
  const estatus = estatusOf(e, now);
  return {
    id: e.id,
    name: e.name,
    city: e.city ?? null,
    venue: e.venue ?? null,
    startsAt: e.startsAt ? e.startsAt.toISOString() : null,
    estatus,
    venta,
    inversion,
    adendums,
    resultado,
    nivel: estatus === 'Realizado' ? nivelOf(resultado, inversion) : null,
    asistentes,
  };
}

export type Concentrado = {
  year: number;
  rows: CierreRow[];
  counts: Record<Estatus, number> & { total: number };
  totals: { venta: number; inversion: number; adendums: number; resultado: number; sinVenta: number };
};

export function concentrado(year: number, events: CierreEvent[], now = new Date()): Concentrado {
  const rows = events
    .map((e) => cierreRow(e, now))
    .sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''));
  const counts = { Realizado: 0, Cancelado: 0, Pospuesto: 0, 'Por realizar': 0, total: rows.length };
  for (const r of rows) counts[r.estatus] += 1;
  const done = rows.filter((r) => r.estatus === 'Realizado');
  const withSales = done.filter((r) => r.venta != null);
  return {
    year,
    rows,
    counts,
    totals: {
      venta: money(withSales.reduce((s, r) => s + (r.venta ?? 0), 0)),
      inversion: money(rows.reduce((s, r) => s + r.inversion, 0)),
      adendums: money(rows.reduce((s, r) => s + r.adendums, 0)),
      resultado: money(withSales.reduce((s, r) => s + (r.resultado ?? 0), 0)),
      sinVenta: done.length - withSales.length,
    },
  };
}

/** Rango de un año en hora de México (UTC−6, sin horario de verano desde 2022). */
export function yearRange(year: number): { gte: Date; lt: Date } {
  return { gte: new Date(Date.UTC(year, 0, 1, 6)), lt: new Date(Date.UTC(year + 1, 0, 1, 6)) };
}

/** Lo pedido a la boletera por adendum, sumado por a quién se paga, de mayor a menor. Solo OC autorizadas o pagadas. */
export function adendumLines(pos: CierrePo[] = []): AdendumLine[] {
  const by = new Map<string, AdendumLine>();
  for (const p of pos) {
    if (p.paymentMethod !== 'ADENDUM' || !(COUNTED_PO as readonly string[]).includes(p.status)) continue;
    const to = p.adendumPerson?.trim() || p.vendorName?.trim() || 'Sin nombre';
    const key = to.toLocaleLowerCase('es-MX');
    const line = by.get(key) ?? { to, amount: 0, orders: 0 };
    line.amount = money(line.amount + money(p.amount));
    line.orders += 1;
    by.set(key, line);
  }
  return [...by.values()].sort((a, b) => b.amount - a.amount);
}
