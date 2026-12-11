'use client';

import { useEffect, useRef, useState } from 'react';
import type { Tab } from './event-detail.types';
import { preloadTab } from './lazy-panels';
import { TAB_LABELS } from './useEventTab';

type ModuleTab = {
  key: Tab;
  label: string;
  count: number;
};

type Props = {
  tab: Tab;
  modules: readonly ModuleTab[];
  onSelect: (tab: Tab) => void;
};

/**
 * Megapasada 9 (22-11-2026): una sola familia de navegación en los dos anchos. Grupos en píldora (la
 * activa en tinta, como la barra de arriba) y, a su lado en escritorio o debajo en el teléfono, los
 * módulos del grupo en segmentado. Nada de subrayados en un ancho y píldoras en otro.
 *
 * Las 11 pestañas al mismo nivel no decían por dónde empezar (recorrido 11-11-2026). Maqueta aprobada
 * por Adam: Resumen y tres grupos; el grupo abierto enseña sus módulos en una segunda tira. Un grupo con
 * un solo módulo visible para este usuario se queda con el nombre del módulo y sin segunda tira.
 *
 * Regla del número de cada pestaña (critica-2-46): es el total del módulo, el mismo que dice «Todas» dentro
 * (Corrida: archivos de corrida; Órdenes de compra: todas las órdenes del evento; Convenios: convenios más
 * patrocinadores; Adendum: órdenes pagadas por adendum; Formatos, Documentos y Boletera: los que hay). La
 * única excepción es Tareas, que cuenta las abiertas, como su lista por omisión. Lo que espera a alguien no
 * va en el número: lo dice el segmento «Por autorizar» del módulo y el Resumen.
 */
export const TAB_GROUPS: ReadonlyArray<{ key: string; label: string; tabs: readonly Tab[] }> = [
  // Minuta del 09-12-2026 (Christian): cinco secciones al mismo nivel y sin pantallas anidadas: Resumen,
  // Checklist (antes Producción: junta todos los formatos), Campaña publicitaria, Órdenes de compra (antes
  // Dinero) y Adendums (antes Venta). Cada grupo lleva un solo módulo, así que no hay segunda tira.
  { key: 'checklist', label: 'Checklist', tabs: ['checklists'] },
  { key: 'campana', label: 'Campaña publicitaria', tabs: ['campaign'] },
  { key: 'ordenes', label: 'Órdenes de compra', tabs: ['ocs'] },
  { key: 'adendums', label: 'Adendums', tabs: ['adendum'] },
];

export function groupModules(modules: readonly ModuleTab[]) {
  return TAB_GROUPS.map((g) => ({
    ...g,
    modules: modules.filter((m) => g.tabs.includes(m.key)),
  })).filter((g) => g.modules.length);
}

export function EventTabBar({ tab, modules, onSelect }: Props) {
  const groups = groupModules(modules);
  const active = groups.find((g) => g.tabs.includes(tab));
  // Con la tira desbordada (teléfono), la pestaña activa siempre a la vista, en las dos tiras
  // (critica-2-04, telefono-14). Y el borde que sigue se desvanece para decir que hay más.
  const navRef = useRef<HTMLElement>(null);
  const subRef = useRef<HTMLElement>(null);
  useEffect(() => {
    for (const nav of [navRef.current, subRef.current]) {
      const el = nav?.querySelector<HTMLElement>('.is-active');
      if (!nav || !el) continue;
      const left = el.offsetLeft - nav.offsetLeft;
      if (left < nav.scrollLeft + 24) nav.scrollLeft = Math.max(0, left - 24);
      else if (left + el.offsetWidth > nav.scrollLeft + nav.clientWidth - 24)
        nav.scrollLeft = left + el.offsetWidth - nav.clientWidth + 24;
    }
  }, [tab, active?.key]);
  useEffect(() => {
    const navs = [navRef.current, subRef.current].filter(Boolean) as HTMLElement[];
    const mark = () =>
      navs.forEach((nav) => {
        const more = nav.scrollWidth - nav.clientWidth - nav.scrollLeft > 4;
        nav.classList.toggle('has-more', more);
        nav.classList.toggle('has-less', nav.scrollLeft > 4);
      });
    mark();
    navs.forEach((nav) => nav.addEventListener('scroll', mark, { passive: true }));
    window.addEventListener('resize', mark);
    return () => {
      navs.forEach((nav) => nav.removeEventListener('scroll', mark));
      window.removeEventListener('resize', mark);
    };
  }, [tab, active?.key, modules.length]);

  // Al bajar, las pestañas se quedan pegadas bajo la barra superior (que ya lleva
  // el nombre del evento): la barra condensada es esa pareja. `is-stuck` le da la
  // línea y la sombra que la barra superior suelta mientras tanto.
  const barRef = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = barRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) || 58;
    // Pegada, su borde de arriba queda justo en la barra superior: ya no cabe entera
    // en la ventana recortada 1 px por debajo de esa barra.
    const io = new IntersectionObserver(
      ([entry]) => setStuck(entry.intersectionRatio < 1 && entry.boundingClientRect.top <= top + 1),
      { rootMargin: `-${top + 1}px 0px 0px 0px`, threshold: [1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    if (stuck) root.setAttribute('data-tabs-stuck', '');
    else root.removeAttribute('data-tabs-stuck');
    return () => root.removeAttribute('data-tabs-stuck');
  }, [stuck]);

  const subId = active ? `ev-subtabs-${active.key}` : undefined;

  return (
    <div ref={barRef} className={`event-tabs${stuck ? ' is-stuck' : ''}`}>
      <nav className="tab-bar event-tabs__desktop" aria-label="Secciones del evento" ref={navRef}>
        <button
          className={`tab-bar__btn ${tab === 'overview' ? 'is-active' : ''}`}
          type="button"
          aria-current={tab === 'overview' ? 'page' : undefined}
          onClick={() => onSelect('overview')}
        >
          {TAB_LABELS.overview}
        </button>
        {groups.map((g) => {
          const single = g.modules.length === 1 ? g.modules[0] : null;
          const count = single ? single.count : 0;
          const isActive = active?.key === g.key;
          // El código del grupo se pide al pasar o enfocar, no hasta el clic (rendimiento-32).
          const preload = () => preloadTab(...g.modules.map((m) => m.key));
          return (
            <button
              key={g.key}
              className={`tab-bar__btn ${isActive ? 'is-active' : ''}`}
              type="button"
              aria-current={isActive ? (single ? 'page' : 'true') : undefined}
              aria-expanded={single ? undefined : isActive}
              aria-controls={!single && isActive ? subId : undefined}
              onPointerEnter={preload}
              onFocus={preload}
              onClick={() => onSelect(isActive ? tab : g.modules[0].key)}
            >
              {single ? single.label : g.label}
              {count ? <span className="tab-bar__count">{count}</span> : null}
            </button>
          );
        })}
      </nav>
      {active && active.modules.length > 1 ? (
        <nav className="event-subtabs" id={subId} aria-label={`Módulos de ${active.label}`} ref={subRef}>
          {active.modules.map((m) => (
            <button
              key={m.key}
              className={`event-subtabs__btn ${tab === m.key ? 'is-active' : ''}`}
              type="button"
              aria-current={tab === m.key ? 'page' : undefined}
              onPointerEnter={() => preloadTab(m.key)}
              onClick={() => onSelect(m.key)}
            >
              {m.label}
              {m.count ? <span className="event-subtabs__count">{m.count}</span> : null}
            </button>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
