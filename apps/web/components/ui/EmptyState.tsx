'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { EmptyLite } from './Lite';

type Props = {
  title: string;
  description?: string;
  /** Ya no se pintan (el vacío dice una frase y la acción); se aceptan para no romper a quien los pasa. */
  steps?: string[];
  actionHref?: string;
  actionLabel?: string;
  children?: ReactNode;
};

/**
 * Vacío de las pantallas viejas: es el mismo `EmptyLite` (icono de línea, título, una frase y la
 * acción) dentro de la tarjeta `.empty-state`. Para pantallas nuevas, usar `EmptyLite` directo.
 */
export function EmptyState({ title, description, actionHref, actionLabel, children }: Props) {
  return (
    <EmptyLite icon="▤" title={title} text={description} className="empty-state">
      {actionHref && actionLabel ? (
        <Link className="btn" href={actionHref}>
          {actionLabel}
        </Link>
      ) : null}
      {children}
    </EmptyLite>
  );
}

/**
 * Pantalla sin acceso, igual en todo el panel: candado, «No tienes acceso a …»,
 * a quién pedirlo y la salida a Inicio. Nada de nombres escritos a mano.
 *
 *   if (!can('finance.read')) return <NoAccess what="Finanzas" />;
 */
export function NoAccess({
  what,
  title,
  ask = 'Si la necesitas, pídela a dirección.',
  backHref = '/dashboard',
  backLabel = 'Volver a Inicio',
}: {
  what: string;
  /** Título libre cuando «No tienes acceso a {what}» no cabe («Esta herramienta es solo para dirección»). */
  title?: string;
  ask?: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="empty-lite noaccess" role="status">
      <span className="empty-lite__icon" aria-hidden>
        <svg viewBox="0 0 24 24" width="20" height="20" focusable="false">
          <path
            d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zM12 15v2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <p className="empty-lite__title">{title ?? `No tienes acceso a ${what}`}</p>
      <p>{ask}</p>
      <div className="empty-lite__actions">
        <Link className="btn ghost" href={backHref}>
          {backLabel}
        </Link>
      </div>
    </div>
  );
}
