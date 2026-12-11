import { directionReceives, isQuietDirectionRole } from './direction-filter';

describe('avisos a dirección general (minuta 09-12-2026)', () => {
  it('le llegan las OC por autorizar y lo que es directo a él', () => {
    for (const t of ['po.requested', 'po.updated', 'advance.requested', 'chat.mention', 'chat.added', 'task.assigned']) {
      expect(directionReceives(t)).toBe(true);
    }
  });
  it('no le llegan recordatorios de formatos ni avisos de rutina', () => {
    for (const t of ['checklist.submitted', 'checklist.signature_needed', 'task.overdue', 'po.paid', 'digest.daily', 'event.risk']) {
      expect(directionReceives(t)).toBe(false);
    }
  });
  it('solo aplica a dirección general', () => {
    expect(isQuietDirectionRole('dir_general')).toBe(true);
    expect(isQuietDirectionRole('dir_adjunta')).toBe(false);
    expect(isQuietDirectionRole('compras')).toBe(false);
  });
});
