import { pickPosters } from './event-poster';

describe('arte del evento para la cartelera', () => {
  const at = (s: string) => new Date(s);
  it('el «Arte del evento» gana; si no, la imagen más reciente del formato', () => {
    const m = pickPosters([
      { eventId: 'a', url: '/u/fb.jpg', module: null, createdAt: at('2026-12-10') },
      { eventId: 'a', url: '/u/poster.jpg', module: 'poster', createdAt: at('2026-12-01') },
      { eventId: 'b', url: '/u/ig-viejo.jpg', module: null, createdAt: at('2026-11-01') },
      { eventId: 'b', url: '/u/ig.jpg', module: null, createdAt: at('2026-12-01') },
    ]);
    expect(m.get('a')).toBe('/u/poster.jpg');
    expect(m.get('b')).toBe('/u/ig.jpg');
    expect(m.has('c')).toBe(false);
  });
});
