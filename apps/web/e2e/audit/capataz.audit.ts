import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { test, type Page } from '@playwright/test';

import { mockApi } from '../support/mock-api';
import { RICH_STUBS, RICH_USER } from '../support/rich-fixtures';
import { clean, hideDevBadge, LOCALE, quietDevReload, settle } from './asentar';
import { domAudit } from './dom-audit';
import { RUBRICA, calificar, type Medicion } from './capataz-rubrica';

/**
 * Capataz de diseño (pedido de Adam, 01-12-2026: «que hasta que no tenga 100 de calificación no lo deje salir a
 * producción»). Recorre cada módulo en escritorio (1536×864) y teléfono (390×844), mide la pantalla contra la
 * rúbrica de `capataz-rubrica.ts` (sacada de macOS/HIG, Linear, Things y Odoo) y escribe por módulo una captura,
 * un .json con cada falta y un resumen con la calificación de 0 a 100.
 *
 *   CAP_OUT=/ruta/salida E2E_PREBUILT=1 npx playwright test -c playwright.audit.config.ts \
 *     e2e/audit/capataz.audit.ts --trace off
 *
 * Solo el 100 en todos los módulos deja proponer el cambio para producción.
 */

const OUT = process.env.CAP_OUT || join(process.cwd(), 'e2e', '.output', 'capataz');
const PORT = Number(process.env.E2E_PORT || 3100);
/** Foto de 8×8 en gris carbón: hace de portada para que el contraste se mida sobre algo parecido a lo real. */
const FOTO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGPQ1jbAihiGlgQAFkshgTEUHo0AAAAASUVORK5CYII=',
  'base64',
);
/** CAP_ARTE=<carpeta>: carteles de verdad en vez del relleno, para la revisión a ojo. */
const ARTE = process.env.CAP_ARTE ? readdirSync(process.env.CAP_ARTE).filter((f) => f.endsWith('.jpg')).map((f) => readFileSync(join(process.env.CAP_ARTE!, f))) : [];
const SOLO = process.env.CAP_SOLO ? new Set(process.env.CAP_SOLO.split(',')) : null;

type Estado = (page: import('@playwright/test').Page, phone: boolean) => Promise<void>;
export const MODULOS: { clave: string; ruta: string; entidad?: 'ARTA' | 'EXPLANADA'; sinSesion?: boolean; rol?: string; estado?: Estado }[] = [
  { clave: 'inicio', ruta: '/dashboard' },
  { clave: 'inicio-auditorio', ruta: '/dashboard', entidad: 'EXPLANADA' },
  { clave: 'administracion', ruta: '/administracion', rol: 'contabilidad' },
  { clave: 'adm-evento', ruta: '/administracion?evento=evt-rich-1', rol: 'contabilidad' },
  { clave: 'adm-pagos', ruta: '/administracion?vista=pagos', rol: 'contabilidad' },
  { clave: 'adm-adendums', ruta: '/administracion?vista=adendums&evento=evt-rich-1', rol: 'contabilidad' },
  { clave: 'adm-comprobantes', ruta: '/administracion?vista=comprobantes', rol: 'contabilidad' },
  { clave: 'adm-excel', ruta: '/administracion?vista=excel', rol: 'contabilidad' },
  {
    clave: 'adm-pago',
    ruta: '/administracion?vista=pagos',
    rol: 'contabilidad',
    estado: async (page) => {
      await page.getByRole('button', { name: 'Registrar pago' }).click();
      await page.waitForTimeout(300);
    },
  },
  { clave: 'ev-addendums', ruta: '/events/evt-rich-1?tab=adendum' },
  { clave: 'ev-contabilidad', ruta: '/events/evt-rich-1', rol: 'contabilidad' },
  { clave: 'inicio-contabilidad', ruta: '/dashboard', rol: 'contabilidad' },
  {
    clave: 'oc-nueva',
    ruta: '/events/evt-rich-1?tab=ocs',
    estado: async (page) => {
      await page.getByRole('button', { name: 'Solicitar orden de compra' }).first().click();
      await page.waitForTimeout(300);
    },
  },
  {
    clave: 'addendum-nuevo',
    ruta: '/events/evt-rich-1?tab=adendum',
    estado: async (page) => {
      await page.getByRole('button', { name: 'Nuevo addendum' }).first().click();
      await page.waitForTimeout(300);
    },
  },
  { clave: 'nuevo-evento', ruta: '/events/new' },
  { clave: 'eventos', ruta: '/events' },
  { clave: 'evento', ruta: '/events/evt-rich-1' },
  { clave: 'calendario', ruta: '/calendar' },
  { clave: 'tareas', ruta: '/tasks' },
  { clave: 'chat', ruta: '/chat' },
  { clave: 'ubicacion', ruta: '/ubicacion' },
  { clave: 'ordenes', ruta: '/purchase-orders' },
  { clave: 'orden', ruta: '/purchase-orders/po-rich-2' },
  { clave: 'campanas', ruta: '/campaigns' },
  { clave: 'boletera', ruta: '/ticketing' },
  { clave: 'studio', ruta: '/studio' },
  { clave: 'usuarios', ruta: '/users' },
  { clave: 'perfil', ruta: '/perfil/usr-e2e-super' },
  { clave: 'todo', ruta: '/todo' },
  // Segunda vuelta: lo que no se veía en la primera (pestañas internas, entrada, avisos, estados abiertos).
  { clave: 'login', ruta: '/login', sinSesion: true },
  { clave: 'eventos-pasados', ruta: '/events?scope=past' },
  { clave: 'ev-formatos', ruta: '/events/evt-rich-1?tab=checklists' },
  { clave: 'ev-tareas', ruta: '/events/evt-rich-1?tab=tasks' },
  { clave: 'ev-archivos', ruta: '/events/evt-rich-1?tab=files' },
  { clave: 'ev-testigos', ruta: '/events/evt-rich-1?tab=testigos' },
  { clave: 'ev-finanzas', ruta: '/events/evt-rich-1?tab=finance' },
  { clave: 'ev-ordenes', ruta: '/events/evt-rich-1?tab=ocs' },
  { clave: 'ev-patrocinios', ruta: '/events/evt-rich-1?tab=sponsors' },
  { clave: 'ev-campana', ruta: '/events/evt-rich-1?tab=campaign' },
  { clave: 'ev-boletera', ruta: '/events/evt-rich-1?tab=ticketing' },
  { clave: 'avisos', ruta: '/notifications' },
  { clave: 'anticipos', ruta: '/advances' },
  { clave: 'ajustes', ruta: '/settings' },
  { clave: 'eventos-auditorio', ruta: '/events', entidad: 'EXPLANADA' },
  { clave: 'evento-auditorio', ruta: '/events/evt-rich-1', entidad: 'EXPLANADA' },
  {
    clave: 'menu-crear',
    ruta: '/dashboard',
    estado: async (page) => {
      await page.locator('.qc__btn').first().click();
      await page.waitForTimeout(300);
    },
  },
  {
    clave: 'buscar',
    ruta: '/dashboard',
    estado: async (page) => {
      await page.keyboard.press('Control+k');
      await page.waitForTimeout(400);
    },
  },
  {
    clave: 'menu-mas',
    ruta: '/dashboard',
    estado: async (page, phone) => {
      if (phone) await page.locator('.bnav a, .bnav button').last().click();
      else await page.locator('.account, .user-chip').first().click();
      await page.waitForTimeout(400);
    },
  },
];

/** Matriz completa del capataz (regla de Adam 01-12): CAP_ANCHOS=todos o una lista «390x844,1366x768». */
const MATRIZ = '360x780,390x844,430x932,844x390,820x1180,1180x820,1366x768,1536x864,1920x1080,2560x1440,3440x1440';
const ANCHOS = process.env.CAP_ANCHOS === 'todos' ? MATRIZ : process.env.CAP_ANCHOS;
const VIEWPORTS = ANCHOS
  ? ANCHOS.split(',').map((x) => {
      const [w, h] = x.split('x').map(Number);
      return { w, h };
    })
  : [
      { w: 1536, h: 864 },
      { w: 390, h: 844 },
    ];

/** Corre dentro de la página: junta lo que la rúbrica califica. Todo vive aquí porque Playwright la serializa. */
function medir(): Omit<Medicion, 'audit' | 'foco'> {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const PAPER = '.fsheet, .fsheet-wrap, .sheet, .sheet--excel, .sheet-editor, .docedit, .pdfedit, .leaflet-container, code, pre, kbd, .mono';
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    // 1×1 es texto solo para lector de pantalla (sr-only): no se ve, no se califica.
    if (r.width <= 1 || r.height <= 1 || r.bottom < 0 || r.top > vh * 2 || r.right < 0 || r.left > vw) return false;
    // Lo que vive dentro de un <details> cerrado (menús «…») no se pinta aunque su estilo diga lo contrario.
    if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ contentVisibilityAuto: true })) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05;
  };
  const tag = (el: Element): string => {
    // Un icono suelto no dice nada: se nombra por quien lo lleva.
    if (el.tagName.toLowerCase() === 'svg' && !el.classList.length && el.parentElement) return `svg en ${tag(el.parentElement)}`;
    const c = Array.from(el.classList).slice(0, 2).join('.');
    const t = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 32);
    return `${el.tagName.toLowerCase()}${c ? `.${c}` : ''}${t ? ` «${t}»` : ''}`;
  };
  const px = (v: string) => (v.endsWith('px') ? parseFloat(v) : NaN);

  const sizes: Record<string, string[]> = {};
  const weights: Record<string, string[]> = {};
  const families: Record<string, string[]> = {};
  const spacing: Record<string, string[]> = {};
  const radii: Record<string, string[]> = {};
  const shadows: Record<string, string[]> = {};
  const motion: Record<string, string[]> = {};
  const iconSizes: Record<string, string[]> = {};
  const strokes: Record<string, string[]> = {};
  const note = (m: Record<string, string[]>, k: string, el: Element) => {
    (m[k] ||= []).length < 3 && m[k].push(tag(el));
  };

  const all = Array.from(document.querySelectorAll('body *')).filter((el) => !el.closest(PAPER) && visible(el));
  for (const el of all) {
    const cs = getComputedStyle(el);
    const ownText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim());
    if (ownText) {
      // En teléfono los campos donde se escribe van a 16 px por regla de Safari de iPhone (con menos, acerca la
      // página al tocarlos): es un requisito de la plataforma, no deriva de la escala.
      const iosField = window.innerWidth < 768 && el.matches('input, textarea, select, [contenteditable]') && px(cs.fontSize) === 16;
      if (!iosField) note(sizes, String(Math.round(px(cs.fontSize) * 10) / 10), el);
      note(weights, cs.fontWeight, el);
      note(families, cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(), el);
    }
    for (const p of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'rowGap', 'columnGap'] as const) {
      const v = px(cs[p]);
      if (v > 0) note(spacing, String(Math.round(v * 10) / 10), el);
    }
    const r = cs.borderTopLeftRadius;
    if (r && r !== '0px' && !(el instanceof SVGElement)) {
      const rect = el.getBoundingClientRect();
      const v = px(r);
      // Círculos y píldoras cuentan como una sola forma.
      const key = r.endsWith('%') || v >= Math.min(rect.width, rect.height) / 2 - 0.5 ? 'pill' : String(Math.round(v));
      note(radii, key, el);
    }
    // Sombras son elevación. Un anillo sin desenfoque (filo de 0.5 px, anillo de foco, línea interior) es un borde.
    if (cs.boxShadow !== 'none') {
      const key = cs.boxShadow.replace(/rgba?\([^)]*\)/g, 'c');
      const elevates = key.split(/,\s*(?=c )/).some((l) => {
        const n = l.replace('inset', '').trim().split(/\s+/).slice(1).map(parseFloat);
        return (n[2] || 0) > 0;
      });
      if (elevates) note(shadows, key, el);
    }
    const durs = cs.transitionDuration.split(',').map((d) => parseFloat(d) * (d.includes('ms') ? 1 : 1000));
    const max = Math.max(...durs, 0);
    if (max > 0) note(motion, String(max), el);
    if (el.tagName.toLowerCase() === 'svg') {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 32 && rect.height <= 32 && !el.closest('.sidebar-brand, .brand, [class*="logo"]')) {
        // Tamaño de caja (sin la rotación del «+» que gira a «×» al abrir el menú).
        const w = px(cs.width);
        note(iconSizes, String(Math.round(Number.isFinite(w) && w > 0 ? w : rect.width)), el);
        // Grosor visible en pantalla, redondeado a 0.25 px: trazo × tamaño pintado ÷ rejilla del dibujo (o tal cual si
        // no escala). Los cuadros de color de los módulos (icono con fondo) son otra familia.
        const stroked = Array.from(el.querySelectorAll('path, line, circle, rect, polyline, polygon, ellipse')).find(
          (n) => getComputedStyle(n).stroke !== 'none',
        );
        if (stroked) {
          const scs = getComputedStyle(stroked);
          const vb = (el as SVGSVGElement).viewBox?.baseVal?.width || rect.width;
          const sw = parseFloat(scs.strokeWidth) * (scs.vectorEffect === 'non-scaling-stroke' ? 1 : rect.width / vb);
          const tile = getComputedStyle(el).backgroundImage !== 'none' || getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)';
          if (sw > 0) note(strokes, `${tile ? 'cuadro ' : ''}${Math.round(sw * 4) / 4}`, el);
        }
      }
    }
  }

  // Un h1 que solo oye el lector de pantalla (sr-only) cuenta: es el título de la ventana en teléfono.
  const shown = (el: Element) => getComputedStyle(el).display !== 'none' && (el as HTMLElement).offsetParent !== null;
  const h1 = Array.from(document.querySelectorAll('h1')).filter(shown);
  const h1Size = h1.length ? px(getComputedStyle(h1[0]).fontSize) : 0;
  // Orden de títulos: no brincar niveles (h1 → h3 sin h2).
  const levels = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6'))
    .filter((el) => shown(el) && !el.closest(PAPER))
    .map((el) => Number(el.tagName[1]));
  const skips: string[] = [];
  let last = 0;
  for (const l of levels) {
    if (last && l > last + 1) skips.push(`h${last} → h${l}`);
    last = l;
  }

  const isPrimary = (el: Element) =>
    el.matches('.btn-primary, .btn--primary, [data-variant="primary"], .button-primary') && visible(el);
  const primaries = Array.from(document.querySelectorAll('button, a')).filter(isPrimary);
  const primaryAboveFold = primaries.filter((el) => el.getBoundingClientRect().top < vh).map(tag);

  const controls = Array.from(
    document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab]'),
  ).filter((el) => visible(el) && !el.closest(PAPER));
  const unnamed = controls
    .filter((el) => {
      const name =
        el.getAttribute('aria-label') ||
        el.getAttribute('title') ||
        el.getAttribute('aria-labelledby') ||
        (el.textContent || '').trim() ||
        (el as HTMLInputElement).placeholder ||
        (el.id && document.querySelector(`label[for="${el.id}"]`)) ||
        el.closest('label');
      return !name;
    })
    .map(tag)
    .slice(0, 8);
  const small = controls
    .filter((el) => {
      const r = el.getBoundingClientRect();
      if (r.top > vh) return false;
      // Un enlace dentro de un párrafo no es un control que se toque solo.
      if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') return false;
      return Math.min(r.width, r.height) < (vw < 768 ? 44 : 24);
    })
    .map((el) => {
      const r = el.getBoundingClientRect();
      return `${tag(el)} ${Math.round(r.width)}×${Math.round(r.height)}`;
    })
    .slice(0, 12);

  const tinyText = all
    .filter((el) => Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim()))
    .filter((el) => px(getComputedStyle(el).fontSize) < 11)
    .map(tag)
    .slice(0, 8);

  // Texto encima de texto (lo que el cruce de controles no ve): cajas de renglón de nodos de texto distintos que se
  // pisan. Lo encontró la revisión a ojo en Finanzas (el evento se metía en «Forma de pago»).
  const lines: { r: DOMRect; el: Element }[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n && lines.length < 1500; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || !(n.textContent || '').trim() || el.closest(PAPER) || !visible(el)) continue;
    // .chat-day: el separador de día queda pegado arriba con fondo opaco al desplazarse (como Mensajes); tapa, no encima.
    if (el.closest('.bnav, .topbar, .chat-day, [role=dialog], [role=menu], .sr-only, [inert]')) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const raw of Array.from(range.getClientRects())) {
      // Lo que recorta un contenedor con scroll u overflow (el menú lateral bajo su pie, una celda con «…») no se ve.
      let L = raw.left;
      let T = raw.top;
      let R = raw.right;
      let B = raw.bottom;
      for (let a: Element | null = el; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
        const ar = a.getBoundingClientRect();
        L = Math.max(L, ar.left);
        T = Math.max(T, ar.top);
        R = Math.min(R, ar.right);
        B = Math.min(B, ar.bottom);
      }
      if (R - L > 2 && B - T > 2 && T < vh && B > 0) lines.push({ r: new DOMRect(L, T, R - L, B - T), el });
    }
  }
  const textOverlap: string[] = [];
  for (let i = 0; i < lines.length && textOverlap.length < 8; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i];
      const b = lines[j];
      if (a.el === b.el) continue;
      const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (ox > 3 && oy > a.r.height * 0.4) {
        textOverlap.push(`${tag(a.el)} × ${tag(b.el)}`);
        break;
      }
    }
  }

  // Teléfono (iOS): tarjetas como grupos de una lista de iOS. Margen lateral de 16, relleno de 16 o menos, nada de
  // tarjetas que se coman la pantalla, una sola tinta, sin degradados, cifras de 28 como máximo. Lo pidió Adam
  // (02-12): «las cards están enormes, no hay correspondencia con móvil».
  const telefono = { margenes: {} as Record<string, string[]>, rellenos: {} as Record<string, string[]>, enormes: [] as string[], tintas: [] as string[], degradados: [] as string[], cifras: [] as string[], menus: [] as string[] };
  if (vw < 768) {
    const lum = (c: string) => {
      const m = c.match(/[\d.]+/g);
      if (!m) return 1;
      const [r, g, b, a = 1] = m.map(Number);
      // Un velo casi transparente (riel gris de un segmentado) no es una tarjeta oscura.
      if (a < 0.5) return 1;
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    };
    const pageDark = lum(getComputedStyle(document.body).backgroundColor) < 0.3;
    const content = document.querySelector('main, .content') || document.body;
    const seen = new Set<Element>();
    for (const el of Array.from(content.querySelectorAll('*'))) {
      if (el.closest(PAPER) || el.closest('.bnav, .topbar, [role=dialog], [role=menu], [role=listbox], [inert], .sidebar') || !visible(el)) continue;
      if (el.matches('input, select, textarea, button, a, [role=tablist], .seg, .tab-bar')) continue;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (r.width < vw * 0.6 || r.top > vh * 1.5) continue;
      const bgc = cs.backgroundColor;
      const filled = (!/rgba\(0, 0, 0, 0\)|transparent/.test(bgc) || cs.backgroundImage !== 'none') && px(cs.borderTopLeftRadius) >= 8;
      if (!filled) continue;
      // Solo la tarjeta de afuera: lo que va dentro de otra tarjeta es su contenido.
      let inside = false;
      for (let a = el.parentElement; a && a !== content; a = a.parentElement) if (seen.has(a)) inside = true;
      if (inside) continue;
      seen.add(el);
      const name = tag(el);
      const left = Math.round(r.left);
      if (r.width < vw - 8) (telefono.margenes[String(left)] ||= []).length < 3 && telefono.margenes[String(left)].push(name);
      const pad = Math.max(px(cs.paddingLeft), px(cs.paddingRight));
      if (pad > 16) (telefono.rellenos[String(pad)] ||= []).length < 3 && telefono.rellenos[String(pad)].push(name);
      // Una ficha de datos (<dl>) también es lista: cada dato es un renglón, como en los ajustes de iOS.
      const rows = el.querySelectorAll('li, tr, dt, [role=row], a[href], button, input, select, textarea').length;
      // Una tarjeta de foto (testigo, portada) mide lo que su foto: no es relleno de más.
      const photo = Array.from(el.querySelectorAll('img, picture, video')).some((m) => m.getBoundingClientRect().height > r.height * 0.4);
      if (r.height > vh * 0.3 && rows < 3 && !photo) telefono.enormes.push(`${name} ${Math.round(r.height)} px`);
      if (!pageDark && (lum(bgc) < 0.3 && !/rgba\(0, 0, 0, 0\)/.test(bgc) || /gradient/.test(cs.backgroundImage) && lum(bgc) < 0.5)) telefono.tintas.push(name);
      if (/gradient/.test(cs.backgroundImage)) telefono.degradados.push(name);
    }
    for (const el of Array.from(content.querySelectorAll('*'))) {
      if (el.closest(PAPER) || el.closest('h1, .bnav, .topbar') || !visible(el)) continue;
      const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim());
      if (own && px(getComputedStyle(el).fontSize) > 28) telefono.cifras.push(`${tag(el)} ${px(getComputedStyle(el).fontSize)} px`);
    }
    // Menús abiertos: renglones de 44 y la hoja con margen de 8 a 16 (o de orilla a orilla).
    for (const m of Array.from(document.querySelectorAll('[role=menu], [role=listbox], .notif-panel'))) {
      if (!visible(m)) continue;
      const r = m.getBoundingClientRect();
      const ml = Math.round(r.left);
      const mr = Math.round(vw - r.right);
      if (!(ml === 0 && mr === 0) && !(ml >= 8 && ml <= 16 && Math.abs(ml - mr) <= 1)) telefono.menus.push(`${tag(m)}: márgenes ${ml}/${mr}`);
      for (const it of Array.from(m.querySelectorAll('[role=menuitem], [role=option], a, button'))) {
        const ir = it.getBoundingClientRect();
        if (visible(it) && ir.height < 44) telefono.menus.push(`${tag(it)} ${Math.round(ir.height)} px de alto`);
      }
    }
  }

  return {
    vw,
    telefono,
    sizes,
    weights,
    families,
    spacing,
    radii,
    shadows,
    motion,
    iconSizes,
    strokes,
    h1Count: h1.length,
    h1Size,
    skips: [...new Set(skips)],
    primaryAboveFold,
    unnamed,
    small,
    tinyText,
    textOverlap,
    reducedMotionRule: Array.from(document.styleSheets).some((s) => {
      try {
        return Array.from(s.cssRules).some((r) => r instanceof CSSMediaRule && /prefers-reduced-motion/.test(r.conditionText));
      } catch {
        return false;
      }
    }),
  };
}

async function focoVisible(page: Page) {
  // Tab hasta llegar a un control del contenido y mira si se nota el foco.
  for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return { ok: false, detalle: 'el tabulador no llega a ningún control' };
    const cs = getComputedStyle(el);
    const ring =
      (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1) || (cs.boxShadow !== 'none' && cs.boxShadow.includes('px'));
    return { ok: ring, detalle: `${el.tagName.toLowerCase()}.${el.className.toString().split(' ')[0]} outline ${cs.outlineStyle} ${cs.outlineWidth}` };
  });
}

mkdirSync(OUT, { recursive: true });

for (const mod of MODULOS) {
  if (SOLO && !SOLO.has(mod.clave)) continue;
  for (const vp of VIEWPORTS) {
    const stem = `${mod.clave}-${vp.w}`;
    test(`capataz ${stem}`, async ({ browser }) => {
      test.setTimeout(180_000);
      const entity = mod.entidad || 'ARTA';
      const host = entity === 'ARTA' ? 'arta.localhost' : 'auditorio.localhost';
      const phone = vp.w < 768;
      const context = await browser.newContext({
        viewport: { width: vp.w, height: vp.h },
        reducedMotion: 'no-preference',
        locale: LOCALE,
        isMobile: phone,
        hasTouch: phone,
        deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      page.setDefaultTimeout(15_000);
      await quietDevReload(page);
      await page.addInitScript((ent) => {
        try {
          localStorage.setItem('arta_entity', ent);
        } catch {
          /* nada */
        }
      }, entity);
      if (!mod.sinSesion) await context.addCookies([
        { name: 'arta_session', value: '1', domain: host, path: '/' },
        { name: 'arta_csrf', value: 'e2e-csrf-token', domain: host, path: '/' },
      ]);
      await mockApi(page, mod.sinSesion ? {} : { ...RICH_STUBS, '/auth/me': { user: mod.rol ? { ...RICH_USER, roleKey: mod.rol, permissions: [] } : RICH_USER } });
      // Sin la API no hay fotos subidas: una foto oscura de relleno, como la portada real de un evento.
      await page.route('**/uploads/**', (route) => {
        const n = [...route.request().url()].reduce((t, c) => t + c.charCodeAt(0), 0);
        return ARTE.length
          ? route.fulfill({ status: 200, contentType: 'image/jpeg', body: ARTE[n % ARTE.length] })
          : route.fulfill({ status: 200, contentType: 'image/png', body: FOTO });
      });
      await page.goto(`http://${host}:${PORT}${mod.ruta}`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
      await settle(page);
      await hideDevBadge(page);
      if (mod.estado) await mod.estado(page, phone).catch((e) => console.log(`${stem}: estado sin abrir (${String(e).slice(0, 80)})`));
      // Sin animaciones a medias en la captura.
      // Lo que entra con animación (menús, buscador) se termina antes de medir: si no, se mide a media opacidad.
      await page.evaluate(() =>
        document.getAnimations().forEach((a) => {
          try {
            if (a.effect?.getTiming().iterations !== Infinity) a.finish();
          } catch {
            /* nada */
          }
        }),
      );
      await page.addStyleTag({ content: '*,*::before,*::after{animation-play-state:paused!important}' });
      await page.screenshot({ path: join(OUT, `${stem}.png`) });
      const audit = clean(await page.evaluate(domAudit));
      const m = await page.evaluate(medir);
      const foco = phone ? { ok: true, detalle: 'teléfono: sin teclado' } : await focoVisible(page);
      const nota = calificar({ ...m, audit, foco });
      writeFileSync(join(OUT, `${stem}.json`), JSON.stringify({ modulo: mod.clave, ruta: mod.ruta, ancho: vp.w, ...nota, medicion: m }, null, 2));
      console.log(`${stem}: ${nota.total}/100  ${nota.categorias.map((c) => `${c.nombre} ${c.puntos}/${c.max}`).join(' · ')}`);
      await context.close();
    });
  }
}

test.afterAll(() => {
  writeFileSync(join(OUT, 'rubrica.json'), JSON.stringify(RUBRICA, null, 2));
});
