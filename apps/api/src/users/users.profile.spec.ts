import { NotFoundException } from '@nestjs/common';
import { UsersController } from './users.controller';

/**
 * Perfil de una persona (Adam, 04-12-2026). Lo ve toda la organización; el monto autorizado solo quien ve órdenes de
 * compra y la lista de pendientes solo la persona misma o quien administra usuarios. Nunca cruza de organización.
 */
describe('UsersController · perfil', () => {
  const arturo = {
    id: 'u-arturo',
    fullName: 'Arturo Taja',
    title: 'Director general',
    email: 'arturo@arta.mx',
    phone: '2220000000',
    roleKey: 'dir_general',
    entities: ['ARTA', 'EXPLANADA'],
    active: true,
    createdAt: new Date('2019-01-01'),
  };

  function make() {
    const prisma = {
      user: { findFirst: jest.fn().mockResolvedValue(arturo) },
      taskAssignment: {
        count: jest.fn().mockResolvedValueOnce(5).mockResolvedValueOnce(2).mockResolvedValueOnce(9),
        findMany: jest.fn().mockResolvedValue([{ id: 't1', title: 'Firmar convenio', status: 'OPEN', dueAt: null, event: null }]),
      },
      purchaseOrder: {
        aggregate: jest.fn().mockResolvedValue({ _count: { _all: 3 }, _sum: { amount: 150428.5 } }),
      },
    };
    return { prisma, ctrl: new UsersController(prisma as never) };
  }

  it('dirección ve cifras, monto y pendientes', async () => {
    const { prisma, ctrl } = make();
    const out = await ctrl.profile({ user: { id: 'u-ana', roleKey: 'dir_general', organizationId: 'org-1' } }, 'u-arturo');
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'u-arturo', organizationId: 'org-1' } }),
    );
    expect(out.stats).toEqual({
      openTasks: 5,
      overdueTasks: 2,
      doneTasks30: 9,
      authorizedThisMonth: 3,
      authorizedAmountThisMonth: 150428.5,
    });
    expect(out.pending).toHaveLength(1);
    expect(out.roleLabel).toBeTruthy();
  });

  it('alguien sin permisos de dinero ni de usuarios no ve el monto ni los pendientes de otro', async () => {
    const { prisma, ctrl } = make();
    const out = await ctrl.profile({ user: { id: 'u-iliana', roleKey: 'catering', organizationId: 'org-1' } }, 'u-arturo');
    expect(out.stats.authorizedAmountThisMonth).toBeNull();
    expect(out.pending).toBeNull();
    expect(prisma.taskAssignment.findMany).not.toHaveBeenCalled();
  });

  it('cada quien ve sus propios pendientes', async () => {
    const { ctrl } = make();
    const out = await ctrl.profile({ user: { id: 'u-arturo', roleKey: 'catering', organizationId: 'org-1' } }, 'u-arturo');
    expect(out.pending).toHaveLength(1);
  });

  it('otra organización o alguien que no existe: 404', async () => {
    const { prisma, ctrl } = make();
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(
      ctrl.profile({ user: { id: 'u-x', roleKey: 'dir_general', organizationId: 'org-2' } }, 'u-arturo'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
