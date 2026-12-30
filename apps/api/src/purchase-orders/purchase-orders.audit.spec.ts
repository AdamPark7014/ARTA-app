import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PurchaseOrdersController } from './purchase-orders.controller';

/**
 * Órdenes de compra: la regla del comprobante, los días de cobro y su rastro.
 *
 * 1. **Efectivo no pide comprobante; lo demás sí (cheque incluido).** Es lo
 *    que pidió Arta: en efectivo no hay papel que adjuntar, así que exigirlo
 *    sólo empujaba a subir una foto cualquiera para desbloquear el botón.
 *
 * 2. **Cambiar la forma de pago a «efectivo» en la misma petición que marca
 *    pagado apaga la exigencia del comprobante.** Es legítimo —el pago acabó
 *    siendo en efectivo y hay que poder registrarlo— pero es exactamente la
 *    forma del bug que ya costó caro en la corrida financiera, donde mandar
 *    `locked: false` junto con el contenido permitía editar algo sellado. Aquí
 *    no se prohíbe: se deja su propia línea de auditoría para que se vea.
 *
 * 3. **Revisión 11-09-2026:** la OC se crea cualquier día; el pago solo se
 *    registra en días de cobro (lunes, miércoles y viernes por defecto).
 *
 * 4. **Cliente, 01-11-2026:** la hace y la edita compras, la autoriza dirección
 *    general y la paga contabilidad. El comprobante lo sube quien paga o quien
 *    la hizo.
 */
/** Lo que pide una orden nueva desde la minuta del 14-12-2026: datos de la transferencia y firma de entregado. */
const PAY = {
  paymentMethod: 'TRANSFERENCIA',
  payAccount: '032180000118359719',
  payBank: 'BBVA',
  payReference: 'Audio concierto',
  signature: { signerName: 'Juan Pablo', imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=' },
};

describe('PurchaseOrdersController · comprobante, días de cobro y auditoría', () => {
  type Audit = { action: string; resourceId?: string | null; metaJson?: Record<string, unknown> };

  /** Lunes 14-09-2026, 12:00 en CDMX — día de cobro. */
  const MONDAY = new Date('2026-09-14T18:00:00.000Z');
  /** Martes 15-09-2026, 12:00 en CDMX — no es día de cobro. */
  const TUESDAY = new Date('2026-09-15T18:00:00.000Z');

  let audits: Audit[];
  let updated: Record<string, unknown> | null;
  let created: Record<string, unknown> | null;
  let order: Record<string, unknown>;
  let settingsJson: Record<string, unknown>;
  let controller: PurchaseOrdersController;
  let prisma: Record<string, unknown>;
  const notifications = { notify: async () => null, notifyMany: async () => [], notifyUsers: async () => [] };

  const ORG = 'org-arta';

  const user = (roleKey: string, entities: string[] = ['ARTA']) => ({
    id: `u-${roleKey}`,
    roleKey,
    permissions: [] as string[],
    entities,
    organizationId: ORG,
  });

  /** OC de transferencia, autorizada y sin comprobantes, salvo que se diga otra cosa. */
  function makeOrder(over: Partial<Record<string, unknown>> = {}) {
    return {
      id: 'po-1',
      eventId: 'ev-1',
      rubro: 'audio',
      vendorName: 'Audio Puebla',
      amount: 18000,
      status: 'AUTHORIZED',
      paymentMethod: 'TRANSFERENCIA',
      payeeType: 'PROVEEDOR',
      withIva: false,
      proofs: [] as unknown[],
      event: { id: 'ev-1', entity: 'ARTA', status: 'ACTIVE', organizationId: ORG },
      ...over,
    };
  }

  beforeEach(() => {
    jest.useFakeTimers({ now: MONDAY, doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'] });
    audits = [];
    updated = null;
    created = null;
    settingsJson = {};
    order = makeOrder();
    prisma = {
      purchaseOrder: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          created = data;
          return { id: 'po-new', proofs: [], lines: [], ...data };
        },
        findUnique: async () => order,
        findMany: async () => [order],
        update: async ({ data }: { data: Record<string, unknown> }) => {
          updated = data;
          return { ...order, ...data };
        },
        delete: async () => order,
      },
      purchaseOrderLine: { deleteMany: async () => ({ count: 0 }) },
      paymentProof: {
        create: async ({ data }: { data: Record<string, unknown> }) => ({ id: 'pf-1', ...data }),
      },
      auditLog: {
        create: async ({ data }: { data: Audit }) => {
          audits.push(data);
          return data;
        },
      },
      event: { findUnique: async () => order.event },
      organization: { findUnique: async () => ({ settingsJson }) },
      user: { findMany: async () => [] },
    };
    // Los avisos no son lo que se prueba aquí: se aceptan y no hacen nada.
    controller = new PurchaseOrdersController(prisma as never, notifications as never);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const pay = (roleKey: string, paymentMethod?: string) =>
    controller.setStatus({ user: user(roleKey) } as never, 'po-1', {
      status: 'PAID' as never,
      paymentMethod: paymentMethod as never,
    });

  const actions = () => audits.map((a) => a.action);
  const find = (action: string) => audits.find((a) => a.action === action);

  describe('la regla del comprobante', () => {
    it('transferencia sin comprobante NO se puede marcar pagada', async () => {
      await expect(pay('contabilidad')).rejects.toThrow(BadRequestException);
      expect(updated).toBeNull();
    });

    it('cheque sin comprobante tampoco', async () => {
      order = makeOrder({ paymentMethod: 'CHEQUE' });
      await expect(pay('contabilidad')).rejects.toThrow(BadRequestException);
      expect(updated).toBeNull();
    });

    it('transferencia con comprobante sí se paga', async () => {
      order = makeOrder({ proofs: [{ id: 'pf-0' }] });
      await pay('contabilidad');
      expect(updated).toMatchObject({ status: 'PAID', paymentMethod: 'TRANSFERENCIA' });
    });

    it('en efectivo se paga sin comprobante — que es justo lo que se pidió', async () => {
      order = makeOrder({ paymentMethod: 'EFECTIVO' });
      await pay('contabilidad');
      expect(updated).toMatchObject({ status: 'PAID', paymentMethod: 'EFECTIVO' });
    });

    it('en efectivo tampoco se adjuntan comprobantes', async () => {
      order = makeOrder({ paymentMethod: 'EFECTIVO' });
      await expect(
        controller.addProof({ user: user('contabilidad') } as never, 'po-1', {
          fileUrl: '/uploads/x.pdf',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('días de cobro', () => {
    it('un martes no se registra el pago, y el mensaje dice qué días sí', async () => {
      jest.setSystemTime(TUESDAY);
      order = makeOrder({ paymentMethod: 'EFECTIVO' });
      await expect(pay('contabilidad')).rejects.toThrow(ForbiddenException);
      await expect(pay('contabilidad')).rejects.toThrow(
        'Los pagos se registran solo los lunes, miércoles y viernes. Hoy no es día de cobro.',
      );
      expect(updated).toBeNull();
      expect(actions()).not.toContain('po.pay');
    });

    it('fuera de día, falta de comprobante se avisa primero: es lo que sí se puede resolver hoy', async () => {
      jest.setSystemTime(TUESDAY);
      await expect(pay('contabilidad')).rejects.toThrow(BadRequestException);
    });

    it('dirección sí registra el pago fuera de día de cobro', async () => {
      jest.setSystemTime(TUESDAY);
      order = makeOrder({ paymentMethod: 'EFECTIVO' });
      await pay('dir_general');
      expect(updated).toMatchObject({ status: 'PAID' });
    });

    it('con los días de cobro apagados se paga cualquier día', async () => {
      jest.setSystemTime(TUESDAY);
      settingsJson = { poWindow: { kind: 'payDays', enabled: false } };
      order = makeOrder({ paymentMethod: 'EFECTIVO' });
      await pay('contabilidad');
      expect(updated).toMatchObject({ status: 'PAID' });
    });

    it('autorizar no depende del día', async () => {
      jest.setSystemTime(TUESDAY);
      order = makeOrder({ status: 'PENDING_AUTH' });
      await controller.setStatus({ user: user('dir_general') } as never, 'po-1', {
        status: 'AUTHORIZED' as never,
      });
      expect(updated).toMatchObject({ status: 'AUTHORIZED' });
    });

    it('crear una orden tampoco: se crea el día que sea', async () => {
      jest.setSystemTime(TUESDAY);
      await controller.create({ user: user('compras') } as never, {
        eventId: 'ev-1',
        rubro: 'audio',
        vendorName: 'Audio Puebla',
        lines: [{ concept: 'Audio', qty: 1, unitPrice: 5000 }],
        ...PAY,
      } as never);
      expect(created).toMatchObject({ amount: 5000, status: 'PENDING_AUTH' });
    });
  });

  describe('todo movimiento de dinero deja rastro', () => {
    it('autorizar queda registrado con monto y proveedor', async () => {
      order = makeOrder({ status: 'PENDING_AUTH' });
      await controller.setStatus({ user: user('dir_general') } as never, 'po-1', {
        status: 'AUTHORIZED' as never,
      });
      expect(find('po.authorize')?.metaJson).toMatchObject({
        amount: 18000,
        vendorName: 'Audio Puebla',
        paymentMethod: 'TRANSFERENCIA',
      });
    });

    it('pagar queda registrado con cuántos comprobantes había', async () => {
      order = makeOrder({ proofs: [{ id: 'pf-0' }] });
      await pay('contabilidad');
      expect(find('po.pay')?.metaJson).toMatchObject({ amount: 18000, proofCount: 1 });
    });

    it('rechazar queda registrado con el estado del que viene', async () => {
      order = makeOrder({ status: 'PENDING_AUTH' });
      await controller.setStatus({ user: user('dir_general') } as never, 'po-1', {
        status: 'REJECTED' as never,
      });
      expect(find('po.status')?.metaJson).toMatchObject({
        from: 'PENDING_AUTH',
        to: 'REJECTED',
      });
    });

    it('adjuntar un comprobante queda registrado', async () => {
      await controller.addProof({ user: user('contabilidad') } as never, 'po-1', {
        fileUrl: '/uploads/transferencia.pdf',
      });
      expect(find('po.proof.add')?.metaJson).toMatchObject({
        fileUrl: '/uploads/transferencia.pdf',
      });
    });
  });

  describe('candados del dinero (revisión 30-12-2026)', () => {
    const move = (status: string) => controller.setStatus({ user: user('dir_general') } as never, 'po-1', { status: status as never });

    it.each(['PENDING_AUTH', 'REJECTED', 'DRAFT', 'PAID'])('una orden en %s no se marca pagada', async (status) => {
      order = makeOrder({ status, paymentMethod: 'EFECTIVO' });
      await expect(pay('compras')).rejects.toThrow(/autorizada|ya está pagada/);
      expect(updated).toBeNull();
    });

    it('con el dinero ya entregado en Administración no se regresa ni se rechaza', async () => {
      order = makeOrder({ control: { deliveredAt: new Date() } });
      await expect(move('PENDING_AUTH')).rejects.toThrow(/Administración/);
      await expect(move('REJECTED')).rejects.toThrow(/Administración/);
      expect(updated).toBeNull();
    });

    it('si la orden cambió de estado mientras se guardaba, lo dice y no la pisa', async () => {
      order = makeOrder({ paymentMethod: 'EFECTIVO' });
      (prisma.purchaseOrder as { update: unknown }).update = async () => {
        throw Object.assign(new Error('not found'), { code: 'P2025' });
      };
      await expect(pay('compras')).rejects.toThrow(/acaba de cambiar/);
    });
  });

  describe('cambiar a efectivo al pagar no pasa callado', () => {
    it('deja pagar sin comprobante, porque el pago sí fue en efectivo', async () => {
      await pay('contabilidad', 'EFECTIVO');
      expect(updated).toMatchObject({ status: 'PAID', paymentMethod: 'EFECTIVO' });
    });

    it('pero deja su propia línea de auditoría, señalando que se saltó el comprobante', async () => {
      await pay('contabilidad', 'EFECTIVO');
      expect(actions()).toContain('po.payment_method.cash_at_payment');
      expect(find('po.payment_method.cash_at_payment')?.metaJson).toMatchObject({
        from: 'TRANSFERENCIA',
        to: 'EFECTIVO',
        amount: 18000,
        skippedProof: true,
      });
    });

    it('si ya había comprobante no hay nada que señalar', async () => {
      order = makeOrder({ proofs: [{ id: 'pf-0' }] });
      await pay('contabilidad', 'EFECTIVO');
      expect(actions()).not.toContain('po.payment_method.cash_at_payment');
    });

    it('una OC que ya era en efectivo tampoco levanta la bandera', async () => {
      order = makeOrder({ paymentMethod: 'EFECTIVO' });
      await pay('contabilidad', 'EFECTIVO');
      expect(actions()).not.toContain('po.payment_method.cash_at_payment');
    });
  });

  describe('una OC tiene que valer algo', () => {
    const create = (lines: Array<{ concept: string; qty: number; unitPrice: number }>) =>
      controller.create({ user: user('compras') } as never, {
        eventId: 'ev-1',
        rubro: 'audio',
        vendorName: 'Audio Puebla',
        lines,
        ...PAY,
      } as never);

    it('no deja crear una orden de cero pesos', async () => {
      await expect(create([{ concept: 'Audio', qty: 0, unitPrice: 0 }])).rejects.toThrow(
        /monto/,
      );
    });

    it('el formulario vacío tampoco cuela', async () => {
      await expect(
        controller.create({ user: user('compras') } as never, {
          eventId: 'ev-1',
          rubro: 'audio',
        } as never),
      ).rejects.toThrow(/monto/);
    });

    it('sin proveedor, o con un nombre de dos letras, no se crea', async () => {
      const body = { eventId: 'ev-1', rubro: 'audio', lines: [{ concept: 'Audio', qty: 1, unitPrice: 5000 }] };
      for (const vendorName of [undefined, '  ', 'pa']) {
        await expect(
          controller.create({ user: user('compras') } as never, { ...body, vendorName } as never),
        ).rejects.toThrow(/proveedor/);
      }
    });

    it('con partidas de verdad sí se crea, y queda registrado', async () => {
      await create([{ concept: 'Audio', qty: 2, unitPrice: 9000 }]);
      expect(find('po.create')?.metaJson).toMatchObject({ amount: 18000, rubro: 'audio' });
    });
  });

  describe('forma de pago y firma (minuta 14-12-2026)', () => {
    const create = (extra: Record<string, unknown>) =>
      controller.create({ user: user('compras') } as never, {
        eventId: 'ev-1',
        rubro: 'audio',
        vendorName: 'Audio Puebla',
        lines: [{ concept: 'Audio', qty: 1, unitPrice: 5000 }],
        ...PAY,
        ...extra,
      } as never);

    it('guarda la CLABE limpia, el banco, el concepto y la firma', async () => {
      await create({ payAccount: '0321 8000 0118 3597 19' });
      expect(created).toMatchObject({ payAccount: '032180000118359719', payBank: 'BBVA', payReference: 'Audio concierto' });
      expect((created as any).signature.create).toMatchObject({ signerName: 'Juan Pablo', signerUserId: 'u-compras' });
      expect(JSON.stringify(audits)).not.toContain('032180000118359719');
    });

    it('en efectivo no se guarda cuenta; en depósito basta la cuenta', async () => {
      await create({ paymentMethod: 'EFECTIVO' });
      expect(created).toMatchObject({ payAccount: null, payBank: null, payReference: null });
      await create({ paymentMethod: 'DEPOSITO', payAccount: '1234567890', payBank: undefined, payReference: undefined });
      expect(created).toMatchObject({ paymentMethod: 'DEPOSITO', payAccount: '1234567890' });
    });

    it.each([
      [{ paymentMethod: 'CHEQUE' }, /efectivo, transferencia o depósito/],
      [{ payAccount: '032180000118359710' }, /CLABE/],
      [{ payBank: ' ' }, /banco/],
      [{ payReference: '' }, /concepto/],
      [{ paymentMethod: 'DEPOSITO', payAccount: '' }, /número de cuenta/],
      [{ signature: undefined }, /Firma de entregado/],
    ])('rechaza %j', async (extra, message) => {
      await expect(create(extra)).rejects.toThrow(message);
      expect(created).toBeNull();
    });

    it('cambiar el monto de una orden firmada pide firmar otra vez', async () => {
      order = makeOrder({ status: 'PENDING_AUTH', lines: [], signature: { contentHash: 'la-de-antes' } });
      const lines = [{ concept: 'Audio', qty: 1, unitPrice: 9000 }];
      const actor = { user: user('compras') } as never;
      await expect(controller.update(actor, 'po-1', { lines })).rejects.toThrow(/vuelve a firmar/);
      expect(updated).toBeNull();
      await controller.update(actor, 'po-1', { lines, signature: PAY.signature });
      expect(updated).toMatchObject({ amount: 9000 });
    });

    it('una orden vieja con cheque se edita sin perder su forma de pago', async () => {
      order = makeOrder({ status: 'PENDING_AUTH', paymentMethod: 'CHEQUE' });
      await controller.update({ user: user('compras') } as never, 'po-1', { rubro: 'luces' });
      expect(updated).toMatchObject({ rubro: 'luces' });
      expect(updated).not.toHaveProperty('payAccount');
    });

    it('una orden no se vuelve addendum', async () => {
      order = makeOrder({ status: 'PENDING_AUTH' });
      await expect(
        controller.update({ user: user('compras') } as never, 'po-1', { paymentMethod: 'ADENDUM' as never }),
      ).rejects.toThrow(/distintos/);
    });

    it('addendum: sin firma; efectivo sin cuenta, transferencia con CLABE o carátula', async () => {
      const add = (extra: Record<string, unknown>) =>
        create({ paymentMethod: 'ADENDUM', signature: undefined, adendumPerson: 'María López', ...extra });
      await add({ adendumMethod: 'EFECTIVO' });
      expect(created).toMatchObject({ paymentMethod: 'ADENDUM', adendumMethod: 'EFECTIVO', adendumAccount: null, signature: undefined });
      await add({ adendumMethod: 'TRANSFERENCIA', adendumAccount: '032180000118359719' });
      expect(created).toMatchObject({ adendumMethod: 'TRANSFERENCIA', adendumAccount: '032180000118359719', payBank: 'BBVA' });
      await add({ adendumMethod: 'DEPOSITO', adendumFileUrl: '/uploads/caratula.jpg' });
      expect(created).toMatchObject({ adendumMethod: 'DEPOSITO', adendumFileUrl: '/uploads/caratula.jpg' });
      await expect(add({ adendumMethod: 'TRANSFERENCIA', adendumAccount: '123' })).rejects.toThrow(/CLABE/);
      // Las apps 1.1.0 no mandan la forma de pago: siguen entrando.
      await add({ adendumAccount: '0123 4567 89' });
      expect(created).toMatchObject({ adendumMethod: null, adendumAccount: '0123 4567 89' });
    });

    it('un addendum en efectivo se paga sin comprobante y sigue siendo addendum', async () => {
      order = makeOrder({ paymentMethod: 'ADENDUM', adendumMethod: 'EFECTIVO' });
      await pay('dir_general');
      expect(updated).toMatchObject({ status: 'PAID', paymentMethod: 'ADENDUM' });
    });
  });

  describe('machote: IVA y beneficiario', () => {
    const createWith = (extra: Record<string, unknown>) =>
      controller.create({ user: user('compras') } as never, {
        eventId: 'ev-1',
        rubro: 'audio',
        vendorName: 'Audio Puebla',
        lines: [{ concept: 'Audio', qty: 2, unitPrice: 9000 }],
        ...PAY,
        ...extra,
      } as never);

    it('sin IVA el total es el subtotal y el beneficiario es PROVEEDOR', async () => {
      await createWith({});
      expect(created).toMatchObject({ amount: 18000, withIva: false, payeeType: 'PROVEEDOR' });
    });

    it('con IVA el total lleva 16 % encima; las partidas no cambian', async () => {
      await createWith({ withIva: true, payeeType: 'OTRO' });
      expect(created).toMatchObject({ amount: 20880, withIva: true, payeeType: 'OTRO' });
      const lines = (created?.lines as { create: Array<{ total: number }> }).create;
      expect(lines[0].total).toBe(18000);
      expect(find('po.create')?.metaJson).toMatchObject({
        amount: 20880,
        subtotal: 18000,
        withIva: true,
        payeeType: 'OTRO',
      });
    });

    it('un beneficiario fuera del machote se rechaza', async () => {
      await expect(createWith({ payeeType: 'CLIENTE' })).rejects.toThrow(BadRequestException);
    });

    it('activar el IVA al editar recalcula el total con las partidas guardadas', async () => {
      order = makeOrder({
        status: 'PENDING_AUTH',
        lines: [{ id: 'l1', concept: 'Audio', qty: '2', unitPrice: '9000', total: '18000' }],
      });
      await controller.update({ user: user('compras') } as never, 'po-1', { withIva: true });
      expect(updated).toMatchObject({ amount: 20880, withIva: true });
      expect(find('po.update')?.metaJson).toMatchObject({
        withIvaFrom: false,
        withIvaTo: true,
        amountBefore: 18000,
      });
    });

    it('quitar el IVA a una orden vieja sin partidas vuelve al subtotal', async () => {
      order = makeOrder({ status: 'PENDING_AUTH', amount: 11600, withIva: true, lines: [] });
      await controller.update({ user: user('compras') } as never, 'po-1', { withIva: false });
      expect(updated).toMatchObject({ amount: 10000, withIva: false });
    });

    it('reemplazar partidas en una orden con IVA respeta el IVA', async () => {
      order = makeOrder({ status: 'PENDING_AUTH', withIva: true, lines: [] });
      await controller.update({ user: user('compras') } as never, 'po-1', {
        lines: [{ concept: 'Luces', qty: 1, unitPrice: 1000 }],
        payeeType: 'OTRO',
      });
      expect(updated).toMatchObject({ amount: 1160, payeeType: 'OTRO' });
      expect(find('po.update')?.metaJson).toMatchObject({
        payeeTypeFrom: 'PROVEEDOR',
        payeeTypeTo: 'OTRO',
        linesReplaced: true,
      });
    });
  });

  describe('quién puede qué', () => {
    it('enlace de gobierno marca pagado pero NO autoriza', async () => {
      order = makeOrder({ status: 'PENDING_AUTH' });
      await expect(
        controller.setStatus({ user: user('enlace_gobierno') } as never, 'po-1', {
          status: 'AUTHORIZED' as never,
        }),
      ).rejects.toThrow(ForbiddenException);
      expect(updated).toBeNull();

      order = makeOrder({ proofs: [{ id: 'pf-0' }] });
      await pay('enlace_gobierno');
      expect(updated).toMatchObject({ status: 'PAID' });
    });

    it('logística no cambia el estatus de una OC', async () => {
      order = makeOrder({ status: 'PENDING_AUTH' });
      await expect(
        controller.setStatus({ user: user('logistica') } as never, 'po-1', {
          status: 'REJECTED' as never,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    const auditorio = { id: 'ev-1', entity: 'EXPLANADA', status: 'ACTIVE', organizationId: ORG };
    const both = ['ARTA', 'EXPLANADA'];
    const poBody = { eventId: 'ev-1', rubro: 'audio', vendorName: 'Audio Puebla', lines: [{ concept: 'Audio', qty: 1, unitPrice: 5000 }], ...PAY };

    // 01-11-2026: la gerencia ya no autoriza; la barrera de entidad queda para quien traiga el permiso extra.
    it('la gerencia de Arta no autoriza OC, ni de Arta ni del Auditorio', async () => {
      for (const event of [makeOrder().event, auditorio]) {
        order = makeOrder({ status: 'PENDING_AUTH', event });
        await expect(
          controller.setStatus({ user: user('gerente_arta', both) } as never, 'po-1', {
            status: 'AUTHORIZED' as never,
          }),
        ).rejects.toThrow('No puedes autorizar OC');
      }
      expect(updated).toBeNull();
    });

    // Con acceso a las dos entidades la barrera de entidad no salta, y se llega
    // a la regla propia de Arta: la gerencia firma lo suyo, no lo del Auditorio.
    it('con el permiso extra, la gerencia de Arta firma lo de Arta, no lo del Auditorio', async () => {
      const gerencia = { ...user('gerente_arta', both), permissions: ['po.authorize'] };
      order = makeOrder({ status: 'PENDING_AUTH', event: auditorio });
      await expect(
        controller.setStatus({ user: gerencia } as never, 'po-1', { status: 'AUTHORIZED' as never }),
      ).rejects.toThrow(/solo autoriza OC de Arta/);
      expect(updated).toBeNull();

      order = makeOrder({ status: 'PENDING_AUTH' });
      await controller.setStatus({ user: gerencia } as never, 'po-1', { status: 'AUTHORIZED' as never });
      expect(updated).toMatchObject({ status: 'AUTHORIZED', authorizedById: 'u-gerente_arta' });
    });

    it('con el permiso extra, Rodrigo firma lo del Auditorio, no lo de Arta', async () => {
      const rodrigo = { ...user('dir_auditorio', both), permissions: ['po.authorize'] };
      order = makeOrder({ status: 'PENDING_AUTH' });
      await expect(
        controller.setStatus({ user: rodrigo } as never, 'po-1', { status: 'AUTHORIZED' as never }),
      ).rejects.toThrow(/solo autoriza OC del Auditorio/);
      expect(updated).toBeNull();

      order = makeOrder({ status: 'PENDING_AUTH', event: auditorio });
      await controller.setStatus({ user: rodrigo } as never, 'po-1', { status: 'AUTHORIZED' as never });
      expect(updated).toMatchObject({ status: 'AUTHORIZED', authorizedById: 'u-dir_auditorio' });
    });

    it.each(['dir_adjunta', 'gerente_arta', 'dir_auditorio', 'produccion', 'logistica', 'convenios', 'enlace_gobierno', 'contabilidad'])(
      'hacer, editar y borrar OC es de JP, Chacho y Arturo: %s no puede',
      async (role) => {
        order = makeOrder({ status: 'PENDING_AUTH' });
        const actor = { user: user(role, both) } as never;
        await expect(controller.create(actor, poBody as never)).rejects.toThrow(ForbiddenException);
        await expect(controller.update(actor, 'po-1', { rubro: 'otro' })).rejects.toThrow(ForbiddenException);
        await expect(controller.remove(actor, 'po-1')).rejects.toThrow(ForbiddenException);
        expect(created).toBeNull();
        expect(updated).toBeNull();
        expect(actions()).toEqual([]);
      },
    );

    it('compras hace, edita y borra', async () => {
      order = makeOrder({ status: 'PENDING_AUTH' });
      const actor = { user: user('compras') } as never;
      await controller.create(actor, poBody as never);
      await controller.update(actor, 'po-1', { rubro: 'otro' });
      await controller.remove(actor, 'po-1');
      expect(created).toMatchObject({ rubro: 'audio', status: 'PENDING_AUTH', createdById: 'u-compras' });
      expect(updated).toMatchObject({ rubro: 'otro' });
      expect(actions()).toEqual(['po.create', 'po.update', 'po.delete']);
    });

    // Adam (12-12-2026): solo JP, Chacho y Arturo hacen OC y adendums.
    it.each(['dir_general'])('%s hace OC y adendums', async (role) => {
      await controller.create({ user: user(role, both) } as never, poBody as never);
      expect(created).toMatchObject({ amount: 5000, createdById: `u-${role}` });
    });

    it.each(['dir_adjunta', 'gerente_arta', 'compras', 'contabilidad', 'produccion', 'logistica', 'convenios', 'enlace_gobierno'])(
      'autorizar y rechazar es de dirección general: %s no puede',
      async (role) => {
        order = makeOrder({ status: 'PENDING_AUTH' });
        for (const status of ['AUTHORIZED', 'REJECTED']) {
          await expect(
            controller.setStatus({ user: user(role) } as never, 'po-1', { status: status as never }),
          ).rejects.toThrow(ForbiddenException);
        }
        expect(updated).toBeNull();
      },
    );

    it.each(['logistica', 'convenios', 'enlace_gobierno'])('%s autoriza solo con el permiso extra', async (role) => {
      order = makeOrder({ status: 'PENDING_AUTH' });
      const conExtra = { ...user(role), permissions: ['po.authorize'] };
      await controller.setStatus({ user: conExtra } as never, 'po-1', { status: 'AUTHORIZED' as never });
      expect(updated).toMatchObject({ status: 'AUTHORIZED' });
    });

    // Minuta 09-12-2026: JP (compras) sí paga y marca pagada lo autorizado.
    it.each(['dir_adjunta', 'gerente_arta', 'produccion', 'logistica', 'convenios'])(
      'marcar pagada no es de %s',
      async (role) => {
        order = makeOrder({ proofs: [{ id: 'pf-0' }] });
        await expect(pay(role)).rejects.toThrow('No puedes marcar pagado');
        expect(updated).toBeNull();
      },
    );

    it.each(['contabilidad', 'compras', 'dir_general', 'enlace_gobierno'])(
      'el comprobante lo sube quien tiene po.mark_paid o po.edit: %s sí',
      async (role) => {
        await controller.addProof({ user: user(role) } as never, 'po-1', { fileUrl: '/uploads/transferencia.pdf' });
        expect(find('po.proof.add')?.metaJson).toMatchObject({ fileUrl: '/uploads/transferencia.pdf' });
      },
    );

    it.each(['dir_adjunta', 'gerente_arta', 'produccion', 'logistica', 'convenios'])(
      'el comprobante lo sube quien tiene po.mark_paid o po.edit: %s no',
      async (role) => {
        await expect(
          controller.addProof({ user: user(role) } as never, 'po-1', { fileUrl: '/uploads/transferencia.pdf' }),
        ).rejects.toThrow('El comprobante lo sube quien paga');
        expect(actions()).toEqual([]);
      },
    );

    it.each(['compras', 'contabilidad', 'dir_general', 'dir_adjunta', 'gerente_arta', 'enlace_gobierno'])(
      'las OC del evento las ve %s',
      async (role) => {
        await expect(controller.list({ user: user(role) } as never, 'ev-1')).resolves.toHaveLength(1);
      },
    );

    it.each(['produccion', 'contenido', 'catering', 'logistica', 'convenios'])('%s no ve las OC', async (role) => {
      await expect(controller.list({ user: user(role, both) } as never, 'ev-1')).rejects.toThrow(
        'Las órdenes de compra no están a tu alcance',
      );
    });

    it('Rodrigo no ve OC en ninguno de los dos negocios', async () => {
      await expect(controller.list({ user: user('dir_auditorio', both) } as never, 'ev-1')).rejects.toThrow(
        'Las órdenes de compra no están a tu alcance',
      );
      order = makeOrder({ event: auditorio });
      await expect(controller.list({ user: user('dir_auditorio', both) } as never, 'ev-1')).rejects.toThrow(
        'Las órdenes de compra no están a tu alcance',
      );
    });

    it.each(['produccion', 'contenido', 'catering', 'dir_auditorio', 'logistica'])(
      'quien no ve OC tampoco la exporta a Excel o PDF: %s',
      async (role) => {
        const buildFromTemplate = jest.fn().mockRejectedValue(new Error('generó el machote de la OC'));
        const exporting = new PurchaseOrdersController(
          prisma as never,
          notifications as never,
          { buildFromTemplate } as never,
          {} as never,
        );
        await expect(exporting.exportExcelPdf({ user: user(role, both) } as never, 'po-1')).rejects.toThrow(
          ForbiddenException,
        );
        expect(buildFromTemplate).not.toHaveBeenCalled();
      },
    );
  });
});
