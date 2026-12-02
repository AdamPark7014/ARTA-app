import type { AuditResult } from './dom-audit';

/**
 * Rúbrica del capataz de diseño (01-12-2026). Cada regla sale de medir sistemas de referencia con REA en modo
 * «solo lo que ve un visitante» y de leer su código abierto:
 *
 *  - macOS / Human Interface Guidelines: letra del sistema, escala corta (11, 12, 13, 15, 17, 22, 28), tres pesos,
 *    grises con transparencia, color del sistema solo para acción y estado, esquinas 6/10/12, movimiento ≤ 0.35 s.
 *  - Linear (medido el 01-12): Inter, cuerpo 13/12, títulos 20/40/56 con interletra negativa, pesos 400/510/590,
 *    bordes de 0.5–1 px al 8 % de opacidad, espacios 4/6/8/12/16/24, transiciones de 0.1–0.2 s.
 *  - Things (medido): letra del sistema, 13/15/20, dos grises de texto, sombra única 0 2 8 al 10 %.
 *  - Odoo 18 (primary_variables.scss): letra del sistema a 14 px, tres pesos (400/500/700), un solo color de acción,
 *    espaciador de 16 y paso de formulario de 5, botones de estadística de 44 px, la misma barra de control en cada
 *    vista (migas + acciones + búsqueda).
 *
 * Cada categoría arranca con su máximo y pierde puntos por falta medida. El total es la suma (máximo 100).
 */

export const ESCALA_LETRA = [11, 12, 13, 14, 15, 17, 20, 22, 26, 28, 34];
export const PESOS = ['400', '500', '600', '700'];
export const ICONOS = [12, 16, 20, 22];
export const RADIOS = ['4', '6', '8', '10', '12', '14', '16', '20', 'pill'];

export const RUBRICA = [
  { nombre: 'Tipografía', max: 15, regla: `Tamaños de la escala ${ESCALA_LETRA.join('/')}, máximo 7 por pantalla; pesos ${PESOS.join('/')}, máximo 3; una familia; nada menor a 11 px.` },
  { nombre: 'Jerarquía', max: 10, regla: 'Un solo h1, títulos sin brincar niveles, máximo 3 tamaños grandes (20 px o más) y un botón principal a la vista.' },
  { nombre: 'Color', max: 10, regla: 'Todo texto con contraste AA (4.5:1, o 3:1 en grande).' },
  { nombre: 'Iconografía', max: 10, regla: `Iconos de ${ICONOS.join('/')} px (como SF Symbols: chico, normal, barra, cuadro de módulo) y un solo grosor de trazo.` },
  { nombre: 'Espaciado', max: 10, regla: 'Rellenos y separaciones en rejilla de 4 (pares hasta 12; ajustes ópticos de 1–2 px).' },
  { nombre: 'Movimiento', max: 5, regla: 'Transiciones de 0.4 s o menos y respeto a «reducir movimiento».' },
  { nombre: 'Accesibilidad', max: 15, regla: 'Todo control con nombre, foco visible con teclado, objetivos de 24 px en escritorio.' },
  { nombre: 'Consistencia', max: 15, regla: `Esquinas de ${RADIOS.join('/')} y máximo 5 distintas; máximo 4 sombras distintas.` },
  { nombre: 'Cortes y teléfono', max: 10, regla: 'Sin scroll lateral, sin texto cortado, sin recortes, sin controles ni textos encimados; en teléfono, toques de 44 px y menús como hoja de iOS (márgenes iguales de 8 a 16, renglones de 44). En teléfono, además: tarjetas a 16 px de la orilla con relleno de 16 o menos, ninguna de más de 30 % de la pantalla, una sola tinta, sin degradados y cifras de 28 px como máximo.' },
] as const;

export type Telefono = {
  margenes: Record<string, string[]>;
  rellenos: Record<string, string[]>;
  enormes: string[];
  tintas: string[];
  degradados: string[];
  cifras: string[];
  menus: string[];
};

export type Medicion = {
  vw: number;
  telefono?: Telefono;
  sizes: Record<string, string[]>;
  weights: Record<string, string[]>;
  families: Record<string, string[]>;
  spacing: Record<string, string[]>;
  radii: Record<string, string[]>;
  shadows: Record<string, string[]>;
  motion: Record<string, string[]>;
  iconSizes: Record<string, string[]>;
  strokes: Record<string, string[]>;
  h1Count: number;
  h1Size: number;
  skips: string[];
  primaryAboveFold: string[];
  unnamed: string[];
  small: string[];
  tinyText: string[];
  textOverlap: string[];
  reducedMotionRule: boolean;
  audit: AuditResult;
  foco: { ok: boolean; detalle: string };
};

type Falta = { regla: string; menos: number; donde?: string };

const MONO = /mono|menlo|consolas|courier|sf mono/i;
// Ajustes ópticos de 1–2 px se permiten (Apple y Linear los usan para centrar a ojo).
const onGrid = (v: number) => v <= 2 || (v <= 12 ? Math.abs(v - Math.round(v / 2) * 2) < 0.05 : Math.abs(v % 4) < 0.05);

export function calificar(m: Medicion) {
  const cats = RUBRICA.map((r) => ({ nombre: r.nombre, max: r.max, faltas: [] as Falta[] }));
  const add = (i: number, regla: string, menos: number, donde?: string[]) =>
    cats[i].faltas.push({ regla, menos, donde: donde?.slice(0, 3).join(' | ') });
  const phone = m.vw < 768;

  // 1 · Tipografía
  for (const [s, where] of Object.entries(m.sizes)) {
    if (!ESCALA_LETRA.includes(Number(s))) add(0, `tamaño ${s}px fuera de la escala`, 2, where);
  }
  const nSizes = Object.keys(m.sizes).length;
  if (nSizes > 7) add(0, `${nSizes} tamaños de letra (máximo 7)`, 2 * (nSizes - 7));
  for (const [w, where] of Object.entries(m.weights)) if (!PESOS.includes(w)) add(0, `peso ${w} fuera del sistema`, 2, where);
  const nW = Object.keys(m.weights).length;
  if (nW > 3) add(0, `${nW} pesos (máximo 3)`, 2 * (nW - 3));
  const fams = Object.keys(m.families).filter((f) => !MONO.test(f));
  if (fams.length > 1) add(0, `${fams.length} familias: ${fams.join(', ')}`, 3 * (fams.length - 1));
  if (m.tinyText.length) add(0, `${m.tinyText.length} textos de menos de 11 px`, Math.min(5, m.tinyText.length), m.tinyText);

  // 2 · Jerarquía
  if (m.h1Count !== 1) add(1, `${m.h1Count} títulos h1 (debe haber uno)`, 5);
  for (const k of m.skips) add(1, `títulos que brincan un nivel (${k})`, 2);
  const display = Object.keys(m.sizes).filter((s) => Number(s) >= 20);
  if (display.length > 3) add(1, `${display.length} tamaños grandes (${display.join(', ')}); máximo 3`, 2 * (display.length - 3));
  if (m.primaryAboveFold.length > 1)
    add(1, `${m.primaryAboveFold.length} botones principales a la vista`, 3 * (m.primaryAboveFold.length - 1), m.primaryAboveFold);

  // 3 · Color
  const contrast = m.audit.contrast.filter((c) => !c.justified);
  for (const c of contrast) add(2, `contraste bajo ${c.detail || ''}`.trim(), c.kind === 'contrast?' ? 1 : 2, [`${c.path} «${c.text || ''}»`]);

  // 4 · Iconografía
  for (const [s, where] of Object.entries(m.iconSizes)) if (!ICONOS.includes(Number(s))) add(3, `icono de ${s}px fuera del sistema`, 2, where);
  for (const fam of [false, true]) {
    const ks = Object.keys(m.strokes).filter((k) => k.startsWith('cuadro ') === fam);
    if (ks.length > 1) add(3, `${ks.length} grosores de trazo${fam ? ' en cuadros de módulo' : ''}: ${ks.join(', ')}`, 3 * (ks.length - 1), ks.flatMap((k) => m.strokes[k].slice(0, 1)));
  }

  // 5 · Espaciado
  for (const [s, where] of Object.entries(m.spacing)) if (!onGrid(Number(s))) add(4, `espacio de ${s}px fuera de la rejilla`, 1, where);

  // 6 · Movimiento
  for (const [d, where] of Object.entries(m.motion)) if (Number(d) > 400) add(5, `transición de ${d} ms`, 2, where);
  if (!m.reducedMotionRule) add(5, 'no respeta «reducir movimiento»', 3);

  // 7 · Accesibilidad
  if (m.unnamed.length) add(6, `${m.unnamed.length} controles sin nombre`, 2 * m.unnamed.length, m.unnamed);
  if (!phone && m.small.length) add(6, `${m.small.length} controles de menos de 24 px`, m.small.length, m.small);
  if (!m.foco.ok) add(6, `foco invisible con teclado (${m.foco.detalle})`, 5);

  // 8 · Consistencia
  for (const [r, where] of Object.entries(m.radii)) if (!RADIOS.includes(r)) add(7, `esquina de ${r}px fuera del sistema`, 1, where);
  const nR = Object.keys(m.radii).length;
  if (nR > 5) add(7, `${nR} esquinas distintas (máximo 5)`, 2 * (nR - 5));
  const nS = Object.keys(m.shadows).length;
  if (nS > 4) add(7, `${nS} sombras distintas (máximo 4)`, 2 * (nS - 4));

  // 9 · Cortes y teléfono
  if (m.audit.hscroll) add(8, 'scroll lateral', 5, [m.audit.hscroll.detail || '']);
  for (const t of m.audit.text.filter((i) => !i.justified)) add(8, `texto cortado (${t.kind})`, 1, [`${t.path} «${t.text || ''}»`]);
  for (const c of m.audit.clip.filter((i) => !i.justified)) add(8, `recorte (${c.kind})`, 1, [c.path]);
  // Lo que pasa por debajo de una barra fija (barra inferior, barra de arriba) al desplazar no es encimado.
  const fixedBar = /bnav|topbar|toolbar--sticky/;
  for (const o of m.audit.overlap.filter((i) => !i.justified && !fixedBar.test(`${i.path} ${i.detail || ''}`)))
    add(8, o.kind === 'occluded' ? 'control tapado' : 'controles encimados', 2, [`${o.path} ${o.detail || ''}`]);
  for (const t of m.textOverlap) add(8, 'texto encima de otro texto', 2, [t]);
  if (phone && m.small.length) add(8, `${m.small.length} toques de menos de 44 px`, m.small.length, m.small);

  // 10 · Teléfono (iOS): las faltas caen en la categoría de lo que miden.
  const t = m.telefono;
  if (phone && t) {
    for (const [l, where] of Object.entries(t.margenes)) if (l !== '16') add(4, `tarjeta con margen lateral de ${l}px (iOS: 16)`, 2, where);
    for (const [p, where] of Object.entries(t.rellenos)) add(4, `tarjeta con relleno de ${p}px en teléfono (máximo 16)`, 1, where);
    if (t.enormes.length) add(7, `${t.enormes.length} tarjetas que ocupan más de 30 % de la pantalla`, 3 * t.enormes.length, t.enormes);
    if (t.tintas.length > 1) add(7, `${t.tintas.length} tarjetas oscuras en una pantalla clara (máximo 1)`, 2 * (t.tintas.length - 1), t.tintas);
    if (t.degradados.length) add(7, `${t.degradados.length} tarjetas con degradado en teléfono (iOS es plano)`, 2 * t.degradados.length, t.degradados);
    if (t.cifras.length) add(0, `${t.cifras.length} cifras de más de 28 px en teléfono`, 2 * Math.min(3, t.cifras.length), t.cifras);
    if (t.menus.length) add(8, `menú del teléfono fuera de forma (${t.menus.length})`, Math.min(6, 2 * t.menus.length), t.menus);
  }

  const categorias = cats.map((c) => {
    const menos = c.faltas.reduce((a, f) => a + f.menos, 0);
    return { nombre: c.nombre, max: c.max, puntos: Math.max(0, c.max - menos), faltas: c.faltas };
  });
  return { total: categorias.reduce((a, c) => a + c.puntos, 0), categorias };
}
