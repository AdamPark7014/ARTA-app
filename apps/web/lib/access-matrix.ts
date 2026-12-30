/**
 * Matriz de acceso del panel (NAV + gates UI).
 * Permisos/roles canónicos: @arta/rbac
 */

import {
  ROLE_PERMISSIONS,
  hasPermission,
  canEditEventInfo,
  canSeeAdministracion,
  canSeeGeneralFolders,
  canAccessEventOps as rbacCanAccessEventOps,
  canSeeEventCalendar as rbacCanSeeEventCalendar,
  type EntityKey as RbacEntity,
  type Permission,
  type RoleKey as RbacRole,
} from '@arta/rbac';
import { ROOT_DOMAIN } from './domains';

export type EntityKey = 'ARTA' | 'EXPLANADA';
export type RoleKey =
  | 'super_admin'
  | 'dir_general'
  | 'dir_adjunta'
  | 'gerente_arta'
  | 'dir_auditorio'
  | 'logistica'
  | 'convenios'
  | 'enlace_gobierno'
  | 'solo_carpetas'
  | 'contabilidad'
  | 'practicante'
  | 'compras'
  | 'produccion'
  | 'contenido'
  | 'catering';

export type NavItem = {
  href: string;
  label: string;
  /** Si se define, el usuario necesita al menos uno */
  permissions?: string[];
  roles?: RoleKey[];
  /** Solo mostrar en estas entidades (vacío = ambas) */
  entities?: EntityKey[];
  /** Requiere operación de eventos (oculta a dir_auditorio en ARTA) */
  requiresEventOps?: boolean;
  /** Calendario de shows: quien opera eventos y, en solo lectura, el practicante (junta 23-10-2026). */
  requiresCalendar?: boolean;
  group?: string;
  /** Query string del enlace, p. ej. `scope=past` */
  query?: string;
  /** El item también queda activo cuando el query param no viene en la URL */
  queryIsDefault?: boolean;
  /** Activo solo con coincidencia exacta de ruta */
  exact?: boolean;
  /**
   * Fuera del menú por defecto (junta 2026-08-28: el sidebar deja de listar
   * cada check). Sigue siendo alcanzable desde el buscador del sidebar.
   */
  hidden?: boolean;
  /**
   * Minuta 09-12-2026 (Arturo): fuera del menú y del buscador. La pantalla y sus datos siguen
   * (nada se borra) y las ligas viejas abren, pero ya no se ofrece: cada evento lleva lo suyo.
   */
  retired?: boolean;
  /** Sinónimos extra para el buscador del sidebar */
  keywords?: string;
};

/** Grupo donde caen las vistas de portafolio que ya no viven en el menú. */
export const HIDDEN_NAV_GROUP = 'Otras herramientas';

/**
 * Menú lateral.
 *
 * Junta 2026-08-28: «en la barra lateral principal quitar el desglose de cada
 * uno de los checks (plantillas, carpetas generales, transportación, artes,
 * pendones…) y agregar Crear Evento, Eventos actuales, Eventos Pasados y
 * Tareas. El resto de herramientas y formatos deberá encontrarse dentro de
 * cada evento».
 *
 * Las herramientas transversales no se borran: quedan `hidden` y se alcanzan
 * escribiendo en el buscador del sidebar, además de vivir como pestaña dentro
 * del hub de cada evento.
 */
export const NAV_ITEMS: NavItem[] = [
  // 04-12-2026 (Arturo, 26-11: «siento que está revuelto»): el menú sigue el día y la vida del evento.
  // Hoy (lo de todos los días) · Eventos (el evento y lo que cuelga de él) · Dinero · Equipo · Sitio web · Admin.
  // Se quedan las cuatro entradas de la junta 28-08 (Nuevo evento, Eventos, Eventos pasados y Tareas); cambian
  // solo los grupos y el orden: permisos, roles y entidades quedan igual. Las apps (Más) siguen el mismo orden.
  // ── Hoy ──
  { href: '/dashboard', label: 'Inicio', group: 'Hoy', exact: true },
  // 30-12-2026: Administración (antes Finanzas), solo contabilidad y dirección general (`canSeeNavItem`).
  {
    href: '/administracion',
    label: 'Administración',
    group: 'Hoy',
    keywords: 'finanzas contabilidad pagos caja chica transferencias depósitos comprobantes addendum adendum excel',
  },
  {
    href: '/tasks',
    label: 'Tareas',
    group: 'Hoy',
    // Junta 11-09-2026: «solo carpetas generales» no ve tareas. Junta 23-10-2026: contabilidad sí
    // (le piden pagos por tarea); el practicante no.
    roles: [
      'super_admin',
      'dir_general',
      'dir_adjunta',
      'gerente_arta',
      'dir_auditorio',
      'logistica',
      'convenios',
      'enlace_gobierno',
      'contabilidad',
      'compras',
      'produccion',
    ],
    keywords: 'pendientes apoyo asignar workload',
  },
  {
    href: '/calendar',
    label: 'Calendario',
    group: 'Hoy',
    requiresCalendar: true,
    keywords: 'agenda mes semana fechas shows',
  },
  {
    href: '/chat',
    label: 'Chat',
    retired: true,
    group: 'Hoy',
    keywords: 'mensajes equipo conversacion personal',
  },

  // ── Eventos ──
  {
    href: '/events',
    label: 'Eventos',
    retired: true,
    group: 'Eventos',
    requiresEventOps: true,
    query: 'scope=active',
    queryIsDefault: true,
    keywords: 'actuales en curso proximos pipeline',
  },
  {
    href: '/events',
    label: 'Eventos pasados',
    retired: true,
    group: 'Eventos',
    requiresEventOps: true,
    query: 'scope=past',
    keywords: 'historico cerrados archivo',
  },
  {
    href: '/events/new',
    label: 'Nuevo evento',
    retired: true,
    permissions: ['event.create', 'everything'],
    group: 'Eventos',
    requiresEventOps: true,
    exact: true,
    keywords: 'nuevo alta show',
  },

  // ── Dinero ──
  // La junta le dedicó una sección propia a las OC.
  {
    href: '/purchase-orders',
    label: 'Órdenes de compra',
    retired: true,
    permissions: ['po.view', 'po.edit', 'po.authorize', 'po.mark_paid', 'everything'],
    group: 'Dinero',
    requiresEventOps: true,
    keywords: 'oc procurement compras ventana',
  },

  // ── Equipo ──
  {
    href: '/ubicacion',
    label: 'Ubicación',
    roles: ['dir_general', 'super_admin'],
    group: 'Equipo',
    keywords: 'gps mapa recorrido geolocalizacion donde esta',
  },

  // ── Sitio web ──
  {
    href: '/studio',
    label: 'Studio web',
    permissions: ['studio.edit', 'everything'],
    group: 'Sitio web',
    entities: ['ARTA'],
  },
  {
    href: '/testigos',
    label: 'Testigos de publicidad',
    permissions: ['testigos.edit', 'everything'],
    group: 'Sitio web',
    hidden: true,
    keywords: 'evidencia publicidad espectacular pendon prensa',
  },
  {
    href: '/studio/practicantes',
    label: 'Perfiles de practicante',
    permissions: ['practicantes.manage', 'everything'],
    group: 'Sitio web',
    hidden: true,
    keywords: 'temporada generar perfil acceso',
  },
  {
    href: '/site',
    label: 'Ver sitio Arta',
    group: 'Sitio web',
    entities: ['ARTA'],
  },

  // ── Admin ─────────────────────────────────────────────────────────────────
  {
    href: '/users',
    label: 'Usuarios',
    // 01-11-2026: solo Chacho y Arturo meten y cambian usuarios.
    permissions: ['users.manage', 'users.create'],
    roles: ['dir_general', 'super_admin'],
    group: 'Admin',
    keywords: 'equipo alta personas integrantes',
  },
  {
    href: '/settings',
    // Minuta 09-12-2026: «las notificaciones se mantienen como configuración». Adam (12-12): fuera del menú, ya está
    // la campana; se entra desde Avisos › «Preferencias de avisos» o el buscador.
    label: 'Notificaciones',
    hidden: true,
    permissions: ['users.manage', 'everything'],
    roles: ['dir_general', 'dir_adjunta', 'super_admin'],
    group: 'Admin',
    keywords: 'configuracion ajustes avisos ventana ordenes de compra horario dias oc',
  },
  {
    href: '/organizations',
    label: 'Organización',
    permissions: ['users.manage', 'everything'],
    roles: ['dir_general', 'super_admin'],
    group: 'Admin',
  },
  {
    href: '/security',
    // Minuta 09-12-2026: «las sesiones muestran los dispositivos conectados».
    label: 'Sesiones',
    group: 'Admin',
    keywords: 'seguridad dispositivos contraseña',
  },
  {
    href: '/audit',
    label: 'Auditoría',
    permissions: ['users.manage', 'everything'],
    roles: ['dir_general', 'dir_adjunta', 'super_admin'],
    group: 'Admin',
    keywords: 'audit log cumplimiento',
  },
  {
    href: '/webhooks',
    label: 'Conexiones',
    retired: true,
    permissions: ['users.manage', 'everything'],
    roles: ['dir_general', 'dir_adjunta', 'super_admin'],
    group: 'Admin',
    keywords: 'webhooks integraciones',
  },
  {
    href: '/digests',
    label: 'Resúmenes',
    retired: true,
    permissions: ['users.manage', 'everything'],
    roles: ['dir_general', 'dir_adjunta', 'super_admin'],
    group: 'Admin',
    keywords: 'digests jobs outbox',
  },

  // ── Fuera del menú: vistas de portafolio (buscador del sidebar) ───────────
  // Cada una vive también como pestaña dentro del hub de cada evento.
  {
    href: '/checklists',
    label: 'Plantillas',
    permissions: ['checklist.edit', 'everything'],
    group: HIDDEN_NAV_GROUP,
    requiresEventOps: true,
    hidden: true,
    keywords: 'checklists formatos plantilla',
  },
  {
    href: '/folders',
    label: 'Carpetas generales',
    permissions: ['folders.edit', 'checklist.edit', 'everything'],
    group: HIDDEN_NAV_GROUP,
    hidden: true,
    keywords: 'documentos archivos compartidos',
  },
  {
    href: '/finance',
    label: 'Corridas',
    retired: true,
    permissions: ['corrida.view', 'everything'],
    // El Auditorio no lleva corrida (01-11-2026).
    entities: ['ARTA'],
    group: HIDDEN_NAV_GROUP,
    requiresEventOps: true,
    hidden: true,
    keywords: 'corrida financiera cierre',
  },
  {
    href: '/campaigns',
    label: 'Campañas',
    retired: true,
    permissions: ['campaign.view', 'campaign.edit', 'everything'],
    // El Auditorio no lleva campaña (01-11-2026).
    entities: ['ARTA'],
    // Junta 11-09-2026: campaña con calendario propio — vuelve al menú.
    group: 'Eventos',
    requiresEventOps: true,
    keywords: 'publicidad medios pauta calendario',
  },
  {
    href: '/ticketing',
    label: 'Boletera',
    retired: true,
    permissions: ['ticketing.view', 'ticketing.edit', 'everything'],
    // Junta 11-09-2026: «crear una sección para Boletera».
    group: 'Eventos',
    requiresEventOps: true,
    keywords: 'taquilla zonas aforo creacion boletera',
  },
  {
    href: '/advances',
    label: 'Anticipos',
    retired: true,
    permissions: ['checklist.edit', 'finance.view', 'finance.edit', 'everything'],
    group: HIDDEN_NAV_GROUP,
    requiresEventOps: true,
    hidden: true,
  },
  {
    href: '/hospitality',
    label: 'Hospedaje',
    permissions: ['checklist.edit', 'event.create', 'everything'],
    group: HIDDEN_NAV_GROUP,
    requiresEventOps: true,
    // Adam (12-12-2026): «literal eliminaras muchos módulos».
    retired: true,
    keywords: 'hospitality hotel rider',
  },
  {
    href: '/transport',
    label: 'Transportación',
    permissions: ['checklist.edit', 'event.create', 'everything'],
    group: HIDDEN_NAV_GROUP,
    requiresEventOps: true,
    // Adam (12-12-2026): «literal eliminaras muchos módulos».
    retired: true,
  },
  {
    href: '/catering',
    label: 'Catering',
    permissions: ['checklist.edit', 'event.create', 'everything'],
    group: HIDDEN_NAV_GROUP,
    requiresEventOps: true,
    // Adam (12-12-2026): «literal eliminaras muchos módulos».
    retired: true,
  },
  {
    href: '/press',
    label: 'Rueda de prensa',
    permissions: ['checklist.edit', 'event.create', 'everything'],
    group: HIDDEN_NAV_GROUP,
    requiresEventOps: true,
    // Adam (12-12-2026): «literal eliminaras muchos módulos».
    retired: true,
  },
  {
    href: '/arts',
    label: 'Artes',
    permissions: ['checklist.edit', 'event.create', 'everything'],
    group: HIDDEN_NAV_GROUP,
    requiresEventOps: true,
    // Adam (12-12-2026): «literal eliminaras muchos módulos».
    retired: true,
  },
  {
    href: '/pendones',
    label: 'Pendones',
    permissions: ['checklist.edit', 'event.create', 'everything'],
    group: HIDDEN_NAV_GROUP,
    requiresEventOps: true,
    // Adam (12-12-2026): «literal eliminaras muchos módulos».
    retired: true,
  },
  {
    href: '/risk',
    label: 'Riesgo',
    permissions: ['checklist.edit', 'event.create', 'everything'],
    group: HIDDEN_NAV_GROUP,
    requiresEventOps: true,
    // Adam (12-12-2026): «literal eliminaras muchos módulos».
    retired: true,
    keywords: 'risk workspace alertas criticos',
  },
  {
    href: '/maintenance',
    label: 'Mantenimiento',
    entities: ['EXPLANADA'],
    permissions: ['checklist.edit', 'event.create', 'everything'],
    group: HIDDEN_NAV_GROUP,
    requiresEventOps: true,
    // Adam (12-12-2026): «literal eliminaras muchos módulos».
    retired: true,
  },
  // Junta 23-10-2026: inventario de limpieza semanal del Auditorio (no cuelga de un evento).
  {
    href: '/maintenance/inventario-limpieza',
    label: 'Inventario de limpieza',
    // Adam (12-12-2026): fuera, como el resto de las vistas sueltas que la minuta no conserva.
    retired: true,
    entities: ['EXPLANADA'],
    group: 'Equipo',
    requiresEventOps: true,
    keywords: 'insumos semanal limpieza consumo existencias faltantes inventario',
  },
  {
    href: '/vendor',
    label: 'PIN proveedores',
    retired: true,
    permissions: ['vendor.pin', 'everything'],
    group: HIDDEN_NAV_GROUP,
    requiresEventOps: true,
    hidden: true,
    keywords: 'vendor pin acceso externo',
  },
];

/** URL final del item (ruta + query si lo tiene). */
export function navHref(item: NavItem): string {
  // Adam (12-12-2026): «Ver sitio» abre el sitio en el dominio principal, no la vista previa del panel.
  if (item.href === '/site') return `https://${ROOT_DOMAIN}/p/arta`;
  return item.query ? `${item.href}?${item.query}` : item.href;
}

/** Clave estable: dos items pueden compartir href y diferir en query. */
export function navKey(item: NavItem): string {
  return navHref(item);
}

function pathMatches(item: NavItem, pathname: string): boolean {
  if (item.exact) return pathname === item.href;
  if (pathname === item.href) return true;
  return item.href !== '/dashboard' && pathname.startsWith(`${item.href}/`);
}

/** ¿Este item corresponde a la URL actual? */
export function isNavActive(item: NavItem, pathname: string, params?: URLSearchParams | null): boolean {
  if (!pathMatches(item, pathname)) return false;
  if (!item.query) return true;
  const expected = new URLSearchParams(item.query);
  for (const [key, value] of Array.from(expected.entries())) {
    const actual = params?.get(key);
    if (actual === value) continue;
    if (!actual && item.queryIsDefault) continue;
    return false;
  }
  return true;
}

/** El item activo: gana la coincidencia exacta sobre la de prefijo. */
export function activeNavKey(items: NavItem[], pathname: string, params?: URLSearchParams | null): string {
  const exact = items.find((i) => i.exact && isNavActive(i, pathname, params));
  if (exact) return navKey(exact);
  const loose = items.find((i) => !i.exact && isNavActive(i, pathname, params));
  return loose ? navKey(loose) : '';
}

/**
 * Roles cuya herramienta principal son las carpetas generales, no los eventos.
 * Su `ROLE_SCOPE` empieza justamente por «Carpetas».
 */
const FOLDER_CENTRIC_ROLES: RoleKey[] = ['convenios', 'enlace_gobierno', 'solo_carpetas'];

/**
 * Vistas de portafolio que para un rol son su trabajo diario y salen del buscador al menú.
 * Contabilidad: los anticipos por pagar. Practicante: los testigos de publicidad.
 */
const ROLE_SURFACED: Partial<Record<RoleKey, string[]>> = {
  contabilidad: ['/advances'],
  practicante: ['/testigos'],
};

/**
 * Items que le tocan a este usuario en esta entidad.
 *
 * Excepción deliberada: **las carpetas generales vuelven al menú** para quien
 * no tiene operación de eventos en la entidad activa (dir_auditorio dentro de
 * Arta) y para los roles que trabajan sobre carpetas (convenios, enlace de
 * gobierno). Sin esto, Leida, Marisol y Juan Pablo se quedaban con un menú de
 * cuatro entradas de eventos y sin su herramienta de todos los días: las
 * carpetas no son un check del evento, son el repositorio que no cuelga de
 * ningún show.
 */
export function visibleNavItems(
  user: { roleKey: string; permissions: string[]; entities: EntityKey[] },
  entity: EntityKey,
): NavItem[] {
  const surfaced = ROLE_SURFACED[user.roleKey as RoleKey] ?? [];
  const items = NAV_ITEMS.filter((item) => !item.retired && canSeeNavItem(user, item, entity)).map((item) =>
    surfaced.includes(item.href)
      ? {
          ...item,
          hidden: false,
          group: item.group === HIDDEN_NAV_GROUP ? 'Eventos' : item.group,
        }
      : item,
  );
  // El practicante no trabaja con carpetas generales: su menú es Studio y calendario.
  const needsFolders =
    user.roleKey !== 'practicante' &&
    (!canAccessEventOps(user.roleKey, entity) || FOLDER_CENTRIC_ROLES.includes(user.roleKey as RoleKey));
  if (!needsFolders) return items;
  return items.map((item) => (item.href === '/folders' ? { ...item, hidden: false, group: 'Equipo' } : item));
}

/** Coincidencia del buscador del sidebar (incluye items ocultos). */
export function navItemMatches(item: NavItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  return (
    item.label.toLowerCase().includes(q) ||
    (item.group || '').toLowerCase().includes(q) ||
    (item.keywords || '').toLowerCase().includes(q) ||
    item.href.toLowerCase().includes(q)
  );
}

/** dir_auditorio: full EXPLANADA; ARTA = solo carpetas (no eventos) */
export function canAccessEventOps(roleKey: string, entity: EntityKey): boolean {
  // UI helper: entities list not always present — use role rules
  if (roleKey === 'super_admin' || roleKey === 'dir_general') return true;
  return rbacCanAccessEventOps([entity] as RbacEntity[], roleKey as RbacRole, entity as RbacEntity);
}

/** Calendario de shows: quien opera eventos o, en solo lectura, el practicante. */
export function canSeeCalendar(roleKey: string, entity: EntityKey): boolean {
  if (roleKey === 'super_admin' || roleKey === 'dir_general') return true;
  return rbacCanSeeEventCalendar([entity] as RbacEntity[], roleKey as RbacRole, entity as RbacEntity);
}

export function userHasPermission(roleKey: string, permissions: string[], needed?: string[]): boolean {
  if (!needed?.length) return true;
  if (roleKey === 'super_admin' || roleKey === 'dir_general') return true;
  if (permissions.includes('everything')) return true;
  return needed.some((p) => hasPermission(roleKey as RbacRole, permissions, p as Permission));
}

export function canSeeNavItem(
  user: { roleKey: string; permissions: string[]; entities: EntityKey[] },
  item: NavItem,
  entity: EntityKey,
): boolean {
  if (item.entities?.length && !item.entities.includes(entity)) return false;
  if (item.href === '/administracion' && !canSeeAdministracion(user.roleKey as RbacRole)) return false;
  if (item.href === '/folders' && !canSeeGeneralFolders(user.roleKey)) return false;
  if (item.href === '/events/new' && !canEditEventInfo(user, entity)) return false;
  if (item.requiresEventOps && !canAccessEventOps(user.roleKey, entity)) return false;
  if (item.requiresCalendar && !canSeeCalendar(user.roleKey, entity)) return false;
  if (item.roles?.length && !item.roles.includes(user.roleKey as RoleKey)) {
    if (user.roleKey !== 'super_admin' && user.roleKey !== 'dir_general') return false;
  }
  return userHasPermission(user.roleKey, user.permissions, item.permissions);
}

/** Alcance operacional por rol (texto UI) */
export const ROLE_SCOPE: Record<string, string> = {
  super_admin: 'Acceso total de sistemas',
  dir_general: 'Todo Arta y Auditorio · autoriza OC · usuarios · corrida · Administración',
  dir_adjunta: 'Todo Arta · aprueba formatos salvo Evento General, Artes y Pendones · sube la corrida',
  gerente_arta: 'Todo Arta · aprueba formatos salvo Evento General, Artes y Pendones · sube la corrida',
  dir_auditorio: 'Todo Auditorio menos OC · en Arta: transporte, hospedaje y catering',
  logistica: 'Eventos ambos · campaña · boletera · checklists · carpetas',
  convenios: 'Carpetas · patrocinios · checklists',
  enlace_gobierno: 'Carpetas · pagos · marcar OC pagado',
  solo_carpetas: 'Solo carpetas generales · Arta y Auditorio',
  contabilidad: 'Lo financiero de todos los eventos · Administración · pagos · comprobantes',
  practicante: 'Por temporada: Studio · testigos de publicidad · calendario de shows',
  compras: 'Hace las OC · ve todo sin corrida · barra y merch',
  produccion: 'Edita todo Auditorio · en Arta: campaña, producción, transporte y hospedaje',
  contenido: 'Sube imágenes a los formatos generales · ve la campaña',
  catering: 'Ve la información general · edita solo catering',
};

/** Expuesto para pantallas de gobierno */
export { ROLE_PERMISSIONS };
