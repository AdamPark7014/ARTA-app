#!/usr/bin/env node
/**
 * Capataz de diseño: lleva cada tamaño de letra, peso, esquina y espacio de los estilos del panel a la escala
 * cerrada de la rúbrica (e2e/audit/capataz-rubrica.ts). Con 50 mil líneas de estilos escritas en capas, la deriva
 * (13.5 px, 0.82rem, peso 650, esquina de 7, relleno de 14) no se arregla a mano: se arregla aquí y el capataz la
 * vuelve a medir.
 *
 *   node scripts/capataz-normaliza.mjs           # reescribe los archivos
 *   node scripts/capataz-normaliza.mjs --check   # solo cuenta lo que cambiaría (sale con 1 si hay algo)
 *
 * No toca el papel (hojas de formato, editores, sitio público; la vista previa de Studio es un iframe): tienen su propia tipografía.
 * Solo cambia valores sueltos en px o rem; lo que va con var(), calc(), clamp(), min() o max() se deja.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = new URL('../styles/', import.meta.url).pathname;
const SKIP = new Set(['_sheet.scss', '_sheet-excel.scss', '_formats.scss', '_mp-formatos.scss', 'sitio.scss']);
const CHECK = process.argv.includes('--check');

// Escala de letra (macOS + iOS): 11 · 12 · 13 · 15 · 17 · 20 · 28 · 34.
const LETRA = [11, 12, 13, 15, 17, 20, 28, 34];
// Esquinas: 4 · 6 · 8 · 10 · 14 · 20 · píldora.
const ESQUINA = [4, 6, 8, 10, 14, 20];
const PESO = { 100: 400, 200: 400, 300: 400, 400: 400, 450: 400, 500: 500, 550: 500, 560: 500, 600: 600, 650: 600, 700: 600, 750: 600, 800: 600, 900: 600, bold: 600, bolder: 600, lighter: 400 };

/** El más cercano; en empate, el menor (más denso, como macOS). */
const nearest = (v, scale) => scale.reduce((best, s) => (Math.abs(s - v) < Math.abs(best - v) ? s : best), scale[0]);
/** Rejilla de 4, con pares hasta 12 y ajustes ópticos de 1–2 px. */
const grid = (v) => {
  const a = Math.abs(v);
  if (a <= 2) return a;
  if (a <= 12) return Math.round(a / 2) * 2;
  return Math.round(a / 4) * 4;
};
const toPx = (n, unit) => (unit === 'rem' || unit === 'em' ? n * 16 : n);
const fmt = (n) => `${Number(n.toFixed(2))}px`;
const complex = (v) => /var\(|calc\(|clamp\(|min\(|max\(|env\(|#\{/.test(v);

const stats = { letra: 0, peso: 0, esquina: 0, espacio: 0 };

function mapValue(prop, value) {
  if (complex(value)) return value;
  if (prop === 'font-size') {
    return value.replace(/(\d*\.?\d+)(px|rem)\b/g, (m, n, u) => {
      const px = toPx(Number(n), u);
      const out = fmt(px < 11 ? 11 : nearest(px, LETRA));
      if (out !== m && out !== fmt(px)) stats.letra++;
      return out === fmt(px) ? m : out;
    });
  }
  if (prop === 'font-weight') {
    const k = value.trim();
    const to = PESO[k];
    if (to && String(to) !== k) {
      stats.peso++;
      return value.replace(k, String(to));
    }
    return value;
  }
  if (/radius$/.test(prop)) {
    return value.replace(/(\d*\.?\d+)(px|rem)\b/g, (m, n, u) => {
      const px = toPx(Number(n), u);
      if (px === 0 || px >= 99) return m;
      const out = nearest(px, ESQUINA);
      if (out === px) return m;
      stats.esquina++;
      return fmt(out);
    });
  }
  if (/^(padding|gap|row-gap|column-gap|padding-(top|right|bottom|left|inline|block)(-start|-end)?)$/.test(prop)) {
    return value.replace(/(-?)(\d*\.?\d+)(px|rem)\b/g, (m, sign, n, u) => {
      if (u === 'em') return m;
      const px = toPx(Number(n), u);
      const out = grid(px);
      if (Math.abs(out - px) < 0.01) return m;
      stats.espacio++;
      return `${sign}${fmt(out)}`;
    });
  }
  return value;
}

const DECL = /(^|[;{\s])((?:font-size|font-weight|border(?:-(?:top|bottom)-(?:left|right))?-radius|padding(?:-(?:top|right|bottom|left|inline|block)(?:-start|-end)?)?|gap|row-gap|column-gap))(\s*:\s*)([^;{}!]+)/g;

let changedFiles = 0;
for (const f of readdirSync(DIR).filter((n) => n.endsWith('.scss') && !SKIP.has(n))) {
  const path = join(DIR, f);
  const src = readFileSync(path, 'utf8');
  // Comentarios fuera: se reemplazan por marcas y se devuelven igual.
  const comments = [];
  const masked = src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (c) => {
    comments.push(c);
    return `\u0000${comments.length - 1}\u0000`;
  });
  const out = masked
    .replace(DECL, (m, pre, prop, colon, value) => `${pre}${prop}${colon}${mapValue(prop, value)}`)
    .replace(/\u0000(\d+)\u0000/g, (_, i) => comments[Number(i)]);
  if (out !== src) {
    changedFiles++;
    if (!CHECK) writeFileSync(path, out);
  }
}

// Tokens de letra de sis-base: la misma escala.
console.log(
  `${CHECK ? 'Cambiaría' : 'Cambió'} ${changedFiles} archivos: ${stats.letra} tamaños, ${stats.peso} pesos, ${stats.esquina} esquinas, ${stats.espacio} espacios.`,
);
if (CHECK && changedFiles) process.exit(1);
