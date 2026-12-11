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
