import { adendumLines, cierreRow, concentrado, estatusOf, nivelOf, yearRange } from './cierre-math';

const now = new Date('2026-12-11T12:00:00Z');
const base = { id: 'e1', name: 'Show', status: 'ACTIVE' };

describe('cierre del evento (borrador minuta 09-12)', () => {
  it('cuenta solo OC autorizadas o pagadas como inversión, y separa los adendums', () => {
    const r = cierreRow(
      {
        ...base,
        startsAt: new Date('2026-11-01T02:00:00Z'),
        purchaseOrders: [
          { amount: '1000', status: 'AUTHORIZED' },
          { amount: 500, status: 'PAID', paymentMethod: 'ADENDUM' },
          { amount: 9999, status: 'REJECTED' },
          { amount: 9999, status: 'PENDING_AUTH' },
        ],
        closing: { ticketSales: '2000', attendance: 800 },
      },
      now,
    );
    expect(r.inversion).toBe(1500);
    expect(r.adendums).toBe(500);
    expect(r.venta).toBe(2000);
    expect(r.resultado).toBe(500);
    expect(r.nivel).toBe('Alta');
    expect(r.estatus).toBe('Realizado');
    expect(r.asistentes).toBe(800);
  });

  it('sin venta capturada no inventa resultado ni nivel', () => {
    const r = cierreRow({ ...base, startsAt: new Date('2026-01-01T02:00:00Z'), purchaseOrders: [{ amount: 10, status: 'PAID' }] }, now);
    expect(r.venta).toBeNull();
    expect(r.resultado).toBeNull();
    expect(r.nivel).toBeNull();
  });

  it('estatus: cancelado, pospuesto, realizado y por realizar', () => {
    expect(estatusOf({ ...base, status: 'CANCELLED' }, now)).toBe('Cancelado');
    expect(estatusOf({ ...base, closing: { postponed: true } }, now)).toBe('Pospuesto');
    expect(estatusOf({ ...base, startsAt: new Date('2026-12-01T00:00:00Z') }, now)).toBe('Realizado');
    expect(estatusOf({ ...base, startsAt: new Date('2027-01-01T00:00:00Z') }, now)).toBe('Por realizar');
  });

  it('nivel por resultado: ±10 % de la inversión', () => {
    expect(nivelOf(100, 1000)).toBe('Alta');
    expect(nivelOf(99, 1000)).toBe('Media');
    expect(nivelOf(-99, 1000)).toBe('Media');
    expect(nivelOf(-100, 1000)).toBe('Baja');
  });

  it('concentrado: cuenta por estatus y suma solo lo realizado con venta', () => {
    const c = concentrado(
      2026,
      [
        { ...base, id: 'a', startsAt: new Date('2026-03-01T02:00:00Z'), purchaseOrders: [{ amount: 100, status: 'PAID' }], closing: { ticketSales: 300 } },
        { ...base, id: 'b', startsAt: new Date('2026-04-01T02:00:00Z'), purchaseOrders: [{ amount: 50, status: 'PAID' }] },
        { ...base, id: 'c', status: 'CANCELLED', startsAt: new Date('2026-05-01T02:00:00Z') },
        { ...base, id: 'd', startsAt: new Date('2027-01-01T02:00:00Z') },
      ],
      now,
    );
    expect(c.counts).toEqual({ Realizado: 2, Cancelado: 1, Pospuesto: 0, 'Por realizar': 1, total: 4 });
    expect(c.totals.venta).toBe(300);
    expect(c.totals.resultado).toBe(200);
    expect(c.totals.inversion).toBe(150);
    expect(c.totals.sinVenta).toBe(1);
    expect(c.rows.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('el año va en hora de México', () => {
    expect(yearRange(2026).gte.toISOString()).toBe('2026-01-01T06:00:00.000Z');
  });
});

describe('adendumLines (minuta: cuánto se pidió pagar a la boletera y a quién)', () => {
  it('suma por persona, solo autorizadas o pagadas, de mayor a menor', () => {
    const lines = adendumLines([
      { amount: '1000000', status: 'AUTHORIZED', paymentMethod: 'ADENDUM', adendumPerson: 'Artista' },
      { amount: 250000, status: 'PAID', paymentMethod: 'ADENDUM', adendumPerson: 'Sonido MX' },
      { amount: 250000, status: 'PAID', paymentMethod: 'ADENDUM', adendumPerson: 'sonido mx ' },
      { amount: 900, status: 'PENDING_AUTH', paymentMethod: 'ADENDUM', adendumPerson: 'Artista' },
      { amount: 500, status: 'PAID', paymentMethod: 'TRANSFERENCIA', vendorName: 'Otro' },
      { amount: 100, status: 'PAID', paymentMethod: 'ADENDUM', vendorName: 'Hotel' },
    ]);
    expect(lines).toEqual([
      { to: 'Artista', amount: 1000000, orders: 1 },
      { to: 'Sonido MX', amount: 500000, orders: 2 },
      { to: 'Hotel', amount: 100, orders: 1 },
    ]);
  });
});
