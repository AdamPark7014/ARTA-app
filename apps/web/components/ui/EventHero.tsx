'use client';

import { useRef, useState, type ReactNode } from 'react';
import { useAnchoredMenu } from '@/components/app-shell/useAnchoredMenu';
import { Pill } from './Lite';

type HeroEvent = {
  entity: string;
  status: string;
  name: string;
  startsAt?: string | null;
  endsAt?: string | null;
  schedule?: string | null;
  functions?: number | null;
  venue?: string | null;
  city?: string | null;
};

/**
 * Renglón del menú «Más». `separatorBefore` abre un grupo (lo que cierra o borra el evento va aparte);
 * `danger` va en rojo y es solo para lo que no se puede deshacer.
 */
export type HeroMenuItem = {
  label: string;
  onClick: () => void;
  danger?: boolean;
  phoneOnly?: boolean;
  separatorBefore?: boolean;
};

/** Estados que se dicen: «Activo» es lo normal y no lleva píldora. */
const STATUS: Record<string, { label: string; tone: string }> = {
  DRAFT: { label: 'Borrador', tone: 'draft' },
  CLOSED: { label: 'Cerrado', tone: 'quiet' },
  CANCELLED: { label: 'Cancelado', tone: 'quiet' },
};

function day(iso?: string | null, withYear = true) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('es-MX', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
  });
}

/** «sáb 19 sep 2026» o «jue 29 oct al lun 2 nov 2026». */
export function eventDateLabel(startsAt?: string | null, endsAt?: string | null) {
  if (!startsAt) return 'Sin fecha';
  const start = new Date(startsAt);
  const end = endsAt ? new Date(endsAt) : null;
  if (end && end.toDateString() !== start.toDateString()) {
    return `${day(startsAt, false)} al ${day(endsAt)}`;
  }
  return day(startsAt);
}

/** «Hoy», «Mañana», «En 3 días», «Hace 2 días»: cuánto falta, dicho en texto. */
function whenLabel(days: number) {
  if (days === 0) return 'Hoy';
  if (days === 1) return 'Mañana';
  if (days > 1) return `En ${days} días`;
  if (days === -1) return 'Ayer';
  return `Hace ${-days} días`;
}

function MoreIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden focusable="false">
      <circle cx="5" cy="12" r="1.6" fill="currentColor" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
      <circle cx="19" cy="12" r="1.6" fill="currentColor" />
    </svg>
  );
}

/**
 * Cabecera del evento (megapasada 9, 22-11-2026): sin mosaico, como el título de Inicio. El nombre del
 * show es lo más grande de la cabecera en todas las pestañas (Inter Tight 600, 28; 20 en teléfono, dos
 * renglones como mucho) y debajo un renglón: cuánto falta, fecha, hora y funciones. Sin etiqueta de
 * entidad (ya la dice el tema) y sin «Activo» (es lo normal): solo se marca Borrador, Cerrado o Cancelado.
 * El lugar vive en «Datos del evento» del Resumen. Lo peligroso sigue en «Más», separado y al final.
 */
export function EventHero({
  event,
  actions,
  menu,
  dense = false,
}: {
  event: HeroEvent;
  actions?: ReactNode;
  menu?: HeroMenuItem[];
  /** Dentro de un módulo: la misma cabecera; en el teléfono sus botones pasan a «Más». */
  dense?: boolean;
}) {
  const status = STATUS[event.status];
  const date = eventDateLabel(event.startsAt, event.endsAt);

  let days: number | null = null;
  if (event.startsAt) {
    const start = new Date(event.startsAt);
    start.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    days = Math.round((start.getTime() - today.getTime()) / 86400000);
  }
  const showWhen = days !== null && days >= -1 && event.status !== 'CANCELLED' && event.status !== 'CLOSED';

  return (
    <section className={`ev-head ${dense ? 'ev-head--dense' : ''}`} aria-label="Evento">
      <div className="ev-head__copy">
        <h2 className="ev-head__title ph__title">{event.name}</h2>
        <p className="ev-head__meta">
          {status ? <Pill tone={status.tone}>{status.label}</Pill> : null}
          {showWhen && days !== null ? (
            <span className={`ev-head__when ${days === 0 ? 'is-today' : ''}`}>{whenLabel(days)}</span>
          ) : null}
          <span className="ev-head__fact">{date}</span>
          {event.schedule ? <span className="ev-head__fact">{event.schedule}</span> : null}
          {event.functions && event.functions > 1 ? (
            <span className="ev-head__fact">{event.functions} funciones</span>
          ) : null}
        </p>
      </div>

      {actions || menu?.length ? (
        <div className="ev-head__actions">
          {actions}
          {menu?.length ? <HeroMenu items={menu} /> : null}
        </div>
      ) : null}
    </section>
  );
}

/**
 * «Más»: sigue siendo un <details> (lo buscan otras pantallas y pruebas), pero se porta como los menús de
 * la barra: al abrir el foco entra al primer renglón, las flechas se mueven, Esc cierra y devuelve el foco,
 * y tocar fuera o salir con Tab lo cierra (formularios-19, accesibilidad-20). En el teléfono es hoja desde
 * abajo con renglones de 52 px (telefono-41).
 */
function HeroMenu({ items }: { items: HeroMenuItem[] }) {
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const setMenuOpen = (next: boolean) => {
    if (details.current) details.current.open = next;
    setOpen(next);
  };
  const onMenuKeyDown = useAnchoredMenu({ open, setOpen: setMenuOpen, wrap: details, button: summary, menu: menuRef });

  return (
    <details
      ref={details}
      className={`ev-more${items.every((m) => m.phoneOnly) ? ' ev-more--phone' : ''}`}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary ref={summary} className="ev-more__btn" aria-label="Más acciones" aria-haspopup="menu" aria-expanded={open}>
        <MoreIcon />
      </summary>
      <div ref={menuRef} className="ev-more__menu" role="menu" aria-label="Acciones del evento" onKeyDown={onMenuKeyDown}>
        <p className="ev-more__title" aria-hidden>
          Acciones del evento
        </p>
        {items.map((m, i) => (
          <div key={m.label} className="ev-more__group" role="none">
            {m.separatorBefore && i > 0 ? <div className="ev-more__sep" role="separator" /> : null}
            <button
              type="button"
              role="menuitem"
              className={[m.danger ? 'is-danger' : '', m.phoneOnly ? 'ev-more__phone' : ''].filter(Boolean).join(' ')}
              onClick={() => {
                setMenuOpen(false);
                m.onClick();
              }}
            >
              {m.label}
            </button>
          </div>
        ))}
      </div>
    </details>
  );
}
