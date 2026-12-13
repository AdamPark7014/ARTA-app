import { COUNTED_PO, money, type CierrePo } from './cierre-math';

/**
 * Liquidación del evento, como la hace una boletera o una productora profesional (Adam, 12-12-2026):
 * con los parámetros de la minuta del 09-12 (aforo, taquilla, gastos, socios y porcentajes, adendums)
 * y el orden de una hoja de cierre de taquilla. Es la propuesta base; se ajusta a lo que pida Arturo.
 *
 * 1. Taquilla: por localidad, aforo, vendidos, cortesías y precio → venta bruta.
 * 2. Deducciones: IVA (si el precio lo incluye), impuesto sobre espectáculos, comisión de la boletera,
 *    comisión bancaria y derechos de autor → ingreso neto de taquilla.
 * 3. Otros ingresos: patrocinios y otros (alimentos, mercancía).
 * 4. Gastos: órdenes de compra autorizadas o pagadas, por rubro; los adendums incluidos.
 * 5. Resultado = ingresos − gastos, y reparto entre socios por porcentaje.
 * 6. Liquidación de la boletera: venta bruta − sus comisiones − impuesto retenido − adendums − anticipos
 *    = lo que debe depositar a ARTA. El IVA queda aparte: lo entera ARTA al SAT.
 */

export type Localidad = { name: string; capacity: number; sold: number; courtesies: number; price: number };
export type Socio = { name: string; pct: number };

export type CierreDetail = {
  localidades?: Localidad[];
  /** Personas que entraron (boletos escaneados). */
  scanned?: number | null;
  /** El precio del boleto ya trae IVA (lo normal en México). */
  vatIncluded?: boolean;
  /** Porcentajes de 0 a 100. */
  boleteraPct?: number | null;
  bankPct?: number | null;
  showTaxPct?: number | null;
  authorsPct?: number | null;
  sponsorship?: number | null;
  otherIncome?: number | null;
  /** Anticipos que la boletera ya entregó a ARTA. */
  advances?: number | null;
  socios?: Socio[];
};

export const IVA = 0.16;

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
  /** Indicadores de una hoja de cierre profesional. */
  indicadores: {
    netPerTicket: number | null;
    costPerAttendee: number | null;
    breakEvenTickets: number | null;
    breakEvenOccupancy: number | null;
  };
};

const n = (v: unknown) => {
  const x = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(x) && x > 0 ? x : 0;
};
const pct = (v: unknown) => Math.min(n(v), 100) / 100;

export function liquidacion(detail: CierreDetail | null | undefined, pos: (CierrePo & { rubro?: string | null })[] = [], fallbackGross?: number | null): Liquidacion {
  const d = detail ?? {};
  const locs = (d.localidades ?? [])
    .filter((l) => l && (l.name?.trim() || n(l.sold) || n(l.capacity)))
    .map((l) => {
      const capacity = Math.round(n(l.capacity));
      const sold = Math.round(n(l.sold));
      const courtesies = Math.round(n(l.courtesies));
      const price = money(n(l.price));
      const issued = sold + courtesies;
      return {
        name: l.name?.trim() || 'Localidad',
        capacity,
        sold,
        courtesies,
        price,
        gross: money(sold * price),
        issued,
        occupancy: capacity ? issued / capacity : null,
      };
    });
  const capacity = locs.reduce((s, l) => s + l.capacity, 0);
  const sold = locs.reduce((s, l) => s + l.sold, 0);
  const courtesies = locs.reduce((s, l) => s + l.courtesies, 0);
  const issued = sold + courtesies;
  const gross = locs.length ? money(locs.reduce((s, l) => s + l.gross, 0)) : money(fallbackGross ?? 0);
  const scanned = d.scanned == null ? null : Math.round(n(d.scanned));

  const vatIncluded = d.vatIncluded !== false;
  const iva = vatIncluded ? money(gross - gross / (1 + IVA)) : 0;
  const base = gross - iva;
  const showTax = money(base * pct(d.showTaxPct));
  const boletera = money(gross * pct(d.boleteraPct));
  const bank = money(gross * pct(d.bankPct));
  const authors = money(base * pct(d.authorsPct));
  const totalDed = money(iva + showTax + boletera + bank + authors);
  const netTicketing = money(gross - totalDed);

  const sponsorship = money(n(d.sponsorship));
  const other = money(n(d.otherIncome));
  const ingresos = money(netTicketing + sponsorship + other);

  const counted = pos.filter((p) => (COUNTED_PO as readonly string[]).includes(p.status));
  const byRubro = new Map<string, number>();
  let adendums = 0;
  for (const p of counted) {
    const amt = money(p.amount);
    if (p.paymentMethod === 'ADENDUM') adendums += amt;
    const key = p.paymentMethod === 'ADENDUM' ? 'adendums' : (p.rubro?.trim() || 'otro');
    byRubro.set(key, money((byRubro.get(key) ?? 0) + amt));
  }
  const rubros = [...byRubro.entries()].map(([rubro, amount]) => ({ rubro, amount })).sort((a, b) => b.amount - a.amount);
  const gastos = money(rubros.reduce((s, r) => s + r.amount, 0));

  const resultado = money(ingresos - gastos);
  const socios = (d.socios ?? [])
    .filter((s) => s && s.name?.trim())
    .map((s) => ({ name: s.name.trim(), pct: Math.min(n(s.pct), 100), amount: money(resultado * pct(s.pct)) }));

  const advances = money(n(d.advances));
  const retained = money(boletera + bank + showTax);
  return {
    taquilla: {
      localidades: locs,
      capacity,
      sold,
      courtesies,
      issued,
      scanned,
      occupancy: capacity ? issued / capacity : null,
      gross,
      averagePrice: sold ? money(gross / sold) : null,
    },
    deducciones: { iva, showTax, boletera, bank, authors, total: totalDed },
    netTicketing,
    ingresos: { taquilla: netTicketing, sponsorship, other, total: ingresos },
    gastos: { rubros, adendums: money(adendums), total: gastos },
    resultado,
    margen: gastos > 0 ? resultado / gastos : null,
    socios,
    sociosPct: socios.reduce((s, x) => s + x.pct, 0),
    boletera: { gross, retained, adendums: money(adendums), advances, deposit: money(gross - retained - adendums - advances) },
    indicadores: (() => {
      const netPerTicket = sold ? money(netTicketing / sold) : null;
      const attendees = scanned ?? issued;
      const toCover = gastos - sponsorship - other;
      const breakEvenTickets = netPerTicket ? Math.max(0, Math.ceil(toCover / netPerTicket)) : null;
      return {
        netPerTicket,
        costPerAttendee: attendees ? money(gastos / attendees) : null,
        breakEvenTickets,
        breakEvenOccupancy: breakEvenTickets != null && capacity ? breakEvenTickets / capacity : null,
      };
    })(),
  };
}

/** Limpia lo que llega del formulario antes de guardarlo. */
export function cleanDetail(raw: unknown): CierreDetail | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown) => (v == null || v === '' ? null : n(v));
  const localidades = Array.isArray(r.localidades)
    ? (r.localidades as Record<string, unknown>[]).slice(0, 30).map((l) => ({
        name: String(l?.name ?? '').slice(0, 80),
        capacity: n(l?.capacity),
        sold: n(l?.sold),
        courtesies: n(l?.courtesies),
        price: n(l?.price),
      }))
    : [];
  const socios = Array.isArray(r.socios)
    ? (r.socios as Record<string, unknown>[]).slice(0, 12).map((s) => ({ name: String(s?.name ?? '').slice(0, 80), pct: Math.min(n(s?.pct), 100) }))
    : [];
  return {
    localidades,
    scanned: num(r.scanned),
    vatIncluded: r.vatIncluded !== false,
    boleteraPct: num(r.boleteraPct),
    bankPct: num(r.bankPct),
    showTaxPct: num(r.showTaxPct),
    authorsPct: num(r.authorsPct),
    sponsorship: num(r.sponsorship),
    otherIncome: num(r.otherIncome),
    advances: num(r.advances),
    socios,
  };
}
