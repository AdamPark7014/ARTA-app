import { redactEventFor } from './event-visibility';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsEnum, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { CampaignType, EntityKey, EventStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  canEditEventInfo,
  canAccessEventOps,
  eventOpsEntities,
  hasPermission,
  isDirectionRole,
  PERMISSIONS,
  type EntityKey as EK,
  type RoleKey,
} from '../common/rbac/roles';
import { ChecklistPdfService } from '../checklists/checklist-pdf.service';
import { VISIBLE_CHECKLIST_WHERE } from '../checklists/checklist-visibility';
import { eventCurrentWhere, eventPastWhere, formatProgress } from '../common/checklist-progress';
import { completeDoneEvents, recalcEventChecklists } from '../checklists/event-progress';
import { bindFormatToEvent, normalizeFormatData } from '../common/format-schema';
import { assertSameTenant, tenantIdOf } from '../common/tenant';
import { assertEventSlotAvailable } from '../common/plan-limits';
import { uploadRoot } from '../uploads/upload-storage';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { createHash, randomUUID } from 'crypto';
import { NotificationsService } from '../notifications/notifications.service';
import { posterUrls } from './event-poster';
import { payWindowFor, withPoState } from '../purchase-orders/po-state';
import { eventNotice, type Notice } from '../notifications/notification-text';
import { withAssignees } from '../tasks/task-workflow';

class CreateEventDto {
  @IsEnum(EntityKey)
  entity!: EntityKey;

  @IsString()
  name!: string;

  @IsOptional() @IsString() artist?: string;
  @IsOptional() @IsString() promoter?: string;
  @IsOptional() @IsString() venue?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() startsAt?: string;
  @IsOptional() @IsString() endsAt?: string;
  @IsOptional() @IsEnum(CampaignType) campaignType?: CampaignType;
  @IsOptional() @IsString() notes?: string;
  /** Junta 11-09-2026: descripción, horario y funciones al crear el evento. */
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() schedule?: string;
  @IsOptional() @IsInt() @Min(1) functions?: number;
}

/** Solo ligas web: esta dirección termina dentro de un iframe del panel. */
function cleanTicketingUrl(raw: string | null | undefined) {
  const url = raw?.trim();
  if (!url) return null;
  if (!/^https:\/\/[^\s]+$/i.test(url)) {
    throw new BadRequestException('La liga de la boletera debe empezar con https://');
  }
  return url.slice(0, 500);
}

class UpdateEventDto {
  /** Liga de la boletera externa; se enseña embebida en el resumen si la página lo permite. */
  @IsOptional() @IsString() boleteraUrl?: string | null;
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() artist?: string;
  @IsOptional() @IsString() promoter?: string;
  @IsOptional() @IsString() venue?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() startsAt?: string;
  /** `null` explícito = quitar la fecha de fin. `@IsOptional()` deja pasar el null. */
  @IsOptional() @IsString() endsAt?: string | null;
  /** Status solo vía POST close|cancel|reopen — no en PATCH (evita bypass EVENT_CLOSE). */
  @IsOptional() @IsEnum(CampaignType) campaignType?: CampaignType;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() schedule?: string;
  /** `null` explícito = quitar el número de funciones. */
  @IsOptional() @IsInt() @Min(1) functions?: number | null;
}

type AuthUser = {
  id: string;
  roleKey: string;
  entities: string[];
  permissions: string[];
  fullName?: string;
  organizationId?: string | null;
};

type EventKeyFields = {
  name: string;
  venue: string | null;
  city: string | null;
  artist: string | null;
  schedule: string | null;
  endsAt: Date | null;
  functions?: unknown;
};

/** Cambios que le importan al equipo (no notas ni descripción): «nombre, lugar, horario». */
export function eventKeyChanges(before: EventKeyFields, after: EventKeyFields): string[] {
  const out: string[] = [];
  if (before.name !== after.name) out.push('nombre');
  if ((before.artist ?? '') !== (after.artist ?? '')) out.push('artista');
  if ((before.venue ?? '') !== (after.venue ?? '') || (before.city ?? '') !== (after.city ?? '')) out.push('lugar');
  if ((before.schedule ?? '') !== (after.schedule ?? '')) out.push('horario');
  if ((before.endsAt?.getTime() ?? null) !== (after.endsAt?.getTime() ?? null)) out.push('fecha de fin');
  if (JSON.stringify(before.functions ?? null) !== JSON.stringify(after.functions ?? null)) out.push('funciones');
  return out;
}

@Controller('events')
@UseGuards(JwtAuthGuard)
export class EventsController {
  constructor(
    private prisma: PrismaService,
    private pdfs: ChecklistPdfService,
    private notifications: NotificationsService,
  ) {}

  /** Cambio de estado o de fecha: le llega al equipo del evento (teléfono y campana). */
  private async notifyTeam(
    user: AuthUser & { fullName?: string },
    event: { id: string; name: string; entity: EntityKey; organizationId: string | null },
    type: string,
    text: Notice,
  ) {
    await this.notifications.notifyEventTeam(event.id, {
      organizationId: event.organizationId,
      actorId: user.id,
      type,
      title: text.title,
      body: text.body,
      linkUrl: `/events/${event.id}`,
      entity: event.entity,
    });
  }

  private assertEntity(user: AuthUser, entity: EntityKey) {
    if (!canAccessEventOps(user.entities as EK[], user.roleKey as RoleKey, entity as EK)) {
      throw new ForbiddenException(
        `Sin acceso a ${entity}`,
      );
    }
  }

  private assertNotClosed(status: EventStatus) {
    if (status === 'CLOSED' || status === 'CANCELLED') {
      throw new ForbiddenException('Evento cerrado / cancelado — solo lectura');
    }
  }

  @Get()
  async list(
    @Req() req: { user: AuthUser },
    @Query('entity') entity?: EntityKey,
    @Query('scope') scope?: 'active' | 'past' | 'all',
  ) {
    const allowed = eventOpsEntities(req.user.entities as EntityKey[], req.user.roleKey as RoleKey);
    if (!allowed.length) return [];
    const orgId = tenantIdOf(req.user);
    const where: Prisma.EventWhereInput =
      entity && allowed.includes(entity)
        ? { entity, organizationId: orgId }
        : { entity: { in: allowed }, organizationId: orgId };

    // Misma frontera que «Eventos activos» de Inicio (common/checklist-progress.ts), en hora de Puebla
    // y por el último día del evento: un show de tres días sigue «actual» hasta que termina.
    if (scope === 'past') where.AND = [eventPastWhere()];
    else if (scope === 'active') where.AND = [eventCurrentWhere()];

    const events = await this.prisma.event.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      // Safety cap — an org running events for years has no other bound here.
      // Real UI usage never approaches this; it just stops an unbounded scan.
      take: 500,
      include: {
        createdBy: { select: { id: true, fullName: true } },
        _count: { select: { checklists: { where: VISIBLE_CHECKLIST_WHERE }, purchaseOrders: true, tasks: true } },
      },
    });
    if (!events.length) return [];
    // Formatos entregados que esperan la firma de «Autorizado», por evento, en una sola consulta
    // (la lista filtra «por revisar» con esto). Solo los formatos que se enseñan, como el conteo de arriba.
    const pending = await this.prisma.checklistInstance.groupBy({
      by: ['eventId'],
      where: {
        eventId: { in: events.map((e) => e.id) },
        // Mismo criterio que la pestaña «Por autorizar» de la web (`checklistBucket` → 'review'):
        // entregado o en revisión, y todavía sin la firma de «Autorizado».
        authorizedAt: null,
        status: { notIn: ['SEALED', 'APPROVED'] },
        AND: [VISIBLE_CHECKLIST_WHERE, { OR: [{ deliveredAt: { not: null } }, { status: 'REVIEW' }] }],
      },
      _count: { _all: true },
    });
    const pendingByEvent = new Map(pending.map((p) => [p.eventId, p._count._all]));
    const posters = await posterUrls(this.prisma, events.map((e) => e.id)).catch(() => new Map<string, string>());
    return events.map((e) => ({
      ...e,
      pendingAuthorizedChecklists: pendingByEvent.get(e.id) ?? 0,
      posterUrl: posters.get(e.id) ?? null,
    }));
  }

  @Get(':id')
  async get(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    const event = await this.prisma.event.findUnique({
      where: { id },
      include: {
        createdBy: { select: { id: true, fullName: true } },
        /**
         * La LISTA de formatos, no su contenido.
         *
         * Esto venía con `include: { template: true }` y todos los campos de
         * la instancia, así que cada carga del evento se traía, por cada
         * formato: el `dataJson` completo, el `schemaJson` entero de la
         * plantilla, el mapa de campos del PDF y **las dos firmas, que llevan
         * la imagen en base64 dentro**. Nada de eso lo pinta la lista: cuando
         * se abre un formato, el panel ya pide `GET /checklists/:id` aparte.
         *
         * Sobre la base sembrada eran 32 de 45 KB — el 72 % — y el panel
         * recarga el evento entero después de *cada* guardado (27 sitios),
         * así que el desperdicio se multiplica por cada casilla que alguien
         * marca. En un show real con formatos llenos y firmados es peor: una
         * firma es un PNG en base64.
         */
        checklists: {
          // Los formatos vacíos de plantillas retiradas no se listan.
          where: VISIBLE_CHECKLIST_WHERE,
          select: {
            id: true,
            eventId: true,
            templateId: true,
            title: true,
            progressPct: true,
            status: true,
            revision: true,
            pdfUrl: true,
            pdfGeneratedAt: true,
            lastEditedAt: true,
            submittedAt: true,
            approvedAt: true,
            sealedAt: true,
            deliveredAt: true,
            authorizedAt: true,
            reopenReason: true,
            createdAt: true,
            updatedAt: true,
            template: { select: { key: true, name: true } },
            ownerId: true,
            dueAt: true,
            owner: { select: { id: true, fullName: true } },
            lastEditedBy: { select: { id: true, fullName: true } },
            deliveredBy: { select: { id: true, fullName: true } },
            authorizedBy: { select: { id: true, fullName: true } },
          },
          orderBy: { updatedAt: 'desc' },
        },
        purchaseOrders: {
          orderBy: { updatedAt: 'desc' },
          // El machote de la OC lleva solicitante y quién autorizó.
          include: {
            lines: true,
            proofs: true,
            createdBy: { select: { fullName: true } },
            authorizedBy: { select: { fullName: true } },
            signature: { select: { signerName: true, signedAt: true } },
          },
        },
        financeRuns: true,
        campaign: true,
        ticketingSetups: true,
        tasks: {
          include: {
            assignee: { select: { id: true, fullName: true } },
            coAssignees: {
              include: { user: { select: { id: true, fullName: true } } },
              orderBy: { createdAt: 'asc' },
            },
            createdBy: { select: { id: true, fullName: true } },
            approvedBy: { select: { id: true, fullName: true } },
            rejectedBy: { select: { id: true, fullName: true } },
            evidences: {
              include: { uploadedBy: { select: { id: true, fullName: true } } },
              orderBy: { createdAt: 'asc' },
            },
            /**
             * El historial arranca colapsado en el panel («Ver historial · N
             * movimientos»), así que traer 80 movimientos por tarea era pagar
             * por algo que nadie mira. Se traen los últimos 12 —suficiente
             * para el resumen y para el caso normal— y se ordenan al pintar.
             */
            activities: {
              include: { actor: { select: { id: true, fullName: true } } },
              orderBy: { createdAt: 'desc' },
              take: 12,
            },
          },
        },
        sponsors: { orderBy: { createdAt: 'desc' } },
        slots: true,
        // Los borrados quedan en la base para poder deshacerlos, pero no se listan.
        files: {
          where: {
            deletedAt: null,
            OR: [
              // Subidos por una persona (cualquier tipo).
              { createdById: { not: null } },
              // PDFs de salida del sistema (Excel/doc), pero NO los PDFs base de checklists al crear el evento.
              {
                AND: [{ kind: 'pdf' }, { NOT: { url: { startsWith: '/uploads/checklists/' } } }],
              },
            ],
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!event) throw new BadRequestException('Evento no encontrado');
    assertSameTenant(req.user, event.organizationId);
    this.assertEntity(req.user, event.entity);
    // Se pidieron los ÚLTIMOS 12 movimientos (`desc`), pero el panel los pinta
    // en orden de sucesión: se devuelven ascendentes, como el resto del API.
    // Cada OC trae `state`: qué le falta (comprobante, día de cobro…), el mismo texto que la torre.
    const payWindow = await payWindowFor(this.prisma, event.organizationId);
    const posters = await posterUrls(this.prisma, [event.id]).catch(() => new Map<string, string>());
    return redactEventFor(req.user, {
      ...event,
      posterUrl: posters.get(event.id) ?? null,
      purchaseOrders: event.purchaseOrders.map((o) => withPoState(o, payWindow, event.status)),
      tasks: event.tasks.map((t) => withAssignees({ ...t, activities: [...t.activities].reverse() })),
    });
  }

  @Post()
  async create(@Req() req: { user: AuthUser }, @Body() dto: CreateEventDto) {
    if (!hasPermission(req.user.roleKey as RoleKey, req.user.permissions, PERMISSIONS.EVENT_CREATE)) {
      throw new ForbiddenException('Sin permiso para crear eventos');
    }
    this.assertEntity(req.user, dto.entity);
    // Rodrigo y Williams crean en el Auditorio; en Arta no llevan el evento.
    if (!canEditEventInfo(req.user, dto.entity)) {
      throw new ForbiddenException('En este negocio no creas eventos');
    }
    const organizationId = tenantIdOf(req.user);
    await assertEventSlotAvailable(this.prisma, organizationId);
    const event = await this.prisma.event.create({
      data: {
        organizationId,
        entity: dto.entity,
        name: dto.name,
        artist: dto.artist,
        promoter: dto.promoter,
        venue: dto.venue,
        city: dto.city,
        startsAt: dto.startsAt ? new Date(dto.startsAt) : undefined,
        endsAt: dto.endsAt ? new Date(dto.endsAt) : undefined,
        campaignType: dto.campaignType ?? 'NONE',
        notes: dto.notes,
        description: dto.description?.trim() || undefined,
        schedule: dto.schedule?.trim() || undefined,
        functions: dto.functions ?? undefined,
        status: 'ACTIVE',
        createdById: req.user.id,
      },
    });

    const templates = await this.prisma.checklistTemplate.findMany({
      where: {
        active: true,
        OR: [{ entities: { isEmpty: true } }, { entities: { has: dto.entity } }],
      },
    });

    for (const t of templates) {
      // Plantilla Excel: copiar el libro base al evento como EventFile editable
      if ((t as any).excelTemplateUrl) {
        const srcUrl = (t as any).excelTemplateUrl as string;
        const rel = srcUrl.replace(/^\/uploads\//, '');
        const srcPath = `${uploadRoot}/${rel}`;
        if (existsSync(srcPath)) {
          const stamp = `${Date.now()}-${randomUUID()}`;
          const fileName = `${t.name}.xlsx`;
          const destUrl = `/uploads/${stamp}.xlsx`;
          writeFileSync(`${uploadRoot}/${stamp}.xlsx`, readFileSync(srcPath));
          await this.prisma.eventFile.create({
            data: {
              eventId: event.id,
              fileName,
              mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              url: destUrl,
              kind: 'excel',
              module: 'checklist',
              // creado por el sistema: editable por quien tenga permiso de checklist
              createdById: null,
              updatedById: req.user.id,
              sha256: createHash('sha256').update(readFileSync(`${uploadRoot}/${stamp}.xlsx`)).digest('hex'),
            },
          });
        }
        continue;
      }
      // Encabezado del formato lleno desde el evento (show, fecha, hora,
      // ciudad, venue): lo capturado en el alta no se vuelve a teclear.
      const dataJson = bindFormatToEvent(normalizeFormatData(t.schemaJson), event);
      const instance = await this.prisma.checklistInstance.create({
        data: {
          eventId: event.id,
          templateId: t.id,
          title: t.name,
          dataJson: dataJson as unknown as Prisma.InputJsonValue,
          progressPct: formatProgress(dataJson, null, event),
          lastEditedById: req.user.id,
          lastEditedAt: new Date(),
        },
      });

      // PDF base editable/descargable desde el momento de crear el check
      const { url, fieldMap } = await this.pdfs.generate(instance.id, {
        title: t.name,
        eventName: event.name,
        entity: event.entity,
        artist: event.artist,
        venue: event.venue,
        city: event.city,
        templateKey: t.key,
        data: dataJson,
        delivered: null,
        authorized: null,
        editedBy: req.user.fullName || null,
        editedAt: new Date(),
        statusLabel: 'Borrador',
        folio: `ARTA-${event.id.replace(/-/g, '').slice(0, 6).toUpperCase()}-${String(t.key || t.name).toUpperCase()}-V1`,
      });
      await this.prisma.checklistInstance.update({
        where: { id: instance.id },
        data: {
          pdfUrl: url,
          pdfGeneratedAt: new Date(),
          pdfFieldsJson: fieldMap as unknown as Prisma.InputJsonValue,
        },
      });
      await this.prisma.eventFile.create({
        data: {
          eventId: event.id,
          checklistId: instance.id,
          fileName: `${t.name}.pdf`,
          mimeType: 'application/pdf',
          url,
          kind: 'pdf',
          module: 'checklist',
        },
      });
    }

    if (dto.campaignType && dto.campaignType !== 'NONE') {
      await this.prisma.campaign.create({
        data: { eventId: event.id, type: dto.campaignType },
      });
    }

    await this.prisma.financeRun.create({
      data: {
        eventId: event.id,
        title: 'Corrida financiera',
        dataJson: {
          rows: [],
          totalIncome: 0,
          totalExpense: 0,
        },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'event.create',
        resource: 'Event',
        resourceId: event.id,
        metaJson: { name: event.name, entity: event.entity, checklists: templates.length },
      },
    });

    // Dirección y la gerencia de la entidad se enteran de cada evento nuevo.
    const leaders = await this.notifications.whoCan({
      organizationId,
      entity: event.entity,
      exclude: req.user.id,
    });
    await this.notifications.notifyUsers(leaders, {
      organizationId,
      actorId: req.user.id,
      type: 'event.created',
      ...eventNotice('created', { actor: req.user.fullName, event }),
      linkUrl: `/events/${event.id}`,
      entity: event.entity,
    });

    return this.get(req, event.id);
  }

  @Post(':id/close')
  async close(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    const existing = await this.prisma.event.findUnique({ where: { id } });
    if (!existing) throw new BadRequestException('Evento no encontrado');
    assertSameTenant(req.user, existing.organizationId);
    this.assertEntity(req.user, existing.entity);
    if (
      !hasPermission(req.user.roleKey as RoleKey, req.user.permissions, PERMISSIONS.EVENT_CLOSE) ||
      !canEditEventInfo(req.user, existing.entity)
    ) {
      throw new ForbiddenException('Sin permiso para cerrar evento');
    }
    const event = await this.prisma.event.update({
      where: { id },
      data: { status: 'CLOSED' },
    });
    // Concluido, todo cuenta 100 % (Adam, 07-11-2026): resumen, formatos, analítica y apps.
    await completeDoneEvents(this.prisma, { eventId: id });
    /*
     * Cerrar el evento NO sella la corrida.
     *
     * Cerrar es operativo; sellar es un acto de responsabilidad con firmante y
     * fecha. Confundirlos implicaba que reabrir DES-sellara — y así era: el
     * `reopen` ponía `locked: false` en todas las corridas del evento, echando
     * abajo un sello que alguien había puesto a conciencia. El evento cerrado
     * ya deja todo en solo lectura a través de `docWriteBlock`.
     */
    await this.prisma.auditLog.create({
      data: { userId: req.user.id, action: 'event.close', resource: 'Event', resourceId: id },
    });
    await this.notifyTeam(req.user, event, 'event.closed', eventNotice('closed', { actor: req.user.fullName, event }));
    return event;
  }

  @Post(':id/reopen')
  async reopen(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    const existing = await this.prisma.event.findUnique({ where: { id } });
    if (!existing) throw new BadRequestException('Evento no encontrado');
    assertSameTenant(req.user, existing.organizationId);
    this.assertEntity(req.user, existing.entity);
    if (!isDirectionRole(req.user.roleKey)) {
      throw new ForbiddenException('Solo dirección puede reabrir');
    }
    const event = await this.prisma.event.update({ where: { id }, data: { status: 'ACTIVE' } });
    // Cada formato vuelve a su avance real, salvo que la fecha del evento ya haya pasado.
    await recalcEventChecklists(this.prisma, id);
    // Reabrir el evento devuelve cada documento a SU propio estado; jamás
    // degrada un sellado. Para eso está `POST /finance/:id/unlock`, con motivo.

    await this.prisma.auditLog.create({
      data: { userId: req.user.id, action: 'event.reopen', resource: 'Event', resourceId: id },
    });
    await this.notifyTeam(req.user, event, 'event.reopened', eventNotice('reopened', { actor: req.user.fullName, event }));
    return event;
  }

  @Post(':id/cancel')
  async cancel(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    const existing = await this.prisma.event.findUnique({ where: { id } });
    if (!existing) throw new BadRequestException('Evento no encontrado');
    assertSameTenant(req.user, existing.organizationId);
    this.assertEntity(req.user, existing.entity);
    if (
      !hasPermission(req.user.roleKey as RoleKey, req.user.permissions, PERMISSIONS.EVENT_CLOSE) ||
      !canEditEventInfo(req.user, existing.entity)
    ) {
      throw new ForbiddenException();
    }
    const event = await this.prisma.event.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });
    // Igual que al cerrar: cancelar no sella, el oráculo ya bloquea.
    await this.prisma.auditLog.create({
      data: { userId: req.user.id, action: 'event.cancel', resource: 'Event', resourceId: id },
    });
    await this.notifyTeam(req.user, event, 'event.cancelled', eventNotice('cancelled', { actor: req.user.fullName, event }));
    return event;
  }

  @Delete(':id')
  async remove(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    const existing = await this.prisma.event.findUnique({ where: { id } });
    if (!existing) throw new BadRequestException('Evento no encontrado');
    assertSameTenant(req.user, existing.organizationId);
    this.assertEntity(req.user, existing.entity);
    if (!isDirectionRole(req.user.roleKey)) {
      throw new ForbiddenException('Solo dirección puede eliminar eventos');
    }
    // El equipo se calcula antes de borrar: después ya no hay tareas ni canal de dónde sacarlo.
    const team = await this.notifications.eventAudience(id, req.user.id).catch(() => [] as string[]);
    await this.prisma.event.delete({ where: { id } });
    await this.prisma.auditLog.create({
      data: { userId: req.user.id, action: 'event.delete', resource: 'Event', resourceId: id },
    });
    await this.notifications.notifyUsers(team, {
      organizationId: existing.organizationId,
      actorId: req.user.id,
      type: 'event.deleted',
      ...eventNotice('deleted', { actor: req.user.fullName, event: existing }),
      linkUrl: '/events',
      entity: existing.entity,
    });
    return { ok: true };
  }

  @Patch(':id')
  async update(
    @Req() req: { user: AuthUser },
    @Param('id') id: string,
    @Body() dto: UpdateEventDto,
  ) {
    const existing = await this.prisma.event.findUnique({ where: { id } });
    if (!existing) throw new BadRequestException('Evento no encontrado');
    assertSameTenant(req.user, existing.organizationId);
    this.assertEntity(req.user, existing.entity);
    // Los datos del show: dirección, Leida y Sol en Arta, Rodrigo y Williams en Auditorio.
    if (!canEditEventInfo(req.user, existing.entity)) {
      throw new ForbiddenException('Sin permiso para editar los datos del evento');
    }
    this.assertNotClosed(existing.status);

    const event = await this.prisma.event.update({
      where: { id },
      data: {
        name: dto.name,
        artist: dto.artist,
        promoter: dto.promoter,
        venue: dto.venue,
        city: dto.city,
        campaignType: dto.campaignType,
        notes: dto.notes,
        description: dto.description,
        schedule: dto.schedule,
        ...(dto.boleteraUrl !== undefined ? { boleteraUrl: cleanTicketingUrl(dto.boleteraUrl) } : {}),
        functions: dto.functions === undefined ? undefined : dto.functions,
        startsAt: dto.startsAt ? new Date(dto.startsAt) : undefined,
        // Distinguir «no lo mandes» de «bórralo»: sin esto, una fecha de fin
        // puesta por error no se podía quitar nunca.
        endsAt:
          dto.endsAt === undefined ? undefined : dto.endsAt ? new Date(dto.endsAt) : null,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'event.update',
        resource: 'Event',
        resourceId: id,
        metaJson: dto as object,
      },
    });

    // Con otra fecha, el evento pudo pasar o volver al futuro: sus formatos se recalculan.
    if (
      existing.startsAt?.getTime() !== event.startsAt?.getTime() ||
      existing.endsAt?.getTime() !== event.endsAt?.getTime()
    ) {
      await recalcEventChecklists(this.prisma, id);
    }

    if (event.startsAt && existing.startsAt?.getTime() !== event.startsAt.getTime()) {
      await this.notifyTeam(
        req.user,
        event,
        'event.rescheduled',
        eventNotice('rescheduled', { actor: req.user.fullName, event, previousStartsAt: existing.startsAt }),
      );
    } else {
      const changed = eventKeyChanges(existing, event);
      if (changed.length) {
        await this.notifyTeam(
          req.user,
          event,
          'event.updated',
          eventNotice('updated', { actor: req.user.fullName, event, changes: changed }),
        );
      }
    }

    return event;
  }
}
