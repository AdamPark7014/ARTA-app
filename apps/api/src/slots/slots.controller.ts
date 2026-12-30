import { BadRequestException, Body, Controller, ForbiddenException, Get, Optional, Param, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { NotificationsService } from '../notifications/notifications.service';
import { actionTitle, facts } from '../notifications/notification-text';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  canAccessEventOps,
  canEditCampaign,
  canEditFormat,
  canEditTicketing,
  hasPermission,
  isDirectionRole,
  PERMISSIONS,
  type EntityKey,
  type Permission,
  type RoleKey,
} from '../common/rbac/roles';
import { assertSameTenant } from '../common/tenant';
import { extname } from 'path';
import { DirectionService } from '../common/rbac/direction.service';

type AuthUser = { id: string; roleKey: string; permissions: string[]; entities: string[]; organizationId?: string | null };

/**
 * Además de `checklist.edit` (que traen todos los roles operativos), quién reemplaza cada documento:
 * el permiso de su sección. Contabilidad (junta 23-10-2026) reemplaza corrida, campaña y boletera,
 * nunca un formato de producción.
 */
const SLOT_SECTION_PERMISSION: Record<string, Permission | undefined> = {
  CAMPAIGN: PERMISSIONS.CAMPAIGN_EDIT,
  CORRIDA: PERMISSIONS.CORRIDA_UPLOAD,
  BOLETERA: PERMISSIONS.TICKETING_EDIT,
};

export function canReplaceSlot(user: { roleKey: string; permissions?: string[] }, kind: string): boolean {
  const role = user.roleKey as RoleKey;
  const perms = user.permissions || [];
  // La corrida y la OC no se reemplazan por poder editar formatos.
  if (kind === 'CORRIDA') return hasPermission(role, perms, PERMISSIONS.CORRIDA_EDIT);
  if (kind === 'OC') return hasPermission(role, perms, PERMISSIONS.PO_EDIT);
  if (hasPermission(role, perms, PERMISSIONS.CHECKLIST_EDIT)) return true;
  const section = SLOT_SECTION_PERMISSION[kind];
  return !!section && hasPermission(role, perms, section);
}

const SLOT_LABEL: Record<string, string> = {
  CHECKLIST: 'Formato',
  CAMPAIGN: 'Campaña',
  CORRIDA: 'Corrida financiera',
  PENDONES: 'Pendones',
  OC: 'Orden de compra',
  BOLETERA: 'Boletera',
};

@Controller('slots')
@UseGuards(JwtAuthGuard)
export class SlotsController {
  constructor(
    private prisma: PrismaService,
    private dirService: DirectionService,
    @Optional() private notifications?: NotificationsService,
  ) {}

  private tellTeam(
    user: AuthUser & { fullName?: string },
    event: { id: string; name: string; entity: EntityKey | string; organizationId: string | null },
    type: 'slot.replaced' | 'slot.restored',
    detail: string,
  ) {
    void this.notifications?.notifyEventOwner(event.id, {
      organizationId: event.organizationId,
      actorId: user.id,
      type,
      title:
        type === 'slot.replaced'
          ? actionTitle(user.fullName, 'subió una versión externa de', detail.split(' · ')[0])
          : actionTitle(user.fullName, 'volvió a la versión interna de', detail, 'Dirección'),
      body: type === 'slot.replaced' ? facts(detail.split(' · ').slice(1).join(' · '), event.name) : event.name,
      linkUrl: `/events/${event.id}?tab=files`,
      entity: event.entity as EntityKey,
    });
  }

  private async assertEvent(user: AuthUser, eventId: string) {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new BadRequestException('Evento no encontrado');
    assertSameTenant(user, event.organizationId);
    if (!canAccessEventOps(user.entities as EntityKey[], user.roleKey as RoleKey, event.entity as EntityKey)) {
      throw new ForbiddenException();
    }
    return event;
  }

  /** `checklist.edit` es grueso: aquí se mira si este documento, en este negocio, le toca. */
  private async assertSlotInEvent(
    user: AuthUser,
    entity: string,
    body: { kind: string; checklistTemplateId?: string | null },
  ) {
    let allowed = true;
    if (body.kind === 'CAMPAIGN') allowed = canEditCampaign(user, entity);
    else if (body.kind === 'BOLETERA') allowed = canEditTicketing(user, entity);
    else if (body.kind === 'PENDONES') allowed = canEditFormat(user, entity, 'PENDONES');
    else if (body.kind === 'CHECKLIST') {
      const template = body.checklistTemplateId
        ? await this.prisma.checklistTemplate.findUnique({
            where: { id: body.checklistTemplateId },
            select: { key: true },
          })
        : null;
      allowed = canEditFormat(user, entity, template?.key ?? '');
    }
    if (!allowed) throw new ForbiddenException('Sin permiso para reemplazar este documento');
  }

  @Get('event/:eventId')
  async byEvent(@Req() req: { user: AuthUser }, @Param('eventId') eventId: string) {
    const event = await this.assertEvent(req.user, eventId);
    if (req.user.roleKey === 'contabilidad') return [];
    return this.prisma.eventDocumentSlot.findMany({ where: { eventId: event.id } });
  }

  /**
   * Marca un slot como «Reemplazado por documento externo». Reglas:
   * - CHECKLIST: archivo .docx
   * - CAMPAÑA/CORRIDA: archivo .xlsx/.xls
   * - PENDONES/OC/BOLETERA: .pdf o el tipo que use cada módulo (se acepta cualquiera por ahora)
   */
  @Post('event/:eventId/replace')
  async replace(
    @Req() req: { user: AuthUser; ip?: string; headers?: Record<string, string> },
    @Param('eventId') eventId: string,
    @Body()
    body: {
      kind: 'CHECKLIST' | 'CAMPAIGN' | 'CORRIDA' | 'PENDONES' | 'OC' | 'BOLETERA';
      checklistTemplateId?: string | null;
      fileId: string;
      note?: string;
    },
  ) {
    if (!canReplaceSlot(req.user, body?.kind)) {
      throw new ForbiddenException('Sin permiso para reemplazar este documento');
    }
    const event = await this.assertEvent(req.user, eventId);
    await this.assertSlotInEvent(req.user, event.entity, body);
    const file = await this.prisma.eventFile.findUnique({ where: { id: body.fileId } });
    if (!file || file.eventId !== event.id) throw new BadRequestException('Archivo no encontrado en el evento');
    const ext = extname(file.fileName).toLowerCase();
    if (body.kind === 'CHECKLIST' && !['.docx', '.pdf'].includes(ext))
      throw new BadRequestException('Un checklist se reemplaza con .docx o PDF final firmado');
    if ((body.kind === 'CAMPAIGN' || body.kind === 'CORRIDA') && !['.xlsx', '.xls'].includes(ext))
      throw new BadRequestException('Campaña/Corrida se reemplaza con Excel');

    const slot = await this.prisma.eventDocumentSlot.upsert({
      where: {
        eventId_kind_checklistTemplateId: {
          eventId: event.id,
          kind: body.kind,
          checklistTemplateId: body.checklistTemplateId ?? undefined,
        } as never,
      },
      create: {
        eventId: event.id,
        kind: body.kind,
        checklistTemplateId: body.checklistTemplateId ?? null,
        status: 'REPLACED',
        replacedByFileId: file.id,
        replacedById: req.user.id,
        replacedAt: new Date(),
        note: body.note,
      },
      update: {
        status: 'REPLACED',
        replacedByFileId: file.id,
        replacedById: req.user.id,
        replacedAt: new Date(),
        note: body.note,
      },
    });
    await this.prisma.auditLog.create({
      data: {
        userId: req.user.id,
        organizationId: event.organizationId,
        action: 'slot.replace',
        resource: 'Event',
        resourceId: event.id,
        metaJson: { kind: body.kind, checklistTemplateId: body.checklistTemplateId || null, fileId: file.id, fileName: file.fileName },
        ip: req.ip,
        userAgent: req.headers?.['user-agent']?.slice(0, 300),
      },
    });
    this.tellTeam(req.user, event, 'slot.replaced', `${SLOT_LABEL[body.kind] ?? body.kind} · ${file.fileName}`);
    return slot;
  }

  /** Restaurar generación interna (dirección únicamente). */
  @Post('event/:eventId/restore')
  async restore(
    @Req() req: { user: AuthUser; ip?: string; headers?: Record<string, string> },
    @Param('eventId') eventId: string,
    @Body() body: { kind: 'CHECKLIST' | 'CAMPAIGN' | 'CORRIDA' | 'PENDONES' | 'OC' | 'BOLETERA'; checklistTemplateId?: string | null; note?: string },
  ) {
    const event = await this.assertEvent(req.user, eventId);
    const ok = await this.dirService.isDirection(req.user, event.organizationId ?? req.user.organizationId ?? null);
    if (!ok) throw new ForbiddenException('Solo dirección restaura internos');
    const slot = await this.prisma.eventDocumentSlot.upsert({
      where: {
        eventId_kind_checklistTemplateId: {
          eventId: event.id,
          kind: body.kind,
          checklistTemplateId: body.checklistTemplateId ?? undefined,
        } as never,
      },
      create: {
        eventId: event.id,
        kind: body.kind,
        checklistTemplateId: body.checklistTemplateId ?? null,
        status: 'INTERNAL',
      },
      update: {
        status: 'INTERNAL',
        replacedByFileId: null,
        replacedById: null,
        replacedAt: null,
        note: null,
      },
    });
    await this.prisma.auditLog.create({
      data: {
        userId: req.user.id,
        organizationId: event.organizationId,
        action: 'slot.restore',
        resource: 'Event',
        resourceId: event.id,
        metaJson: { kind: body.kind, checklistTemplateId: body.checklistTemplateId || null, note: body.note || null },
        ip: req.ip,
        userAgent: req.headers?.['user-agent']?.slice(0, 300),
      },
    });
    this.tellTeam(req.user, event, 'slot.restored', SLOT_LABEL[body.kind] ?? body.kind);
    return slot;
  }
}

