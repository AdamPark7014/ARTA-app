import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PrismaService } from '../common/prisma/prisma.service';
import { entityForNew, entityScope } from '../common/entity-scope';
import { canSeeAdministracion, type EntityKey } from '../common/rbac/roles';
import { tenantIdOf } from '../common/tenant';
import { posterUrls } from '../events/event-poster';
import { effectiveMethod } from '../purchase-orders/pay-data';
import { assertExcel, blankWorkbook, excelName, MAX_ADMIN_FILE, uploadedName, XLSX_MIME } from './admin-files';
import { CASH_BOXES, deliveryData, manualData, type PaymentInput } from './admin-payments';

type AuthUser = {
  id: string;
  roleKey: string;
  entities?: string[] | null;
  permissions?: string[] | null;
  organizationId?: string | null;
};
type Reqs = { user: AuthUser };

const EXCEL_UPLOAD = FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_ADMIN_FILE, files: 1 } });
const FILE_FIELDS = { id: true, name: true, sizeBytes: true, createdAt: true, updatedAt: true, updatedBy: { select: { fullName: true } } } as const;

const ORDER_SELECT = {
  id: true,
  vendorName: true,
  description: true,
  rubro: true,
  amount: true,
  status: true,
  paymentMethod: true,
  adendumMethod: true,
  adendumPerson: true,
  paidAt: true,
  createdAt: true,
  event: { select: { id: true, name: true, entity: true } },
  lines: { select: { concept: true } },
  control: true,
} as const;

/**
 * Administración (minuta del 14-12-2026): control de pagos y los Excel de contabilidad. Solo contabilidad
 * y dirección general (Adam, 30-12-2026); la compuerta es `canSeeAdministracion`.
 */
@Controller('administracion')
@UseGuards(JwtAuthGuard)
export class AdministracionController {
  constructor(private readonly prisma: PrismaService) {}

  private org(user: AuthUser): string | null {
    if (!canSeeAdministracion(user.roleKey)) throw new ForbiddenException('Administración no está a tu alcance');
    return tenantIdOf(user as never);
  }

  private async audit(user: AuthUser, action: string, resource: string, resourceId: string, meta: object = {}) {
    await this.prisma.auditLog
      .create({ data: { organizationId: user.organizationId ?? null, userId: user.id, action, resource, resourceId, metaJson: meta as never } })
      .catch(() => null);
  }

  // ---- Control de pagos -------------------------------------------------

  /** Todo lo que se debe o se pagó: las órdenes y addendums de los eventos más lo capturado aquí. */
  @Get('pagos')
  async payments(@Req() req: Reqs, @Query('entity') entity?: string, @Query('eventId') eventId?: string) {
    const organizationId = this.org(req.user);
    const scope = entityScope(req.user as never, entity) as EntityKey[];
    const [orders, manual, events] = await Promise.all([
      this.prisma.purchaseOrder.findMany({
        where: {
          status: { in: ['AUTHORIZED', 'PAID'] },
          event: { organizationId, entity: { in: scope } },
          ...(eventId ? { eventId } : {}),
        },
        select: ORDER_SELECT,
        orderBy: { updatedAt: 'desc' },
        take: 1000,
      }),
      this.prisma.adminPayment.findMany({
        where: { organizationId, entity: { in: scope }, purchaseOrderId: null, concept: { not: null }, deletedAt: null, ...(eventId ? { eventId } : {}) },
        include: { event: { select: { id: true, name: true, entity: true } } },
        orderBy: { createdAt: 'desc' },
        take: 1000,
      }),
      this.prisma.event.findMany({
        where: { organizationId, entity: { in: scope } },
        select: { id: true, name: true, entity: true, startsAt: true, endsAt: true, status: true },
        orderBy: { startsAt: 'desc' },
        take: 500,
      }),
    ]);
    // Administración abre con el arte de cada evento (Adam, 01-01-2027); sin arte se sigue viendo el dinero.
    const posters = await posterUrls(this.prisma, events.map((e) => e.id)).catch(() => new Map<string, string>());
    const rows = [
      ...orders.map((o) => this.orderRow(o)),
      ...manual.map((p) => ({
        id: p.id,
        source: 'MANUAL' as const,
        purchaseOrderId: null,
        entity: p.entity,
        event: p.event,
        concept: p.concept ?? '',
        amount: Number(p.amount ?? 0),
        paymentMethod: null,
        paid: !!p.deliveredAt,
        cashBox: p.cashBox,
        owedTo: p.owedTo,
        deliveredBy: p.deliveredBy,
        deliveredAt: p.deliveredAt,
        createdAt: p.createdAt,
      })),
    ].sort((a, b) => Number(!!a.deliveredAt) - Number(!!b.deliveredAt) || b.createdAt.getTime() - a.createdAt.getTime());

    const byBox = Object.entries(CASH_BOXES).map(([key, label]) => {
      const mine = rows.filter((r) => r.deliveredAt && r.cashBox === key);
      return { key, label, amount: sum(mine), count: mine.length };
    });
    // Una orden ya pagada no se debe, aunque falte anotar de qué caja salió.
    const pending = rows.filter((r) => !r.deliveredAt && !r.paid);
    const delivered = rows.filter((r) => r.deliveredAt || r.paid);
    return {
      cashBoxes: Object.entries(CASH_BOXES).map(([key, label]) => ({ key, label })),
      events: events.map((e) => ({ ...e, posterUrl: posters.get(e.id) ?? null })),
      totals: {
        pending: { amount: sum(pending), count: pending.length },
        delivered: { amount: sum(delivered), count: delivered.length },
        byBox,
      },
      rows,
    };
  }

  private orderRow(o: {
    id: string;
    vendorName: string | null;
    description: string | null;
    rubro: string;
    amount: unknown;
    status: string;
    paymentMethod: string;
    adendumMethod: string | null;
    adendumPerson: string | null;
    createdAt: Date;
    event: { id: string; name: string; entity: string };
    lines: { concept: string }[];
    control: { cashBox: string | null; owedTo: string | null; deliveredBy: string | null; deliveredAt: Date | null } | null;
  }) {
    const isAdendum = o.paymentMethod === 'ADENDUM';
    return {
      id: o.id,
      source: isAdendum ? ('ADDENDUM' as const) : ('ORDEN' as const),
      purchaseOrderId: o.id,
      entity: o.event.entity,
      event: o.event,
      concept: o.lines.map((l) => l.concept.trim()).filter(Boolean).join(' · ') || o.description || o.rubro,
      amount: Number(o.amount ?? 0),
      paymentMethod: effectiveMethod(o),
      paid: o.status === 'PAID',
      cashBox: o.control?.cashBox ?? null,
      owedTo: o.control?.owedTo ?? (isAdendum ? o.adendumPerson : null) ?? o.vendorName,
      deliveredBy: o.control?.deliveredBy ?? null,
      deliveredAt: o.control?.deliveredAt ?? null,
      createdAt: o.createdAt,
    };
  }

  /** Completa una orden o addendum del evento: caja, quién entregó y fecha. El monto y el concepto son los de la orden. */
  @Put('pagos/orden/:orderId')
  async completeOrder(@Req() req: Reqs, @Param('orderId') orderId: string, @Body() body: PaymentInput) {
    const organizationId = this.org(req.user);
    const order = await this.prisma.purchaseOrder.findUnique({
      where: { id: orderId },
      select: { ...ORDER_SELECT, eventId: true, event: { select: { id: true, name: true, entity: true, organizationId: true } } },
    });
    const scope = entityScope(req.user as never) as string[];
    if (!order || order.event.organizationId !== organizationId || !scope.includes(order.event.entity)) {
      throw new NotFoundException('No encontramos esa orden');
    }
    if (order.status !== 'AUTHORIZED' && order.status !== 'PAID') {
      throw new BadRequestException('Primero tiene que estar autorizada');
    }
    const delivery = deliveryData(body);
    // Lo entregado guarda su concepto y monto: si la orden se borra, el dinero sigue contado.
    const { concept, amount } = this.orderRow(order);
    const data = { ...delivery, ...(delivery.deliveredAt ? { concept, amount } : { concept: null, amount: null }) };
    await this.prisma.adminPayment.upsert({
      where: { purchaseOrderId: orderId },
      create: { ...data, organizationId, entity: order.event.entity, eventId: order.eventId, purchaseOrderId: orderId, createdById: req.user.id },
      update: data,
    });
    await this.audit(req.user, 'admin.payment.order', 'AdminPayment', orderId, { cashBox: data.cashBox, deliveredAt: data.deliveredAt });
    const saved = await this.prisma.purchaseOrder.findUniqueOrThrow({ where: { id: orderId }, select: ORDER_SELECT });
    return this.orderRow(saved);
  }

  /** El evento manda la entidad; sin evento, la del negocio elegido. */
  private async place(user: AuthUser, organizationId: string | null, body: PaymentInput & { entity?: string }) {
    if (!body.eventId) return { eventId: null, entity: entityForNew(user as never, body.entity) };
    const event = await this.prisma.event.findUnique({
      where: { id: body.eventId },
      select: { id: true, entity: true, organizationId: true },
    });
    const scope = entityScope(user as never) as string[];
    if (!event || event.organizationId !== organizationId || !scope.includes(event.entity)) {
      throw new NotFoundException('Evento no encontrado');
    }
    return { eventId: event.id, entity: event.entity };
  }

  @Post('pagos')
  async createPayment(@Req() req: Reqs, @Body() body: PaymentInput & { entity?: string }) {
    const organizationId = this.org(req.user);
    const data = manualData(body);
    const created = await this.prisma.adminPayment.create({
      data: { ...data, ...(await this.place(req.user, organizationId, body)), organizationId, createdById: req.user.id },
    });
    await this.audit(req.user, 'admin.payment.create', 'AdminPayment', created.id, { amount: data.amount, cashBox: data.cashBox });
    return { id: created.id };
  }

  private async ownPayment(user: AuthUser, id: string) {
    const organizationId = this.org(user);
    const row = await this.prisma.adminPayment.findFirst({ where: { id, organizationId, purchaseOrderId: null, deletedAt: null } });
    if (!row || !(entityScope(user as never) as string[]).includes(row.entity)) throw new NotFoundException('No encontramos ese pago');
    return { row, organizationId };
  }

  @Patch('pagos/:id')
  async updatePayment(@Req() req: Reqs, @Param('id') id: string, @Body() body: PaymentInput & { entity?: string }) {
    const { row, organizationId } = await this.ownPayment(req.user, id);
    const data = manualData(body);
    const place = await this.place(req.user, organizationId, { ...body, entity: body.entity ?? row.entity });
    await this.prisma.adminPayment.update({ where: { id }, data: { ...data, ...place } });
    await this.audit(req.user, 'admin.payment.update', 'AdminPayment', id, {
      before: { amount: Number(row.amount), cashBox: row.cashBox },
      after: { amount: data.amount, cashBox: data.cashBox },
    });
    return { id };
  }

  @Delete('pagos/:id')
  async removePayment(@Req() req: Reqs, @Param('id') id: string) {
    const { row } = await this.ownPayment(req.user, id);
    await this.prisma.adminPayment.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit(req.user, 'admin.payment.delete', 'AdminPayment', id, { amount: Number(row.amount), concept: row.concept });
    return { ok: true };
  }

  // ---- Excel --------------------------------------------------------------

  private async ownFile(user: AuthUser, id: string) {
    const organizationId = this.org(user);
    const file = await this.prisma.adminFile.findFirst({ where: { id, organizationId, deletedAt: null }, select: FILE_FIELDS });
    if (!file) throw new NotFoundException('No encontramos ese Excel');
    return file;
  }

  /** Dos archivos con el mismo nombre confunden: el nuevo se rechaza y se dice qué hacer. */
  private async assertFreeName(organizationId: string | null, name: string, exceptId?: string) {
    const taken = await this.prisma.adminFile.findFirst({
      where: { organizationId, deletedAt: null, name: { equals: name, mode: 'insensitive' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (taken) throw new BadRequestException(`Ya hay un Excel llamado «${name}»: usa otro nombre o reemplaza ese`);
  }

  private async saveNew(user: AuthUser, name: string, buffer: Buffer, action: string) {
    const organizationId = this.org(user);
    await this.assertFreeName(organizationId, name);
    const file = await this.prisma.adminFile.create({
      data: { organizationId, name, data: buffer as never, sizeBytes: buffer.length, createdById: user.id, updatedById: user.id },
      select: FILE_FIELDS,
    });
    await this.audit(user, action, 'AdminFile', file.id, { name });
    return file;
  }

  @Get('archivos')
  async files(@Req() req: Reqs) {
    const organizationId = this.org(req.user);
    return this.prisma.adminFile.findMany({ where: { organizationId, deletedAt: null }, select: FILE_FIELDS, orderBy: { updatedAt: 'desc' } });
  }

  @Post('archivos')
  async createFile(@Req() req: Reqs, @Body() body: { name?: string }) {
    this.org(req.user);
    return this.saveNew(req.user, excelName(body?.name), await blankWorkbook(), 'admin.file.create');
  }

  @Post('archivos/subir')
  @UseInterceptors(EXCEL_UPLOAD)
  async uploadFile(@Req() req: Reqs, @UploadedFile() file: Express.Multer.File, @Body() body: { name?: string }) {
    this.org(req.user);
    await assertExcel(file?.buffer);
    return this.saveNew(req.user, excelName(body?.name || uploadedName(file.originalname)), file.buffer, 'admin.file.upload');
  }

  @Get('archivos/:id/descargar')
  async download(@Req() req: Reqs, @Res() res: Response, @Param('id') id: string) {
    const file = await this.ownFile(req.user, id);
    const { data } = await this.prisma.adminFile.findUniqueOrThrow({ where: { id }, select: { data: true } });
    await this.audit(req.user, 'admin.file.download', 'AdminFile', id, { name: file.name });
    res.setHeader('Content-Type', XLSX_MIME);
    res.setHeader('Content-Disposition', `attachment; filename="administracion.xlsx"; filename*=UTF-8''${encodeURIComponent(file.name)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(Buffer.from(data));
  }

  /** Se vuelve a subir el mismo Excel ya modificado: reemplaza al anterior, sin historial (minuta del 14-12-2026). */
  @Put('archivos/:id/contenido')
  @UseInterceptors(EXCEL_UPLOAD)
  async replaceFile(@Req() req: Reqs, @Param('id') id: string, @UploadedFile() file: Express.Multer.File) {
    const before = await this.ownFile(req.user, id);
    await assertExcel(file?.buffer);
    const saved = await this.prisma.adminFile.update({
      where: { id },
      data: { data: file.buffer as never, sizeBytes: file.buffer.length, updatedById: req.user.id },
      select: FILE_FIELDS,
    });
    await this.audit(req.user, 'admin.file.replace', 'AdminFile', id, { name: before.name, sizeBytes: saved.sizeBytes });
    return saved;
  }

  @Patch('archivos/:id')
  async renameFile(@Req() req: Reqs, @Param('id') id: string, @Body() body: { name?: string }) {
    const before = await this.ownFile(req.user, id);
    const name = excelName(body?.name);
    await this.assertFreeName(this.org(req.user), name, id);
    const saved = await this.prisma.adminFile.update({ where: { id }, data: { name, updatedById: req.user.id }, select: FILE_FIELDS });
    await this.audit(req.user, 'admin.file.rename', 'AdminFile', id, { before: before.name, after: name });
    return saved;
  }

  @Delete('archivos/:id')
  async removeFile(@Req() req: Reqs, @Param('id') id: string) {
    const file = await this.ownFile(req.user, id);
    await this.prisma.adminFile.update({ where: { id }, data: { deletedAt: new Date(), updatedById: req.user.id } });
    await this.audit(req.user, 'admin.file.delete', 'AdminFile', id, { name: file.name });
    return { ok: true };
  }
}

function sum(rows: { amount: number }[]) {
  return Math.round(rows.reduce((s, r) => s + r.amount, 0) * 100) / 100;
}
