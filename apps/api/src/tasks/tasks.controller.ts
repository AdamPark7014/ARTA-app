import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Optional,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Prisma, TaskStatus } from '@prisma/client';
import { IsArray, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PrismaService } from '../common/prisma/prisma.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { NotificationsService, type NotifyInput } from '../notifications/notifications.service';
import { bossTaskNotice, taskNotice, type TaskNoticeInput, type TaskNoticeKind } from '../notifications/notification-text';
import { assertSameTenant, tenantIdOf } from '../common/tenant';
import { assertEventNotClosed } from '../common/event-guards';
import { canSeeEntity, entityForNew, entityScope, userEntities } from '../common/entity-scope';
import {
  canAccessEventOps,
  seesOnlyMoney,
  canCreateTasks,
  eventOpsEntities,
  isDirectionRole,
  type EntityKey,
  type RoleKey,
} from '../common/rbac/roles';
import { MULTER_OPTIONS, contentMatchesExtension, discardUpload } from '../uploads/upload-storage';
import { ChatRefsService } from '../chat/chat-refs.service';
import { chatPreview, mentionedUserIds } from '../chat/chat-text';
import {
  assertCanReview,
  assertCanSubmit,
  assertEvidencePresent,
  isTaskAssignee,
  logTaskActivity,
  normalizeAssigneeIds,
  taskAssigneeIds,
  taskNeedsApproval,
  withAssignees,
} from './task-workflow';

type AuthUser = {
  id: string;
  roleKey: string;
  entities: string[];
  fullName: string;
  organizationId?: string | null;
};

class CreateTaskDto {
  @IsOptional() @IsString() eventId?: string;
  @IsString() title!: string;
  @IsOptional() @IsString() module?: string;
  @IsOptional() @IsString() detail?: string;
  /** Una sola persona (forma de antes; la siguen usando scripts y pruebas). */
  @IsOptional() @IsString() assigneeId?: string;
  /** 1 o más personas, en orden: la primera queda como responsable principal. */
  @IsOptional() @IsArray() @IsString({ each: true }) assigneeIds?: string[];
  @IsOptional() @IsString() dueAt?: string;
  /** ARTA o EXPLANADA para una tarea sin evento (con evento manda la del evento). */
  @IsOptional() @IsIn(['ARTA', 'EXPLANADA']) entity?: string;
}

class TaskCommentDto {
  @IsString() @MaxLength(2000) body!: string;
}

const TASK_INCLUDE = {
  assignee: { select: { id: true, fullName: true, email: true } },
  coAssignees: {
    include: { user: { select: { id: true, fullName: true, email: true } } },
    orderBy: { createdAt: 'asc' as const },
  },
  createdBy: { select: { id: true, fullName: true } },
  approvedBy: { select: { id: true, fullName: true } },
  rejectedBy: { select: { id: true, fullName: true } },
  event: { select: { id: true, name: true, entity: true, status: true } },
  evidences: {
    include: { uploadedBy: { select: { id: true, fullName: true } } },
    orderBy: { createdAt: 'asc' as const },
  },
  activities: {
    include: { actor: { select: { id: true, fullName: true } } },
    orderBy: { createdAt: 'asc' as const },
    take: 80,
  },
} satisfies Prisma.TaskAssignmentInclude;

/** Forma del contrato móvil: la app abre la tarea nativa con estos enlaces. */
export function taskLink(eventId?: string | null, taskId?: string | null) {
  if (!taskId) return eventId ? `/events/${eventId}?tab=tasks` : '/tasks';
  return eventId ? `/events/${eventId}?tab=tasks&task=${taskId}` : `/tasks?task=${taskId}`;
}

const TASK_STATUS_LABEL: Partial<Record<TaskStatus, string>> = {
  OPEN: 'Pendiente',
  IN_PROGRESS: 'En curso',
  BLOCKED: 'Bloqueada',
  DONE: 'Terminada',
};

/** Lo que cambió de una tarea, en palabras: «fecha de entrega, título». */
function taskChanges(
  before: { title: string; dueAt: Date | null; detail: string | null },
  body: { title?: string; dueAt?: string | null; detail?: string },
) {
  const out: string[] = [];
  if (body.title !== undefined && body.title !== before.title) out.push('título');
  if (body.detail !== undefined && body.detail !== (before.detail ?? '')) out.push('detalle');
  if (body.dueAt !== undefined) {
    const next = body.dueAt ? new Date(body.dueAt).getTime() : null;
    if (next !== (before.dueAt?.getTime() ?? null)) out.push('fecha de entrega');
  }
  return out;
}

@Controller('tasks')
@UseGuards(JwtAuthGuard)
export class TasksController {
  constructor(
    private prisma: PrismaService,
    private notifications: NotificationsService,
    @Optional() private refs?: ChatRefsService,
  ) {}

  private async assertEvent(user: AuthUser, eventId: string) {
    const event = await this.prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundException('Evento no encontrado');
    if (!canAccessEventOps(user.entities as EntityKey[], user.roleKey as RoleKey, event.entity as EntityKey)) {
      throw new ForbiddenException();
    }
    assertSameTenant(user, event.organizationId);
    return event;
  }

  private async assertEventOpen(user: AuthUser, eventId: string) {
    const event = await this.assertEvent(user, eventId);
    assertEventNotClosed(event.status);
    return event;
  }

  private async assertAssigneeInOrg(
    user: AuthUser,
    assigneeId: string | null | undefined,
    entity: EntityKey | null,
  ) {
    if (!assigneeId) return null;
    const assignee = await this.prisma.user.findUnique({
      where: { id: assigneeId },
      select: { id: true, fullName: true, active: true, organizationId: true, roleKey: true, entities: true },
    });
    if (!assignee || !assignee.active) throw new NotFoundException('Persona no encontrada');
    if (
      user.roleKey !== 'super_admin' &&
      (assignee.organizationId || tenantIdOf(user)) !== tenantIdOf(user)
    ) {
      throw new ForbiddenException('Esa persona no pertenece a tu organización');
    }
    // 11-10-2026: ARTA y Auditorio van separados; la tarea solo va a quien trabaja en esa entidad.
    if (entity && !userEntities(assignee).includes(entity)) {
      throw new ForbiddenException(
        `${assignee.fullName} no trabaja en ${entity === 'ARTA' ? 'Arta' : 'Auditorio'}`,
      );
    }
    return { id: assignee.id, fullName: assignee.fullName };
  }

  /** Cada persona elegida, en el orden elegido, validada contra la organización y la entidad. */
  private async assertAssigneesInOrg(user: AuthUser, ids: string[], entity: EntityKey | null) {
    const people = [];
    for (const id of ids) {
      const person = await this.assertAssigneeInOrg(user, id, entity);
      if (person) people.push(person);
    }
    return people;
  }

  /**
   * Responsables que trae el cuerpo: `assigneeIds` (1 o más) o, en la forma de
   * antes, `assigneeId` (una o ninguna). `undefined` = no se tocan.
   */
  private requestedAssignees(body: { assigneeIds?: unknown; assigneeId?: string | null }): string[] | undefined {
    if (body.assigneeIds !== undefined) return normalizeAssigneeIds(body.assigneeIds);
    if (body.assigneeId !== undefined) return body.assigneeId ? [body.assigneeId] : [];
    return undefined;
  }

  private async notifyAssigned(
    actor: AuthUser,
    people: Array<{ id: string }>,
    task: {
      id: string;
      title: string;
      organizationId: string | null;
      dueAt: Date | null;
      entity?: NotifyInput['entity'] | null;
    },
    event: { id: string; name: string; entity: NotifyInput['entity'] } | null | undefined,
    kind: 'task.assigned' | 'task.reassigned',
  ) {
    const text = taskNotice(kind === 'task.assigned' ? 'assigned' : 'reassigned', {
      actor: actor.fullName,
      task,
      event,
    });
    for (const person of people) {
      await this.notifications.notify({
        userId: person.id,
        organizationId: task.organizationId,
        actorId: actor.id,
        type: kind,
        title: text.title,
        body: text.body,
        linkUrl: taskLink(event?.id, task.id),
        entity: event?.entity ?? task.entity ?? undefined,
      });
    }
  }

  private async assertCanTouch(
    user: AuthUser,
    task: {
      id: string;
      eventId: string | null;
      organizationId: string | null;
      entity?: EntityKey | null;
      assigneeId?: string | null;
      createdById?: string | null;
    },
  ) {
    if (task.eventId) {
      await this.assertEvent(user, task.eventId);
      // Contabilidad no ve la operación del evento: solo la tarea que le piden o la que pidió.
      if (seesOnlyMoney(user.roleKey) && task.assigneeId !== user.id && task.createdById !== user.id) {
        const shared = await this.prisma.taskAssignment.count({ where: { id: task.id, coAssignees: { some: { userId: user.id } } } });
        if (!shared) throw new ForbiddenException('Contabilidad ve solo el dinero de los eventos');
      }
      return;
    }
    assertSameTenant(user, task.organizationId);
    if (!canSeeEntity(user, task.entity)) throw new ForbiddenException();
  }

  private async loadTask(id: string) {
    const task = await this.prisma.taskAssignment.findUnique({
      where: { id },
      include: { event: true, evidences: true, coAssignees: { select: { userId: true } } },
    });
    if (!task) throw new NotFoundException();
    return task;
  }

  private async fetchTask(id: string) {
    const task = await this.prisma.taskAssignment.findUnique({
      where: { id },
      include: TASK_INCLUDE,
    });
    return task ? withAssignees(task) : null;
  }

  @Get('event/:eventId')
  async byEvent(@Req() req: { user: AuthUser }, @Param('eventId') eventId: string) {
    await this.assertEvent(req.user, eventId);
    if (seesOnlyMoney(req.user.roleKey)) throw new ForbiddenException('Contabilidad ve solo el dinero de los eventos');
    const rows = await this.prisma.taskAssignment.findMany({
      where: { eventId },
      include: TASK_INCLUDE,
      orderBy: [{ status: 'asc' }, { dueAt: 'asc' }],
    });
    return rows.map(withAssignees);
  }

  @Get('mine')
  async mine(@Req() req: { user: AuthUser }, @Query('entity') entity?: string) {
    const scope = entityScope(req.user, entity);
    const allowed = eventOpsEntities(req.user.entities as EntityKey[], req.user.roleKey as RoleKey);
    const isSuper = req.user.roleKey === 'super_admin';
    const orgId = tenantIdOf(req.user);
    const rows = await this.prisma.taskAssignment.findMany({
      where: {
        // Mías = soy el responsable principal o uno de los corresponsables.
        AND: [{ OR: [{ assigneeId: req.user.id }, { coAssignees: { some: { userId: req.user.id } } }] }],
        entity: { in: scope },
        OR: [
          { eventId: null, ...(isSuper ? {} : { organizationId: orgId }) },
          ...(allowed.length
            ? [
                {
                  event: {
                    entity: { in: allowed },
                    ...(isSuper ? {} : { organizationId: orgId }),
                  },
                },
              ]
            : []),
        ],
      },
      include: TASK_INCLUDE,
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });

    // «Sin abrir» se apaga en cuanto cualquiera de sus responsables la ve.
    const unseen = rows.filter((r) => !r.seenAt).map((r) => r.id);
    if (unseen.length) {
      const now = new Date();
      await this.prisma.taskAssignment.updateMany({
        where: { id: { in: unseen } },
        data: { seenAt: now },
      });
      return rows.map((r) => withAssignees(r.seenAt ? r : { ...r, seenAt: now }));
    }
    return rows.map(withAssignees);
  }

  @Get('requested')
  async requested(@Req() req: { user: AuthUser }, @Query('entity') entity?: string) {
    const scope = entityScope(req.user, entity);
    const rows = await this.prisma.taskAssignment.findMany({
      where: {
        createdById: req.user.id,
        entity: { in: scope },
        // Si quien pidió también la tiene, es suya: va en «Mis tareas».
        NOT: { OR: [{ assigneeId: req.user.id }, { coAssignees: { some: { userId: req.user.id } } }] },
      },
      include: TASK_INCLUDE,
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
    return rows.map(withAssignees);
  }

  @Get('workload')
  async workload(
    @Req() req: { user: AuthUser },
    @Query('status') status?: string,
    @Query('entity') entity?: string,
  ) {
    const managers = [
      'super_admin',
      'dir_general',
      'dir_adjunta',
      'gerente_arta',
      'dir_auditorio',
      'convenios',
    ];
    if (!managers.includes(req.user.roleKey)) {
      throw new ForbiddenException('Vista de todas las tareas solo para dirección y convenios');
    }
    const isSuper = req.user.roleKey === 'super_admin';
    const orgId = tenantIdOf(req.user);
    const allowed = eventOpsEntities(req.user.entities as EntityKey[], req.user.roleKey as RoleKey);
    const scope = entityScope(req.user, entity);
    const rows = await this.prisma.taskAssignment.findMany({
      where: {
        ...(status && status !== 'all' ? { status: status as TaskStatus } : {}),
        entity: { in: scope },
        OR: [
          { eventId: null, ...(isSuper ? {} : { organizationId: orgId }) },
          ...(allowed.length
            ? [
                {
                  event: {
                    entity: { in: allowed },
                    ...(isSuper ? {} : { organizationId: orgId }),
                  },
                },
              ]
            : []),
        ],
      },
      include: TASK_INCLUDE,
      orderBy: [{ status: 'asc' }, { dueAt: 'asc' }],
      take: 300,
    });
    return rows.map(withAssignees);
  }

  @Get(':id')
  async one(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    const task = await this.fetchTask(id);
    if (!task) throw new NotFoundException();
    await this.assertCanTouch(req.user, task);
    return task;
  }

  @Post()
  async create(@Req() req: { user: AuthUser }, @Body() dto: CreateTaskDto) {
    // Junta 11-09-2026: «solo carpetas generales» consulta, no asigna trabajo. Junta 23-10-2026: el
    // practicante tampoco (su acceso es el sitio y el calendario).
    if (!canCreateTasks(req.user.roleKey)) {
      throw new ForbiddenException(
        req.user.roleKey === 'solo_carpetas'
          ? 'Tu acceso es solo a carpetas generales'
          : 'Tu acceso es al sitio web y al calendario; no asignas tareas',
      );
    }
    const event = dto.eventId ? await this.assertEventOpen(req.user, dto.eventId) : null;
    const entity = (event?.entity as EntityKey | undefined) ?? entityForNew(req.user, dto.entity);
    // Correcciones 30-09-2026: una tarea puede ser de 1 o más personas.
    const people = await this.assertAssigneesInOrg(req.user, this.requestedAssignees(dto) ?? [], entity);
    const [primary, ...others] = people;

    const created = await this.prisma.taskAssignment.create({
      data: {
        eventId: dto.eventId || undefined,
        organizationId: event?.organizationId || tenantIdOf(req.user),
        entity,
        title: dto.title,
        module: dto.module,
        detail: dto.detail,
        assigneeId: primary?.id,
        coAssignees: others.length ? { create: others.map((p) => ({ userId: p.id })) } : undefined,
        createdById: req.user.id,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : undefined,
        status: 'OPEN',
      },
      include: TASK_INCLUDE,
    });
    const task = withAssignees(created);

    await logTaskActivity(this.prisma, task.id, req.user.id, 'created', task.title, {
      assigneeId: task.assigneeId,
      assigneeIds: task.assigneeIds,
      eventId: task.eventId,
    });

    if (people.length) {
      await this.notifyAssigned(req.user, people, task, event, 'task.assigned');
      // «se la autoasignó» cuando se la pone a sí mismo; «la asignó a …» cuando es para otros (11-12-2026).
      const others = people.filter((p) => p.id !== req.user.id);
      if (!others.length) {
        await logTaskActivity(this.prisma, task.id, req.user.id, 'self_assigned');
        // «Williams se autoasignó: …» a su jefe, y a nadie más (11-12-2026).
        const text = bossTaskNotice('self_assigned', { person: req.user.fullName, task, event });
        const bosses = await this.notifications.bossesOf?.(req.user.id, (event?.entity ?? task.entity ?? null) as EntityKey | null, task.organizationId);
        for (const bossId of bosses ?? []) {
          await this.notifications.notify({
            userId: bossId,
            organizationId: task.organizationId,
            actorId: req.user.id,
            type: 'task.self_assigned',
            title: text.title,
            body: text.body,
            linkUrl: taskLink(event?.id, task.id),
            entity: event?.entity ?? task.entity ?? undefined,
          });
        }
      }
      else {
        const names = others.map((p) => p.fullName).join(', ');
        const detail = others.length < people.length ? `${names} y a sí mismo` : names;
        await logTaskActivity(this.prisma, task.id, req.user.id, 'assigned', detail);
      }
    }

    return task;
  }

  @Post(':id/evidence')
  @UseInterceptors(FileInterceptor('file', MULTER_OPTIONS))
  async addEvidence(
    @Req() req: { user: AuthUser },
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { label?: string; note?: string },
  ) {
    if (!file) throw new BadRequestException('Archivo requerido');
    if (!contentMatchesExtension(file.path, file.originalname)) {
      discardUpload(file.path);
      throw new BadRequestException('El contenido del archivo no corresponde a su extensión');
    }

    const task = await this.loadTask(id);
    await this.assertCanTouch(req.user, task);
    if (task.event) assertEventNotClosed(task.event.status);
    const isAssignee = isTaskAssignee(req.user.id, task);
    const isRequester = task.createdById === req.user.id;
    if (!isAssignee && !isRequester && !isDirectionRole(req.user.roleKey)) {
      throw new ForbiddenException();
    }

    const fileUrl = `/uploads/${file.filename}`;
    const evidence = await this.prisma.taskEvidence.create({
      data: {
        taskId: id,
        fileUrl,
        label: body.label || file.originalname,
        note: body.note,
        uploadedById: req.user.id,
      },
      include: { uploadedBy: { select: { id: true, fullName: true } } },
    });

    await logTaskActivity(this.prisma, id, req.user.id, 'evidence_added', evidence.label || file.originalname, {
      fileUrl,
    });

    // Quien pidió la tarea se entera del avance; si lo subió quien la pidió, lo ven sus responsables.
    const evidenceFor = isRequester ? taskAssigneeIds(task) : [task.createdById];
    void this.notifications.notifyUsers(evidenceFor, {
      organizationId: task.organizationId,
      actorId: req.user.id,
      type: 'task.evidence',
      ...taskNotice('evidence', {
        actor: req.user.fullName,
        task,
        event: task.event,
        evidence: evidence.label || file.originalname,
      }),
      linkUrl: taskLink(task.eventId, task.id),
      entity: task.event?.entity ?? task.entity ?? undefined,
    });

    return evidence;
  }

  /**
   * Comentario: queda en el historial de la tarea y le llega a sus responsables, a
   * quien la pidió y a quien arrobaron (`[@Nombre](user:<id>)`, igual que en el chat).
   */
  @Post(':id/comments')
  async comment(@Req() req: { user: AuthUser }, @Param('id') id: string, @Body() dto: TaskCommentDto) {
    const task = await this.loadTask(id);
    await this.assertCanTouch(req.user, task);
    if (task.event) assertEventNotClosed(task.event.status);
    const body = (dto.body ?? '').replace(/\r\n?/g, '\n').trim();
    if (!body) throw new BadRequestException('Escribe un comentario');

    const wanted = [...mentionedUserIds(body, req.user.id)];
    const mentioned = wanted.length
      ? (
          await this.prisma.user.findMany({
            where: { id: { in: wanted }, active: true, organizationId: task.organizationId || tenantIdOf(req.user) },
            select: { id: true },
          })
        ).map((u) => u.id)
      : [];
    await logTaskActivity(this.prisma, id, req.user.id, 'comment', body, { mentions: mentioned });

    const note = chatPreview(body);
    const base = {
      organizationId: task.organizationId,
      actorId: req.user.id,
      linkUrl: taskLink(task.eventId, task.id),
      entity: task.event?.entity ?? task.entity ?? undefined,
    };
    await this.notifications.notifyUsers(mentioned, {
      ...base,
      type: 'task.mention',
      ...taskNotice('mention', { actor: req.user.fullName, task, event: task.event, note }),
    });
    const others = [...taskAssigneeIds(task), task.createdById].filter((uid) => !uid || !mentioned.includes(uid));
    await this.notifications.notifyUsers(others, {
      ...base,
      type: 'task.comment',
      ...taskNotice('comment', { actor: req.user.fullName, task, event: task.event, note }),
    });
    return this.fetchTask(id);
  }

  /** Entrega con evidencia — quien tiene la tarea la manda a revisión (o cierra si no hay quien apruebe). */
  @Post(':id/submit')
  async submit(
    @Req() req: { user: AuthUser },
    @Param('id') id: string,
    @Body() body: { completionNote?: string; fileUrls?: string[] },
  ) {
    const task = await this.loadTask(id);
    await this.assertCanTouch(req.user, task);
    if (task.event) assertEventNotClosed(task.event.status);
    assertCanSubmit(req.user.id, task);

    if (body.fileUrls?.length) {
      await this.prisma.taskEvidence.createMany({
        data: body.fileUrls.map((url) => ({
          taskId: id,
          fileUrl: url,
          uploadedById: req.user.id,
        })),
      });
    }

    const evidenceCount = await this.prisma.taskEvidence.count({ where: { taskId: id } });
    assertEvidencePresent(body.completionNote, body.fileUrls, evidenceCount);

    const now = new Date();
    const needsReview = taskNeedsApproval(task);
    const nextStatus: TaskStatus = needsReview ? 'PENDING_APPROVAL' : 'DONE';

    await this.prisma.taskAssignment.update({
      where: { id },
      data: {
        status: nextStatus,
        submittedAt: now,
        completionNote: body.completionNote?.trim() || null,
        rejectionNote: null,
        rejectedById: null,
        rejectedAt: null,
        ...(nextStatus === 'DONE'
          ? {
              approvedById: req.user.id,
              approvedAt: now,
            }
          : {
              approvedById: null,
              approvedAt: null,
            }),
      },
    });

    await logTaskActivity(
      this.prisma,
      id,
      req.user.id,
      needsReview ? 'submitted' : 'completed',
      body.completionNote?.trim(),
      { status: nextStatus, evidenceCount },
    );

    const updated = await this.fetchTask(id);
    const link = taskLink(updated?.eventId, id);

    if (needsReview) {
      // Si quien la pidió ya no está activo, la revisa dirección o la gerencia de la entidad.
      const requester = task.createdById
        ? await this.prisma.user.findUnique({ where: { id: task.createdById }, select: { active: true } })
        : null;
      const reviewers = requester?.active
        ? [task.createdById]
        : await this.notifications.whoCan({
            organizationId: task.organizationId,
            entity: task.event?.entity ?? task.entity ?? null,
            directionOnly: true,
            exclude: req.user.id,
          });
      await this.notifications.notifyUsers(reviewers, {
        organizationId: task.organizationId,
        actorId: req.user.id,
        type: 'task.submitted',
        ...taskNotice('submitted', { actor: req.user.fullName, task, event: updated?.event ?? task.event }),
        linkUrl: link,
        entity: task.event?.entity ?? task.entity ?? undefined,
      });
    } else if (task.createdById && task.createdById !== req.user.id) {
      await this.notifications.notify({
        userId: task.createdById,
        organizationId: task.organizationId,
        actorId: req.user.id,
        type: 'task.done',
        ...taskNotice('done', { actor: req.user.fullName, task, event: updated?.event ?? task.event }),
        linkUrl: link,
        entity: task.event?.entity ?? task.entity ?? undefined,
      });
    }

    void this.refs?.touched('task', id);
    void this.notifications.resolve?.('task', id, 'SUBMITTED');
    return updated;
  }

  @Post(':id/approve')
  async approve(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    const task = await this.loadTask(id);
    await this.assertCanTouch(req.user, task);
    assertCanReview(req.user.id, req.user.roleKey, task);
    if (task.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException('La tarea no está pendiente de aprobación');
    }

    const now = new Date();
    await this.prisma.taskAssignment.update({
      where: { id },
      data: {
        status: 'DONE',
        approvedById: req.user.id,
        approvedAt: now,
        rejectionNote: null,
        rejectedById: null,
        rejectedAt: null,
      },
    });

    await logTaskActivity(this.prisma, id, req.user.id, 'approved', undefined, { status: 'DONE' });

    const updated = await this.fetchTask(id);
    for (const userId of taskAssigneeIds(task)) {
      await this.notifications.notify({
        userId,
        organizationId: task.organizationId,
        actorId: req.user.id,
        type: 'task.approved',
        ...taskNotice('approved', { actor: req.user.fullName, task, event: task.event }),
        linkUrl: taskLink(task.eventId, task.id),
        entity: task.event?.entity ?? task.entity ?? undefined,
      });
    }

    void this.refs?.touched('task', id);
    void this.notifications.resolve?.('task', id, 'APPROVED');
    return updated;
  }

  @Post(':id/reject')
  async reject(
    @Req() req: { user: AuthUser },
    @Param('id') id: string,
    @Body() body: { note: string },
  ) {
    const note = body.note?.trim();
    if (!note) throw new BadRequestException('Indica por qué rechazas la entrega');

    const task = await this.loadTask(id);
    await this.assertCanTouch(req.user, task);
    assertCanReview(req.user.id, req.user.roleKey, task);
    if (task.status !== 'PENDING_APPROVAL') {
      throw new BadRequestException('La tarea no está pendiente de aprobación');
    }

    const now = new Date();
    await this.prisma.taskAssignment.update({
      where: { id },
      data: {
        status: 'IN_PROGRESS',
        rejectedById: req.user.id,
        rejectedAt: now,
        rejectionNote: note,
        submittedAt: null,
        completionNote: null,
        approvedById: null,
        approvedAt: null,
        seenAt: null,
      },
    });

    await logTaskActivity(this.prisma, id, req.user.id, 'rejected', note, { status: 'IN_PROGRESS' });

    const updated = await this.fetchTask(id);
    for (const userId of taskAssigneeIds(task)) {
      await this.notifications.notify({
        userId,
        organizationId: task.organizationId,
        actorId: req.user.id,
        type: 'task.rejected',
        ...taskNotice('rejected', { actor: req.user.fullName, task, event: task.event, note }),
        linkUrl: taskLink(task.eventId, task.id),
        entity: task.event?.entity ?? task.entity ?? undefined,
      });
    }

    void this.refs?.touched('task', id);
    void this.notifications.resolve?.('task', id, 'REJECTED');
    return updated;
  }

  @Patch(':id')
  async update(
    @Req() req: { user: AuthUser },
    @Param('id') id: string,
    @Body()
    body: {
      title?: string;
      module?: string;
      detail?: string;
      /** Una persona (forma de antes; «Reasignar a…» en lote). Deja la tarea solo con ella. */
      assigneeId?: string | null;
      /** Lista completa de responsables, en orden; la primera es la principal. */
      assigneeIds?: string[];
      status?: TaskStatus;
      dueAt?: string | null;
    },
  ) {
    const task = await this.loadTask(id);
    await this.assertCanTouch(req.user, task);
    if (task.event) assertEventNotClosed(task.event.status);

    const before = taskAssigneeIds(task);
    const wanted = this.requestedAssignees(body);
    const reassigned = wanted !== undefined && wanted.join('|') !== before.join('|');
    const people = reassigned
      ? await this.assertAssigneesInOrg(
          req.user,
          wanted!,
          ((task.event?.entity as EntityKey | undefined) ?? task.entity ?? null) as EntityKey | null,
        )
      : [];
    const added = people.filter((p) => !before.includes(p.id));

    if (body.status === 'DONE' && taskNeedsApproval(task) && isTaskAssignee(req.user.id, task)) {
      throw new BadRequestException(
        'Entrega la tarea con evidencia para que quien la pidió la apruebe',
      );
    }

    if (body.status === 'PENDING_APPROVAL') {
      throw new BadRequestException('Usa «Entregar tarea» con evidencia');
    }

    const reopening =
      body.status &&
      (body.status === 'OPEN' || body.status === 'IN_PROGRESS') &&
      (task.status === 'DONE' || task.status === 'PENDING_APPROVAL');

    const saved = await this.prisma.taskAssignment.update({
      where: { id },
      data: {
        title: body.title,
        module: body.module,
        detail: body.detail,
        ...(reassigned
          ? {
              assigneeId: people[0]?.id ?? null,
              coAssignees: {
                deleteMany: {},
                create: people.slice(1).map((p) => ({ userId: p.id })),
              },
            }
          : {}),
        status: body.status,
        dueAt: body.dueAt === null ? null : body.dueAt ? new Date(body.dueAt) : undefined,
        // Alguien nuevo en la tarea todavía no la ha abierto.
        ...(added.length ? { seenAt: null } : {}),
        ...(reopening
          ? {
              submittedAt: null,
              completionNote: null,
              approvedById: null,
              approvedAt: null,
              rejectedById: null,
              rejectedAt: null,
              rejectionNote: null,
            }
          : {}),
      },
      include: TASK_INCLUDE,
    });
    const updated = withAssignees(saved);

    const link = taskLink(updated.eventId, id);
    const text = (kind: TaskNoticeKind, extra: Partial<TaskNoticeInput> = {}) =>
      taskNotice(kind, { actor: req.user.fullName, task: updated, event: updated.event, ...extra });
    const base = {
      organizationId: updated.organizationId,
      actorId: req.user.id,
      linkUrl: link,
      entity: updated.event?.entity,
    };
    const addedIds = new Set(added.map((p) => p.id));
    const stayed = updated.assigneeIds.filter((uid) => !addedIds.has(uid));

    if (reassigned) {
      // Solo avisa a quien se suma: los que ya la tenían no necesitan otro aviso.
      await this.notifyAssigned(req.user, added, updated, updated.event, 'task.reassigned');
      const removed = before.filter((uid) => !updated.assigneeIds.includes(uid));
      await this.notifications.notifyUsers(removed, {
        ...base,
        linkUrl: '/tasks',
        type: 'task.unassigned',
        ...text('unassigned'),
      });
    }

    if (reopening) {
      await this.notifications.notifyUsers(stayed, {
        ...base,
        type: 'task.reopened',
        ...text('reopened'),
      });
    } else {
      const changes = taskChanges(task, body);
      if (changes.length) {
        const dueOnly = changes.length === 1 && changes[0] === 'fecha de entrega';
        await this.notifications.notifyUsers(stayed, {
          ...base,
          type: dueOnly ? 'task.due_changed' : 'task.updated',
          ...(dueOnly ? text('due_changed') : text('updated', { changes })),
        });
      }
    }

    if (reassigned) {
      await logTaskActivity(
        this.prisma,
        id,
        req.user.id,
        'reassigned',
        updated.assignees.map((p) => p.fullName).join(', ') || 'Sin asignar',
        { from: before, to: updated.assigneeIds },
      );
    }

    if (body.status && body.status !== task.status) {
      await logTaskActivity(this.prisma, id, req.user.id, 'status_changed', body.status, {
        from: task.status,
        to: body.status,
      });

      if (body.status === 'BLOCKED' && updated.createdById) {
        await this.notifications.notify({
          userId: updated.createdById,
          organizationId: updated.organizationId,
          actorId: req.user.id,
          type: 'task.blocked',
          ...text('blocked'),
          linkUrl: link,
          entity: updated.event?.entity,
        });
      }

      if (body.status === 'DONE' && !taskNeedsApproval(task) && updated.createdById && updated.createdById !== req.user.id) {
        await this.notifications.notify({
          userId: updated.createdById,
          organizationId: updated.organizationId,
          actorId: req.user.id,
          type: 'task.done',
          ...text('done'),
          linkUrl: link,
          entity: updated.event?.entity,
        });
      }

      // Si lo movió alguien que no la tiene (quien la pidió, dirección), sus responsables se enteran.
      if (!reopening && !isTaskAssignee(req.user.id, task)) {
        await this.notifications.notifyUsers(stayed, {
          ...base,
          type: 'task.status_changed',
          ...text('status_changed', { status: TASK_STATUS_LABEL[body.status] ?? body.status }),
        });
      }
    }

    void this.refs?.touched('task', id);
    return updated;
  }

  @Delete(':id')
  async remove(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    const task = await this.loadTask(id);
    await this.assertCanTouch(req.user, task);
    if (task.event) assertEventNotClosed(task.event.status);
    await logTaskActivity(this.prisma, id, req.user.id, 'deleted', task.title);
    await this.prisma.taskAssignment.delete({ where: { id } });
    await this.notifications.notifyUsers([...taskAssigneeIds(task), task.createdById], {
      organizationId: task.organizationId,
      actorId: req.user.id,
      type: 'task.deleted',
      ...taskNotice('deleted', { actor: req.user.fullName, task, event: task.event }),
      linkUrl: taskLink(task.eventId),
      entity: task.event?.entity ?? task.entity ?? undefined,
    });
    void this.refs?.touched('task', id);
    void this.notifications.resolve?.('task', id, 'DELETED');
    return { ok: true };
  }
}
