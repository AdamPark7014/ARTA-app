import { useEffect } from 'react';

/**
 * Deja quieta la página de atrás mientras un menú o una hoja la cubre (como las hojas de iOS):
 * el cuerpo se fija en su sitio y al cerrar vuelve al mismo punto. `overflow: hidden` no basta,
 * porque el desplazamiento programado y el rebote de Safari siguen moviendo la página.
 */
export function useScrollLock(active: boolean, query = '(max-width: 768px)') {
  useEffect(() => {
    if (!active || !window.matchMedia(query).matches) return;
    const y = window.scrollY;
    const body = document.body.style;
    const prev = { position: body.position, top: body.top, left: body.left, right: body.right };
    Object.assign(body, { position: 'fixed', top: `-${y}px`, left: '0', right: '0' });
    return () => {
      Object.assign(body, prev);
      window.scrollTo(0, y);
    };
  }, [active, query]);
}
