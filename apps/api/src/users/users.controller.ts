import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  Optional,
} from '@nestjs/common';
import { IsArray, IsEmail, IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { NotificationsService } from '../notifications/notifications.service';
import * as bcrypt from 'bcryptjs';
import { EntityKey } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import {
  ASSIGNABLE_PERMISSIONS,
  ALL_ROLES,
  hasPermission,
  PERMISSION_LABELS,
  PERMISSIONS,
  ROLE_DEFAULT_ENTITIES,
  ROLE_HINTS,
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  type RoleKey,
} from '../common/rbac/roles';
import { assertSameTenant, tenantIdOf } from '../common/tenant';
import { entityScope, userEntities } from '../common/entity-scope';
import { assertUserSeatAvailable } from '../common/plan-limits';

export class CreateUserDto {
  @IsEmail() email!: string;
  @IsString() fullName!: string;
  @IsOptional() @IsString() title?: string;
  @IsString() roleKey!: string;
  /**
   * Entidades que opera (Arta, Auditorio). Sin decorador, el `ValidationPipe` global (`whitelist: true`)
   * lo quitaba del cuerpo y el alta caía siempre a las entidades por omisión del rol.
   */
  @IsOptional() @IsArray() @IsIn(Object.values(EntityKey), { each: true }) entities?: EntityKey[];
  @IsString() @MinLength(6) password!: string;
  @IsOptional() @IsArray() permissions?: string[];
}

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(
    private prisma: PrismaService,
    @Optional() private notifications?: NotificationsService,
  ) {}

  /** Aviso a la persona cuyo acceso cambió. Nunca lanza. */
  private tellUser(
    actor: { id: string; fullName?: string },
    userId: string,
    organizationId: string | null | undefined,
    type: string,
    title: string,
    body: string,
  ) {
    void this.notifications?.notify({
      userId,
      organizationId,
      actorId: actor.id,
      type,
      title: title.replace('{who}', actor.fullName || 'Dirección'),
      body,
      linkUrl: '/dashboard',
    });
  }

  private canManageUsers(user: { roleKey: string; permissions?: string[] }) {
    return hasPermission(user.roleKey as RoleKey, user.permissions || [], PERMISSIONS.USERS_MANAGE);
  }

  /** Editar, cambiar de rol o dar de baja a alguien que ya existe: solo dirección general. */
  private assertUsersManage(user: { roleKey: string; permissions?: string[] }) {
    if (!this.canManageUsers(user)) {
      throw new ForbiddenException('Solo Arturo y José Luis (dirección) gestionan usuarios');
    }
  }

  /** Ver el equipo y dar de alta gente nueva: dirección general y adjunta (11-10-2026). */
  private assertUsersCreate(user: { roleKey: string; permissions?: string[] }) {
    if (
      !this.canManageUsers(user) &&
      !hasPermission(user.roleKey as RoleKey, user.permissions || [], PERMISSIONS.USERS_CREATE)
    ) {
      throw new ForbiddenException('No puedes dar de alta usuarios');
    }
  }

  /**
   * Quien solo da de alta no reparte dirección general ni plataforma, ni entidades que él no tiene.
   */
  private assertCreateScope(
    actor: { roleKey: string; permissions?: string[]; entities?: string[] | null },
    roleKey: string,
    entities: string[],
  ) {
    if (this.canManageUsers(actor)) return;
    if (roleKey === 'dir_general' || roleKey === 'super_admin') {
      throw new ForbiddenException('Solo dirección general da ese rol');
    }
    const mine = userEntities(actor);
    const outside = entities.filter((e) => !mine.includes(e as EntityKey));
    if (outside.length) {
      throw new ForbiddenException('Solo puedes dar acceso a tus entidades (Arta o Auditorio)');
    }
  }

  private assertAssignableRole(actorRole: string, roleKey: string) {
    if (!ALL_ROLES.includes(roleKey as RoleKey)) {
      throw new ForbiddenException('Rol inválido');
    }
    if (roleKey === 'super_admin' && actorRole !== 'super_admin') {
      throw new ForbiddenException('Solo super_admin puede otorgar ese rol');
    }
  }

  /**
   * Directorio para asignar tareas (cualquier autenticado).
   *
   * Junta 2026-08-28: se asignan tareas «entre todos los integrantes de la
   * organización», así que aquí NO se filtra por entidad — un logístico de
   * Arta puede pedirle apoyo a alguien que solo opera el Auditorio.
   */
  @Get('directory')
  async directory(
    @Req() req: { user: { entities: string[]; roleKey: string; organizationId?: string | null } },
    @Query('entity') entity?: string,
  ) {
    const people = await this.prisma.user.findMany({
      where: {
        active: true,
        organizationId: tenantIdOf(req.user),
      },
      select: { id: true, fullName: true, email: true, title: true, roleKey: true, entities: true },
      orderBy: { fullName: 'asc' },
    });
    // 11-10-2026: con `?entity=`, solo quien puede trabajar en esa entidad (a quién se le asigna una tarea).
    if (!entity) return people;
    const [only] = entityScope(req.user, entity);
    return people.filter((p) => userEntities(p).includes(only));
  }

  @Get()
  async list(
    @Req()
    req: {
      user: { id: string; roleKey: string; permissions: string[]; organizationId?: string | null };
    },
  ) {
    this.assertUsersCreate(req.user);
    const users = await this.prisma.user.findMany({
      where: { organizationId: tenantIdOf(req.user) },
      select: {
        id: true,
        email: true,
        fullName: true,
        title: true,
        roleKey: true,
        entities: true,
        permissions: true,
        active: true,
        lastLoginAt: true,
        organizationId: true,
      },
      orderBy: { fullName: 'asc' },
    });
    return users.map((u) => ({
      ...u,
      roleLabel: ROLE_LABELS[u.roleKey as RoleKey] ?? u.roleKey,
    }));
  }

  @Post()
  async create(
    @Req() req: { user: { id: string; roleKey: string; permissions: string[]; entities?: string[] } },
    @Body() dto: CreateUserDto,
  ) {
    this.assertUsersCreate(req.user);
    this.assertAssignableRole(req.user.roleKey, dto.roleKey);
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const actor = await this.prisma.user.findUnique({
      where: { id: req.user.id },
      select: { organizationId: true },
    });
    const orgId = actor?.organizationId || 'org_arta_internal';
    const allowed = new Set(ASSIGNABLE_PERMISSIONS as string[]);
    const permissions = (dto.permissions || []).filter((p) => allowed.has(p));
    const email = dto.email.toLowerCase().trim();
    const entities =
      dto.entities?.length
        ? dto.entities
        : this.canManageUsers(req.user)
          ? ROLE_DEFAULT_ENTITIES[dto.roleKey as RoleKey] || (['ARTA'] as EntityKey[])
          : (userEntities(req.user) as EntityKey[]);
    this.assertCreateScope(req.user, dto.roleKey, entities);

    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, active: true, organizationId: true },
    });
    if (existing) {
      if (existing.organizationId && existing.organizationId !== orgId) {
        throw new ConflictException('Ese email pertenece a otra organización');
      }
      if (existing.active) {
        throw new ConflictException('Ya existe un usuario activo con ese email');
      }
      // Reactivar es tocar a alguien que ya existe: solo dirección general.
      if (!this.canManageUsers(req.user)) {
        throw new ForbiddenException('Ese correo es de alguien dado de baja; pídele a dirección general que lo reactive');
      }
      // Reactivar baja anterior con los datos nuevos
      const revived = await this.prisma.user.update({
        where: { id: existing.id },
        data: {
          fullName: dto.fullName,
          title: dto.title,
          roleKey: dto.roleKey,
          entities,
          permissions,
          passwordHash,
          active: true,
          failedLoginCount: 0,
          lockedUntil: null,
          organizationId: orgId,
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          title: true,
          roleKey: true,
          entities: true,
          permissions: true,
          active: true,
          organizationId: true,
        },
      });
      await this.prisma.orgMembership.upsert({
        where: { organizationId_userId: { organizationId: orgId, userId: existing.id } },
        create: { organizationId: orgId, userId: existing.id, roleKey: dto.roleKey },
        update: { roleKey: dto.roleKey },
      });
      await this.prisma.userSession.updateMany({
        where: { userId: existing.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      this.tellUser(
        req.user,
        existing.id,
        orgId,
        'user.welcome',
        '{who} reactivó tu acceso a ARTA',
        `Tu rol: ${ROLE_LABELS[dto.roleKey as RoleKey] ?? dto.roleKey}`,
      );
      return {
        ...revived,
        roleLabel: ROLE_LABELS[revived.roleKey as RoleKey] ?? revived.roleKey,
        reactivated: true,
      };
    }

    await assertUserSeatAvailable(this.prisma, orgId);
    const created = await this.prisma.user.create({
      data: {
        email,
        fullName: dto.fullName,
        title: dto.title,
        roleKey: dto.roleKey,
        entities,
        permissions,
        passwordHash,
        active: true,
        organizationId: orgId,
        memberships: {
          create: { organizationId: orgId, roleKey: dto.roleKey },
        },
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        title: true,
        roleKey: true,
        entities: true,
        permissions: true,
        active: true,
        organizationId: true,
      },
    });
    // Queda en su campana para cuando entre por primera vez.
    this.tellUser(
      req.user,
      created.id,
      orgId,
      'user.welcome',
      '{who} te dio acceso a ARTA',
      `Tu rol: ${ROLE_LABELS[created.roleKey as RoleKey] ?? created.roleKey}`,
    );
    return {
      ...created,
      roleLabel: ROLE_LABELS[created.roleKey as RoleKey] ?? created.roleKey,
      reactivated: false,
    };
  }

  @Get('roles')
  roles(@Req() req: { user: { roleKey: string; permissions: string[] } }) {
    this.assertUsersCreate(req.user);
    const manage = this.canManageUsers(req.user);
    const keys =
      req.user.roleKey === 'super_admin'
        ? ALL_ROLES
        : ALL_ROLES.filter((r) => r !== 'super_admin' && (manage || r !== 'dir_general'));
    return keys.map((r) => ({
      key: r,
      label: ROLE_LABELS[r],
      hint: ROLE_HINTS[r],
      defaultEntities: ROLE_DEFAULT_ENTITIES[r],
      permissions: ROLE_PERMISSIONS[r] || [],
    }));
  }

  @Get('permissions/catalog')
  permissionsCatalog(@Req() req: { user: { roleKey: string; permissions: string[] } }) {
    this.assertUsersCreate(req.user);
    return ASSIGNABLE_PERMISSIONS.map((key) => ({
      key,
      label: PERMISSION_LABELS[key] || key,
    }));
  }

  @Patch(':id')
  async update(
    @Req()
    req: {
      user: { id: string; roleKey: string; permissions: string[]; organizationId?: string | null };
    },
    @Param('id') id: string,
    @Body()
    body: {
      email?: string;
      fullName?: string;
      title?: string;
      roleKey?: string;
      entities?: EntityKey[];
      active?: boolean;
      password?: string;
      permissions?: string[];
      /** Limpia bloqueo por intentos fallidos de login */
      unlock?: boolean;
    },
  ) {
    this.assertUsersManage(req.user);
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { organizationId: true, roleKey: true, email: true, entities: true, permissions: true },
    });
    if (!target) throw new NotFoundException('Usuario no encontrado');
    assertSameTenant(req.user, target.organizationId);
    if (body.roleKey) this.assertAssignableRole(req.user.roleKey, body.roleKey);
    if (
      target.roleKey === 'super_admin' &&
      req.user.roleKey !== 'super_admin' &&
      (body.roleKey || body.active === false || body.permissions)
    ) {
      throw new ForbiddenException('No puedes modificar un super_admin');
    }

    const data: Record<string, unknown> = {
      fullName: body.fullName,
      title: body.title,
      roleKey: body.roleKey,
      entities: body.entities,
      active: body.active,
    };
    if (body.email?.trim()) {
      const nextEmail = body.email.trim().toLowerCase();
      if (nextEmail !== target.email) {
        const clash = await this.prisma.user.findUnique({
          where: { email: nextEmail },
          select: { id: true },
        });
        if (clash) throw new BadRequestException('Ese email ya está en uso');
      }
      data.email = nextEmail;
    }
    if (body.permissions) {
      const allowed = new Set(ASSIGNABLE_PERMISSIONS as string[]);
      data.permissions = body.permissions.filter((p) => allowed.has(p));
    }
    if (body.password && body.password.length >= 6) {
      data.passwordHash = await bcrypt.hash(body.password, 12);
    }
    if (body.unlock || body.active === true) {
      data.failedLoginCount = 0;
      data.lockedUntil = null;
    }
    const updated = await this.prisma.user.update({
      where: { id },
      data,
      select: {
        id: true,
        email: true,
        fullName: true,
        title: true,
        roleKey: true,
        entities: true,
        permissions: true,
        active: true,
      },
    });
    if (body.roleKey && target.organizationId) {
      await this.prisma.orgMembership.updateMany({
        where: { userId: id, organizationId: target.organizationId },
        data: { roleKey: body.roleKey },
      });
    }
    if (body.password || body.active === false) {
      await this.prisma.userSession.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    const label = ROLE_LABELS[updated.roleKey as RoleKey] ?? updated.roleKey;
    const sameList = (a: string[] = [], b: string[] = []) => [...a].sort().join('|') === [...b].sort().join('|');
    if (body.roleKey && body.roleKey !== target.roleKey) {
      this.tellUser(req.user, id, target.organizationId, 'user.role_changed', '{who} cambió tu rol', `Ahora eres ${label}`);
    } else if (
      (body.entities && !sameList(body.entities, target.entities)) ||
      (body.permissions && !sameList(updated.permissions, target.permissions))
    ) {
      this.tellUser(req.user, id, target.organizationId, 'user.access_changed', '{who} cambió tus accesos', label);
    }
    if (body.password && body.password.length >= 6 && id !== req.user.id) {
      this.tellUser(
        req.user,
        id,
        target.organizationId,
        'user.password_reset',
        '{who} restableció tu contraseña',
        'Vuelve a iniciar sesión con la contraseña nueva',
      );
    }
    return { ...updated, roleLabel: label };
  }

  /**
   * Eliminar acceso: desactiva + cierra sesiones.
   * Conserva el row (historial de auditoría / tareas).
   */
  @Delete(':id')
  async remove(
    @Req()
    req: {
      user: { id: string; roleKey: string; permissions: string[]; organizationId?: string | null };
    },
    @Param('id') id: string,
  ) {
    this.assertUsersManage(req.user);
    if (id === req.user.id) {
      throw new ForbiddenException('No puedes eliminarte a ti mismo');
    }
    const target = await this.prisma.user.findUnique({
      where: { id },
      select: { organizationId: true, roleKey: true, fullName: true },
    });
    if (!target) throw new NotFoundException('Usuario no encontrado');
    assertSameTenant(req.user, target.organizationId);
    if (target.roleKey === 'super_admin' && req.user.roleKey !== 'super_admin') {
      throw new ForbiddenException('No puedes eliminar un super_admin');
    }
    await this.prisma.user.update({
      where: { id },
      data: { active: false },
    });
    await this.prisma.userSession.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.prisma.auditLog.create({
      data: {
        userId: req.user.id,
        action: 'user.deactivate',
        resource: 'User',
        resourceId: id,
        metaJson: { fullName: target.fullName },
      },
    });
    this.tellUser(
      req.user,
      id,
      target.organizationId,
      'user.deactivated',
      '{who} desactivó tu acceso a ARTA',
      'Si es un error, habla con dirección',
    );
    return { ok: true, id, active: false };
  }

  /**
   * Perfil de una persona (Adam, 04-12-2026: «me meto al perfil del CEO… no te dice nada del perfil»).
   * Cualquiera de la organización lo ve: puesto, entidades y cuánto trabajo trae. Correo y teléfono para escribirle o
   * llamarle. El monto que autorizó solo lo ve quien puede ver órdenes de compra; la lista de pendientes, solo la persona
   * misma y dirección (`users.manage`).
   */
  @Get(':id/profile')
  async profile(
    @Req() req: { user: { id: string; roleKey: string; permissions?: string[]; organizationId?: string | null } },
    @Param('id') id: string,
  ) {
    const person = await this.prisma.user.findFirst({
      where: { id, organizationId: tenantIdOf(req.user) },
      select: {
        id: true,
        fullName: true,
        title: true,
        email: true,
        phone: true,
        roleKey: true,
        entities: true,
        active: true,
        createdAt: true,
      },
    });
    if (!person) throw new NotFoundException('No encontramos a esa persona');
    const can = (p: string) => hasPermission(req.user.roleKey as RoleKey, req.user.permissions || [], p as never);
    const self = req.user.id === id;
    const seesPending = self || can(PERMISSIONS.USERS_MANAGE);
    const seesMoney = can(PERMISSIONS.PO_VIEW) || can(PERMISSIONS.PO_AUTHORIZE) || can(PERMISSIONS.FINANZAS_VIEW);
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const since30 = new Date(now.getTime() - 30 * 86400000);
    const openWhere = { assigneeId: id, status: { not: 'DONE' as const } };
    const [openTasks, overdueTasks, doneTasks, authorized, pending] = await Promise.all([
      this.prisma.taskAssignment.count({ where: openWhere }),
      this.prisma.taskAssignment.count({ where: { ...openWhere, dueAt: { lt: now } } }),
      this.prisma.taskAssignment.count({ where: { assigneeId: id, status: 'DONE', updatedAt: { gte: since30 } } }),
      this.prisma.purchaseOrder.aggregate({
        where: { authorizedById: id, authorizedAt: { gte: monthStart } },
        _count: { _all: true },
        _sum: { amount: true },
      }),
      seesPending
        ? this.prisma.taskAssignment.findMany({
            where: openWhere,
            orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
            take: 5,
            select: { id: true, title: true, status: true, dueAt: true, event: { select: { id: true, name: true } } },
          })
        : Promise.resolve(null),
    ]);
    return {
      ...person,
      roleLabel: ROLE_LABELS[person.roleKey as RoleKey] ?? person.roleKey,
      stats: {
        openTasks,
        overdueTasks,
        doneTasks30: doneTasks,
        authorizedThisMonth: authorized._count._all,
        authorizedAmountThisMonth: seesMoney ? Number(authorized._sum.amount ?? 0) : null,
      },
      pending,
    };
  }

  @Get('me/summary')
  async mySummary(@Req() req: { user: { id: string } }) {
    return this.prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        email: true,
        fullName: true,
        title: true,
        roleKey: true,
        entities: true,
        permissions: true,
      },
    });
  }
}
