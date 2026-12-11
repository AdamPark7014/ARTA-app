import { resolvedTypes } from './notification-resolve';

describe('avisos que se quitan solos', () => {
  it('OC autorizada quita el «por autorizar», pagada quita también el «por pagar»', () => {
    expect(resolvedTypes('po', 'AUTHORIZED')).toContain('po.requested');
    expect(resolvedTypes('po', 'AUTHORIZED')).not.toContain('po.to_pay');
    expect(resolvedTypes('po', 'PAID')).toEqual(expect.arrayContaining(['po.requested', 'po.to_pay', 'po.to_transfer']));
    expect(resolvedTypes('po', 'REJECTED')).toContain('po.requested');
    expect(resolvedTypes('po', 'PENDING_AUTH')).toEqual([]);
  });

  it('tarea entregada quita «te asignó» y «vencida»; aprobada quita también «por revisar»', () => {
    expect(resolvedTypes('task', 'SUBMITTED')).toEqual(expect.arrayContaining(['task.assigned', 'task.overdue']));
    expect(resolvedTypes('task', 'SUBMITTED')).not.toContain('task.submitted');
    expect(resolvedTypes('task', 'APPROVED')).toContain('task.submitted');
    expect(resolvedTypes('task', 'REJECTED')).toEqual(['task.submitted']);
  });

  it('anticipo autorizado quita la solicitud; pagado quita también el «por pagar»', () => {
    expect(resolvedTypes('advance', 'APPROVED')).toEqual(['advance.requested']);
    expect(resolvedTypes('advance', 'PAID')).toEqual(['advance.requested', 'advance.to_pay']);
  });
});

import { bossRolesFor } from '../common/rbac/roles';
import { bossTaskNotice } from './notification-text';

describe('jerarquía por rol (11-12-2026)', () => {
  it('Chacho y Arturo no tienen jefe; la dirección adjunta y el Auditorio reportan a ellos', () => {
    expect(bossRolesFor('dir_general', 'ARTA')).toEqual([]);
    expect(bossRolesFor('dir_adjunta', 'ARTA')).toEqual(['dir_general']);
    expect(bossRolesFor('dir_auditorio', 'EXPLANADA')).toEqual(['dir_general']);
  });

  it('los demás reportan a la dirección de su entidad', () => {
    expect(bossRolesFor('produccion', 'ARTA')).toEqual(['dir_adjunta', 'gerente_arta']);
    expect(bossRolesFor('produccion', 'EXPLANADA')).toEqual(['dir_auditorio']);
  });

  it('el aviso al jefe dice quién y qué', () => {
    expect(bossTaskNotice('self_assigned', { person: 'Williams Pérez', task: { title: 'Traslado a oficina' } }).title).toMatch(
      /se autoasignó: Traslado a oficina$/,
    );
    expect(bossTaskNotice('overdue', { person: 'Williams Pérez', task: { title: 'Montar' } }).title).toMatch(/tiene vencida: Montar$/);
  });
});

it('vencida al jefe se quita al entregar', () => {
  expect(resolvedTypes('task', 'SUBMITTED')).toContain('task.team_overdue');
});
