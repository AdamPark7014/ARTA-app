import { cierreRow } from './cierre-math';
import { cleanDetail, liquidacion } from './liquidacion';

describe('liquidación del evento', () => {
  const pos = [
    { amount: 100000, status: 'AUTHORIZED', rubro: 'audio' },
    { amount: 50000, status: 'PAID', rubro: 'hospedaje' },
    { amount: 200000, status: 'AUTHORIZED', paymentMethod: 'ADENDUM', rubro: 'artes', adendumPerson: 'Artista' },
    { amount: 999999, status: 'PENDING_AUTH', rubro: 'audio' },
  ];
  const detail = {
    localidades: [
      { name: 'VIP', capacity: 200, sold: 180, courtesies: 10, price: 1160 },
      { name: 'General', capacity: 800, sold: 600, courtesies: 40, price: 580 },
    ],
    vatIncluded: true,
    showTaxPct: 8,
    boleteraPct: 10,
    bankPct: 3,
    sponsorship: 50000,
    advances: 100000,
    socios: [
      { name: 'ARTA', pct: 60 },
      { name: 'Socio local', pct: 40 },
    ],
  };

  it('calcula taquilla, deducciones, resultado, socios y depósito de la boletera', () => {
    const l = liquidacion(detail, pos);
    expect(l.taquilla.gross).toBe(556800); // 180×1160 + 600×580
    expect(l.taquilla.issued).toBe(830);
    expect(l.taquilla.occupancy).toBeCloseTo(0.83);
    expect(l.deducciones.iva).toBe(76800);
    expect(l.deducciones.showTax).toBe(38400); // 8 % de 480,000
    expect(l.deducciones.boletera).toBe(55680);
    expect(l.deducciones.bank).toBe(16704);
    expect(l.netTicketing).toBe(556800 - 76800 - 38400 - 55680 - 16704);
    expect(l.gastos.total).toBe(350000);
    expect(l.gastos.adendums).toBe(200000);
    expect(l.resultado).toBe(l.netTicketing + 50000 - 350000);
    expect(l.socios[0].amount).toBeCloseTo(l.resultado * 0.6, 1);
    expect(l.indicadores.netPerTicket).toBeCloseTo(l.netTicketing / 780, 1);
    expect(l.indicadores.costPerAttendee).toBeCloseTo(350000 / 830, 1);
    expect(l.indicadores.breakEvenTickets).toBe(Math.ceil((350000 - 50000) / l.indicadores.netPerTicket!));
    expect(l.boletera.deposit).toBe(556800 - (55680 + 16704 + 38400) - 200000 - 100000);
  });

  it('el renglón del concentrado usa la liquidación cuando hay localidades', () => {
    const r = cierreRow({ id: 'e', name: 'X', status: 'CLOSED', purchaseOrders: pos, closing: { detail } });
    expect(r.venta).toBe(556800);
    expect(r.asistentes).toBe(830);
    expect(r.resultado).toBe(liquidacion(detail, pos).resultado);
  });

  it('limpia lo que llega del formulario', () => {
    const c = cleanDetail({ localidades: [{ name: 'A', sold: '-5', price: 'x' }], boleteraPct: 250, socios: [{ name: 'B', pct: 300 }] });
    expect(c?.localidades?.[0]).toEqual({ name: 'A', capacity: 0, sold: 0, courtesies: 0, price: 0 });
    expect(c?.socios?.[0].pct).toBe(100);
    expect(cleanDetail('nada')).toBeNull();
  });
});
