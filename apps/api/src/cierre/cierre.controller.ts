import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsBoolean, IsInt, IsNumber, IsObject, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { Prisma } from '@prisma/client';
import { EntityKey } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  canAccessEventOps,
  eventOpsEntities,
  hasPermission,
  isDirectionRole,
  PERMISSIONS,
  type EntityKey as EK,
  type RoleKey,
} from '../common/rbac/roles';
import { assertSameTenant, tenantIdOf } from '../common/tenant';
import { adendumLines, cierreRow, concentrado, money, yearRange } from './cierre-math';
import { cleanDetail, liquidacion, type CierreDetail } from './liquidacion';
import { aiConfigured, writeEventClosing, writeYearReport } from './cierre-ai';

type AuthUser = {
  id: string;
  roleKey: string;
  entities: string[];
  permissions: string[];
  fullName?: string;
  organizationId?: string | null;
};

class SaveClosingDto {
  @IsOptional() @IsNumber() @Min(0) ticketSales?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) attendance?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(1_000_000) capacity?: number | null;
  @IsOptional() @IsString() @MaxLength(1000) partners?: string | null;
  @IsOptional() @IsBoolean() postponed?: boolean;
  @IsOptional() @IsString() @MaxLength(4000) notes?: string | null;
  /** Liquidación (localidades, deducciones, socios). Se limpia con `cleanDetail`. */
  @IsOptional() @IsObject() detail?: Record<string, unknown> | null;
}

const PO_SELECT = { amount: true, status: true, paymentMethod: true, adendumPerson: true, vendorName: true, rubro: true } as const;

/** Quién ve el cierre: dirección o quien ve las finanzas. Quién lo captura: dirección o quien edita finanzas. */
export function canViewClosing(u: { roleKey: string; permissions?: string[] }): boolean {
  const role = u.roleKey as RoleKey;
  return (
    isDirectionRole(role) ||
    hasPermission(role, u.permissions, PERMISSIONS.FINANCE_VIEW) ||
    hasPermission(role, u.permissions, PERMISSIONS.FINANZAS_VIEW)
  );
}
export function canEditClosing(u: { roleKey: string; permissions?: string[] }): boolean {
  const role = u.roleKey as RoleKey;
  return isDirectionRole(role) || hasPermission(role, u.permissions, PERMISSIONS.FINANCE_EDIT);
}

/**
 * Cierre del evento y concentrado anual (minuta del 09-12-2026). BORRADOR: el formato oficial de Arturo
 * aún no llega; las cifras y reglas viven en `cierre-math.ts` para cambiarlas en un solo lugar.
 */
@Controller('cierre')
@UseGuards(JwtAuthGuard)
export class CierreController {
  constructor(private readonly prisma: PrismaService) {}

  private async loadEvent(user: AuthUser, id: string) {
    if (!canViewClosing(user)) throw new ForbiddenException('El cierre es de dirección y finanzas');
    const event = await this.prisma.event.findUnique({
      where: { id },
      include: { purchaseOrders: { select: PO_SELECT }, closing: true },
    });
    if (!event) throw new NotFoundException('Evento no encontrado');
    assertSameTenant(user, event.organizationId);
    if (!canAccessEventOps(user.entities as EK[], user.roleKey as RoleKey, event.entity as EK)) {
      throw new ForbiddenException(`Sin acceso a ${event.entity}`);
    }
    return event;
  }

  private present(event: Awaited<ReturnType<CierreController['loadEvent']>>, user: AuthUser) {
    const detail = (event.closing?.detail ?? null) as CierreDetail | null;
    const sales = event.closing?.ticketSales == null ? null : money(event.closing.ticketSales);
    return {
      row: cierreRow(event),
      liquidacion: liquidacion(detail, event.purchaseOrders, sales),
      adendums: adendumLines(event.purchaseOrders),
      closing: event.closing
        ? {
            ticketSales: event.closing.ticketSales == null ? null : Number(event.closing.ticketSales),
            attendance: event.closing.attendance,
            capacity: event.closing.capacity,
            partners: event.closing.partners,
            postponed: event.closing.postponed,
            notes: event.closing.notes,
            detail,
            aiSummary: event.closing.aiSummary,
            aiAt: event.closing.aiAt,
            updatedAt: event.closing.updatedAt,
          }
        : null,
      canEdit: canEditClosing(user),
      aiReady: aiConfigured(),
      draft: true,
    };
  }

  @Get('event/:id')
  async get(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    return this.present(await this.loadEvent(req.user, id), req.user);
  }

  @Put('event/:id')
  async save(@Req() req: { user: AuthUser }, @Param('id') id: string, @Body() dto: SaveClosingDto) {
    await this.loadEvent(req.user, id);
    if (!canEditClosing(req.user)) throw new ForbiddenException('Sin permiso para capturar el cierre');
    const data = {
      ticketSales: dto.ticketSales === undefined ? undefined : dto.ticketSales,
      attendance: dto.attendance === undefined ? undefined : dto.attendance,
      capacity: dto.capacity === undefined ? undefined : dto.capacity,
      partners: dto.partners === undefined ? undefined : dto.partners?.trim() || null,
      postponed: dto.postponed,
      notes: dto.notes === undefined ? undefined : dto.notes?.trim() || null,
      detail:
        dto.detail === undefined
          ? undefined
          : dto.detail === null
            ? Prisma.DbNull
            : (cleanDetail(dto.detail) as unknown as Prisma.InputJsonValue),
      updatedById: req.user.id,
    };
    await this.prisma.eventClosing.upsert({ where: { eventId: id }, create: { eventId: id, ...data }, update: data });
    await this.prisma.auditLog.create({
      data: { userId: req.user.id, action: 'event.closing.save', resource: 'Event', resourceId: id },
    });
    return this.present(await this.loadEvent(req.user, id), req.user);
  }

  @Post('event/:id/ia')
  async writeWithAi(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    const event = await this.loadEvent(req.user, id);
    if (!canEditClosing(req.user)) throw new ForbiddenException('Sin permiso para redactar el cierre');
    const { text, model } = await writeEventClosing(cierreRow(event), {
      notes: event.closing?.notes,
      artist: event.artist,
      capacity: event.closing?.capacity,
      partners: event.closing?.partners,
      adendums: adendumLines(event.purchaseOrders),
      liquidacion: liquidacion(
        (event.closing?.detail ?? null) as CierreDetail | null,
        event.purchaseOrders,
        event.closing?.ticketSales == null ? null : money(event.closing.ticketSales),
      ),
    });
    if (!text) throw new BadRequestException('La IA no devolvió texto. Inténtalo otra vez.');
    const data = { aiSummary: text, aiModel: model, aiAt: new Date(), updatedById: req.user.id };
    await this.prisma.eventClosing.upsert({ where: { eventId: id }, create: { eventId: id, ...data }, update: data });
    await this.prisma.auditLog.create({
      data: { userId: req.user.id, action: 'event.closing.ai', resource: 'Event', resourceId: id },
    });
    return this.present(await this.loadEvent(req.user, id), req.user);
  }

  private async yearData(user: AuthUser, entityRaw?: string, yearRaw?: string) {
    if (!canViewClosing(user)) throw new ForbiddenException('El concentrado es de dirección y finanzas');
    const allowed = eventOpsEntities(user.entities as EntityKey[], user.roleKey as RoleKey);
    const entity = (entityRaw && allowed.includes(entityRaw as EntityKey) ? entityRaw : allowed[0]) as EntityKey | undefined;
    if (!entity) throw new ForbiddenException('Sin acceso a eventos');
    const year = Number(yearRaw) || new Date().getUTCFullYear();
    if (year < 2000 || year > 2100) throw new BadRequestException('Año fuera de rango');
    const events = await this.prisma.event.findMany({
      where: { entity, organizationId: tenantIdOf(user), startsAt: yearRange(year) },
      include: { purchaseOrders: { select: PO_SELECT }, closing: true },
      take: 1000,
    });
    return { entity, data: concentrado(year, events) };
  }

  @Get('concentrado')
  async year(@Req() req: { user: AuthUser }, @Query('entity') entity?: string, @Query('year') year?: string) {
    const { entity: e, data } = await this.yearData(req.user, entity, year);
    return { entity: e, ...data, aiReady: aiConfigured(), draft: true };
  }

  @Post('concentrado/ia')
  async yearWithAi(@Req() req: { user: AuthUser }, @Query('entity') entity?: string, @Query('year') year?: string) {
    const { entity: e, data } = await this.yearData(req.user, entity, year);
    const { text, model } = await writeYearReport(data, e === 'ARTA' ? 'ARTA Producciones' : 'Auditorio Explanada');
    await this.prisma.auditLog.create({
      data: { userId: req.user.id, action: 'events.yearly.ai', resource: 'Event', resourceId: `${e}-${data.year}` },
    });
    return { text, model };
  }
}
