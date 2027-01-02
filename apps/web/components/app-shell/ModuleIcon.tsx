import type { CSSProperties } from 'react';

/**
 * Íconos 3D de los módulos (Adam, 01-01-2027: «que sean premium como de las otras apps»). Los mismos en Android e iOS
 * (`ico_<id>`). ARTA lleva la versión clara y el Auditorio la oscura: la elige el CSS por `data-entity`, así que solo
 * baja la que se ve. Fuentes y cómo regenerarlos: docs/ICONOS.md.
 */
const BY_ROUTE: Array<[string, string]> = [
  ['/events/new', 'crear'],
  ['/events?past', 'pasados'],
  ['/studio/practicantes', 'practicantes'],
  ['/maintenance/inventario-limpieza', 'inventario'],
  ['/dashboard', 'inicio'],
  ['/administracion', 'administracion'],
  ['/finanzas', 'administracion'],
  ['/events', 'eventos'],
  ['/calendar', 'calendario'],
  ['/chat', 'chat'],
  ['/tasks', 'tareas'],
  ['/purchase-orders', 'ordenes'],
  ['/ubicacion', 'ubicacion'],
  ['/campaigns', 'campanas'],
  ['/ticketing', 'boletera'],
  ['/studio', 'studio'],
  ['/testigos', 'testigos'],
  ['/site', 'sitio'],
  ['/users', 'usuarios'],
  ['/perfil', 'usuarios'],
  ['/settings', 'ajustes'],
  ['/organizations', 'organizaciones'],
  ['/security', 'seguridad'],
  ['/audit', 'auditoria'],
  ['/webhooks', 'integraciones'],
  ['/digests', 'resumenes'],
  ['/checklists', 'formatos'],
  ['/folders', 'carpetas'],
  ['/finance', 'finanzas'],
  ['/advances', 'anticipos'],
  ['/hospitality', 'hospedaje'],
  ['/transport', 'transporte'],
  ['/catering', 'catering'],
  ['/press', 'prensa'],
  ['/arts', 'artes'],
  ['/pendones', 'pendones'],
  ['/risk', 'riesgos'],
  ['/maintenance', 'mantenimiento'],
  ['/vendor', 'proveedores'],
  ['/notifications', 'avisos'],
];

export function iconOf(href: string): string {
  return BY_ROUTE.find(([route]) => href === route || href.startsWith(`${route}/`) || href.startsWith(`${route}?`))?.[1] ?? 'todo';
}

/** `id` directo (`acc_crear`, `excel`…) o por la ruta del módulo. El tamaño es el del ícono a la vista, en px. */
export function ModuleIcon({ href, id, size = 22 }: { href?: string; id?: string; size?: number }) {
  const name = id ?? iconOf(href ?? '');
  const px = size <= 28 ? 64 : 192;
  const style = {
    '--i3': `url(/iconos/${name}-${px}.webp)`,
    '--i3-osc': `url(/iconos/${name}_osc-${px}.webp)`,
    '--i3-s': `${size}px`,
  } as CSSProperties;
  return <i className="ico3" style={style} aria-hidden />;
}
