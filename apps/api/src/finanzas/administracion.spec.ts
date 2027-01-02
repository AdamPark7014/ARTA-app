import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { AdministracionController } from './administracion.controller';
import { FinanzasController } from './finanzas.controller';
import { assertExcel, blankWorkbook, excelName, uploadedName } from './admin-files';
import { dayOf, deliveryData, manualData } from './admin-payments';

const ORG = 'org_arta_internal';
const who = (roleKey: string, permissions: string[] = []) => ({ id: `u-${roleKey}`, roleKey, permissions, entities: ['ARTA', 'EXPLANADA'], organizationId: ORG });

describe('Administración: quién entra (Adam, 30-12-2026)', () => {
  const controller = new AdministracionController({} as never);
  const finanzas = new FinanzasController({} as never);

  it.each(['super_admin', 'gerente_arta', 'dir_adjunta', 'dir_auditorio', 'compras', 'produccion', 'practicante'])(
    '%s no entra, ni con finanzas.view como extra',
    async (role) => {
      const req = { user: who(role, ['finanzas.view', 'finance.view']) } as never;
      const file = { buffer: Buffer.from('x'), originalname: 'a.xlsx' } as never;
      for (const call of [
        () => controller.payments(req),
        () => controller.completeOrder(req, 'po-1', {}),
        () => controller.createPayment(req, {}),
        () => controller.updatePayment(req, 'p-1', {}),
        () => controller.removePayment(req, 'p-1'),
        () => controller.files(req),
        () => controller.createFile(req, { name: 'x' }),
        () => controller.uploadFile(req, file, {}),
        () => controller.download(req, {} as never, 'f-1'),
        () => controller.replaceFile(req, 'f-1', file),
        () => controller.renameFile(req, 'f-1', { name: 'y' }),
        () => controller.removeFile(req, 'f-1'),
        () => finanzas.resumen(req),
        () => finanzas.csv(req, {} as never),
      ]) {
        await expect(call()).rejects.toBeInstanceOf(ForbiddenException);
      }
    },
  );
});

describe('Administración: control de pagos', () => {
  const event = { id: 'ev-1', name: 'Concierto', entity: 'ARTA' };
  const order = (over: object = {}) => ({
    id: 'po-1', vendorName: 'Audio Puebla', description: null, rubro: 'audio', amount: '5000', status: 'AUTHORIZED',
    paymentMethod: 'TRANSFERENCIA', adendumMethod: null, adendumPerson: null, paidAt: null, createdAt: new Date('2026-12-01'),
    event, lines: [{ concept: 'Audio' }], control: null, ...over,
  });

  it('junta órdenes, addendums y lo capturado, y suma por caja solo lo entregado', async () => {
    const prisma = {
      purchaseOrder: {
        findMany: async () => [
          order(),
          order({ id: 'po-2', paymentMethod: 'ADENDUM', adendumMethod: 'EFECTIVO', adendumPerson: 'María', amount: '300',
            control: { cashBox: 'BARRA', owedTo: null, deliveredBy: 'Paula', deliveredAt: new Date('2026-12-20') } }),
          // Pagada antes de que existiera Administración: ya no se debe, aunque no tenga caja.
          order({ id: 'po-3', status: 'PAID', amount: '700', createdAt: new Date('2026-11-01') }),
        ],
      },
      adminPayment: {
        findMany: async () => [
          { id: 'p-1', entity: 'ARTA', event, concept: 'Rider', amount: '1200.50', cashBox: 'CAJA_CHICA', owedTo: 'Artista', deliveredBy: null, deliveredAt: null, createdAt: new Date('2026-12-05') },
        ],
      },
      event: { findMany: async () => [event] },
    };
    const res = await new AdministracionController(prisma as never).payments({ user: who('contabilidad') } as never);
    expect(res.rows.map((r) => [r.id, r.source, r.owedTo, r.paymentMethod])).toEqual([
      ['p-1', 'MANUAL', 'Artista', null],
      ['po-1', 'ORDEN', 'Audio Puebla', 'TRANSFERENCIA'],
      ['po-3', 'ORDEN', 'Audio Puebla', 'TRANSFERENCIA'],
      ['po-2', 'ADDENDUM', 'María', 'EFECTIVO'],
    ]);
    expect(res.totals.pending).toEqual({ amount: 6200.5, count: 2 });
    expect(res.totals.delivered).toEqual({ amount: 1000, count: 2 });
    expect(res.totals.byBox.find((b) => b.key === 'BARRA')?.amount).toBe(300);
    expect(res.totals.byBox.find((b) => b.key === 'CAJA_CHICA')?.amount).toBe(0);
  });

  it('trae todos los eventos con su arte, también los que no tienen movimientos; si el arte falla, el dinero sigue', async () => {
    const quiet = { id: 'ev-2', name: 'Sin movimientos', entity: 'ARTA' };
    const eventFile = {
      findMany: jest.fn().mockResolvedValue([{ eventId: 'ev-1', url: '/uploads/arte.jpg', module: 'poster', createdAt: new Date('2026-12-01') }]),
    };
    const prisma = {
      purchaseOrder: { findMany: async () => [order()] },
      adminPayment: { findMany: async () => [] },
      event: { findMany: async () => [event, quiet] },
      eventFile,
    };
    const call = () => new AdministracionController(prisma as never).payments({ user: who('contabilidad') } as never);
    expect((await call()).events.map((e) => [e.id, e.posterUrl])).toEqual([['ev-1', '/uploads/arte.jpg'], ['ev-2', null]]);
    eventFile.findMany.mockRejectedValue(new Error('sin disco'));
    const res = await call();
    expect(res.events.map((e) => e.posterUrl)).toEqual([null, null]);
    expect(res.totals.pending.amount).toBe(5000);
  });

  it('una orden de otra organización no existe; una sin autorizar no se completa', async () => {
    let row: any = { id: 'po-1', status: 'PENDING_AUTH', eventId: 'ev-1', event: { entity: 'ARTA', organizationId: 'otra' } };
    const c = new AdministracionController({ purchaseOrder: { findUnique: async () => row } } as never);
    const req = { user: who('contabilidad') } as never;
    await expect(c.completeOrder(req, 'po-1', {})).rejects.toBeInstanceOf(NotFoundException);
    row = { ...row, event: { entity: 'ARTA', organizationId: ORG } };
    await expect(c.completeOrder(req, 'po-1', {})).rejects.toBeInstanceOf(BadRequestException);
  });

  it('entregado pide caja y quién lo entregó', () => {
    expect(() => deliveryData({ deliveredAt: '2027-01-05' })).toThrow(/caja/);
    expect(() => deliveryData({ deliveredAt: '2027-01-05', cashBox: 'VENTA' })).toThrow(/quién entregó/);
    expect(() => deliveryData({ cashBox: 'BANCO' })).toThrow(/caja/);
    expect(deliveryData({ deliveredAt: '2027-01-05', cashBox: 'VENTA', deliveredBy: ' Paula ' })).toMatchObject({ cashBox: 'VENTA', deliveredBy: 'Paula' });
  });

  it('un pago capturado pide concepto, monto y a quién se le debe', () => {
    expect(() => manualData({ amount: 10, owedTo: 'x' })).toThrow(/concepto/);
    expect(() => manualData({ concept: 'Rider', amount: 0, owedTo: 'x' })).toThrow(/monto/);
    expect(() => manualData({ concept: 'Rider', amount: 'abc', owedTo: 'x' })).toThrow(/monto/);
    expect(() => manualData({ concept: 'Rider', amount: 10 })).toThrow(/a quién/i);
  });

  it('la fecha de entrega no brinca de día en Puebla', () => {
    expect(dayOf('2027-01-05')!.toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City' })).toBe('5/1/2027');
    expect(() => dayOf('2027-02-31')).toThrow(/fecha/);
  });
});

describe('Administración: Excel', () => {
  it('el nuevo abre en Excel y trae los encabezados del control', async () => {
    const buffer = await blankWorkbook();
    await expect(assertExcel(buffer)).resolves.toBeUndefined();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as never);
    expect(wb.worksheets[0].getCell('D1').value).toBe('De qué caja salió');
  });

  it('nombres limpios y con acentos', () => {
    expect(excelName(' Pagos  enero/2027.XLSX ')).toBe('Pagos enero 2027.xlsx');
    expect(() => excelName(' .xlsx')).toThrow(/nombre/);
    expect(uploadedName(Buffer.from('Póliza.xlsx', 'utf8').toString('latin1'))).toBe('Póliza.xlsx');
  });

  it('lo que no es Excel no reemplaza al bueno', async () => {
    const update = jest.fn();
    const prisma = { adminFile: { findFirst: async () => ({ id: 'f-1', name: 'Pagos.xlsx' }), update } };
    const c = new AdministracionController(prisma as never);
    const req = { user: who('dir_general') } as never;
    for (const buffer of [Buffer.from('hola, no soy un excel'), Buffer.alloc(0), Buffer.from('504b0304ffff', 'hex')]) {
      await expect(c.replaceFile(req, 'f-1', { buffer } as never)).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(update).not.toHaveBeenCalled();
  });

  it('la lista nunca trae el contenido del archivo', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    await new AdministracionController({ adminFile: { findMany } } as never).files({ user: who('contabilidad') } as never);
    expect(findMany.mock.calls[0][0].select).not.toHaveProperty('data');
    expect(findMany.mock.calls[0][0].where).toMatchObject({ organizationId: ORG, deletedAt: null });
  });
});
