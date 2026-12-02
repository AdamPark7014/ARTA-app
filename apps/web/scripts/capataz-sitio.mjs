#!/usr/bin/env node
/**
 * Capataz de diseño, sitio público (styles/sitio.scss): escala cerrada de letra de landing y espacios en rejilla
 * de 4. El capataz de C:\dev mide en cada pantalla ≤ 10 tamaños de letra, cuerpo de 15–20 px y ≥ 70 % de espacios
 * en rejilla de 4; con clamp() libres salían 17 tamaños (61.4, 98.5…) y 41 % en rejilla.
 *
 *   node scripts/capataz-sitio.mjs          # reescribe
 *   node scripts/capataz-sitio.mjs --check  # cuenta lo que cambiaría
 *
 * Letra: los títulos con clamp() pasan a un escalón `--sa-t-N` que cambia por pantalla en `.sa` (fijo en cada
 * ancho); lo fijo va a 13 · 15 · 17 · 20 · 24.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = new URL('../styles/sitio.scss', import.meta.url).pathname;
const CHECK = process.argv.includes('--check');
const TITULOS = [20, 24, 32, 40, 56, 72];
const FIJOS = [13, 15, 17, 20, 24, 32, 40];
const nearest = (v, s) => s.reduce((b, x) => (Math.abs(x - v) < Math.abs(b - v) ? x : b), s[0]);
const px = (n, u) => (u === 'rem' || u === 'em' ? n * 16 : u === 'vw' || u === 'vh' ? null : n);
const grid = (v) => { const a = Math.abs(v); if (a <= 2) return a; return Math.max(4, Math.round(a / 4) * 4); };
const fmt = (n) => `${Number(n.toFixed(2))}px`;
const stats = { letra: 0, espacio: 0 };

function fontSize(value) {
  const c = value.match(/^clamp\(([^,]+),([^,]+),([^)]+)\)$/);
  if (c) {
    const m = c[3].trim().match(/^(\d*\.?\d+)(px|rem)$/);
    if (!m) return value;
    const max = px(Number(m[1]), m[2]);
    stats.letra++;
    if (max < 19) return '17px';
    return `var(--sa-t-${nearest(max, TITULOS)})`;
  }
  const m = value.match(/^(\d*\.?\d+)(px|rem)$/);
  if (!m) return value;
  const v = px(Number(m[1]), m[2]);
  const out = fmt(v <= 13.5 ? 13 : nearest(v, FIJOS));
  if (out !== fmt(v)) stats.letra++;
  return out;
}

function space(value) {
  if (/var\(|calc\(|#\{|env\(/.test(value)) return value;
  return value.replace(/(-?\d*\.?\d+)(px|rem)\b/g, (m, n, u) => {
    const v = px(Number(n), u);
    if (v === null) return m;
    const g = grid(v) * Math.sign(v || 1);
    if (Math.abs(g - v) < 0.01) return m;
    stats.espacio++;
    return fmt(g);
  });
}

const SPACE = /^(margin|padding|gap|row-gap|column-gap)(-(top|right|bottom|left|inline|block)(-(start|end))?)?$/;
let src = readFileSync(FILE, 'utf8');
const out = src.replace(/^(\s*)([a-z-]+)\s*:\s*([^;{}]+);/gm, (all, ind, prop, val) => {
  const v = val.trim();
  let nv = v;
  if (prop === 'font-size') nv = fontSize(v);
  else if (SPACE.test(prop)) nv = space(v);
  return nv === v ? all : `${ind}${prop}: ${nv};`;
});
console.log(`letra ${stats.letra} · espacios ${stats.espacio}`);
if (!CHECK) writeFileSync(FILE, out);
else process.exit(stats.letra + stats.espacio ? 1 : 0);
