import PDFDocument = require('pdfkit');
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'fs';
import { join } from 'path';
import { uploadRoot } from '../uploads/upload-storage';
import { longDateEs } from './po-excel.service';
import { effectiveMethod } from './pay-data';

export type AdendumLetter = {
  id: string;
  amount: unknown;
  currency?: string | null;
  description?: string | null;
  paymentMethod?: string | null;
  adendumMethod?: string | null;
  adendumPerson?: string | null;
  adendumAccount?: string | null;
  adendumFileUrl?: string | null;
  payBank?: string | null;
  createdAt?: Date | null;
  lines?: Array<{ concept: string }>;
  authorizedBy?: { fullName?: string | null } | null;
};

const METHOD: Record<string, string> = { EFECTIVO: 'Efectivo', TRANSFERENCIA: 'Transferencia', DEPOSITO: 'Depósito' };
const M = 64;
const W = 612 - M * 2;
const INK = '#111114';
const MUTED = '#6b6b72';
const LINE = '#d9d9de';

const BRAND = [
  join(process.cwd(), 'assets', 'brand'),
  join(__dirname, '..', '..', 'assets', 'brand'),
  join(__dirname, '..', '..', '..', 'assets', 'brand'),
];
const brand = (name: string) => BRAND.map((d) => join(d, name)).find((p) => existsSync(p)) ?? null;

/** Helvetica solo sabe WinAnsi: un emoji tumbaría el PDF. */
const safe = (v: unknown) => String(v ?? '').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\n\x20-\x7E -ÿ]/g, '');

/** Renglones de la carta. En efectivo no hay datos bancarios que pedir. */
export function letterRows(a: AdendumLetter, eventName: string): { main: [string, string][]; bank: [string, string][] } {
  const method = effectiveMethod(a);
  const amount = Number(a.amount ?? 0).toLocaleString('es-MX', { style: 'currency', currency: a.currency || 'MXN' });
  const concept = (a.lines ?? []).map((l) => l.concept.trim()).filter(Boolean).join(' · ') || a.description?.trim() || '';
  const main: [string, string][] = [
    ['EVENTO', eventName],
    ['MONTO', `${amount} ${a.currency || 'MXN'}`],
    ['CONCEPTO', concept],
    ['MÉTODO', METHOD[method] ?? method],
  ];
  const name: [string, string] = ['NOMBRE', a.adendumPerson ?? ''];
  if (method === 'EFECTIVO') return { main: [...main, name], bank: [] };
  if (!a.adendumAccount) return { main, bank: [name, ['CUENTA', 'Ver carátula bancaria anexa']] };
  return { main, bank: [['BANCO', a.payBank ?? ''], [method === 'DEPOSITO' ? 'CUENTA' : 'CLABE', a.adendumAccount], name] };
}

/** «Addendum / Carta instrucción», con los renglones del formato que usa Arta (grupo Dashboard ARTA, 15-12-2026). */
export class AdendumPdfService {
  async generate(a: AdendumLetter, eventName: string): Promise<{ url: string }> {
    const dir = join(uploadRoot, 'sheet-pdfs');
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const name = `addendum-${a.id}.pdf`;
    const tmp = join(dir, `${name}.${process.pid}-${Date.now()}.tmp`);
    writeFileSync(tmp, await this.render(a, eventName));
    renameSync(tmp, join(dir, name));
    return { url: `/uploads/sheet-pdfs/${name}` };
  }

  render(a: AdendumLetter, eventName: string): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ size: 'LETTER', margin: M, info: { Title: `Addendum - ${safe(eventName)}`, Author: 'Arta Producciones' } });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      const logo = brand('arta-logo-ink.png');
      if (logo) doc.image(logo, M, 52, { height: 44 });
      doc.font('Helvetica').fontSize(10).fillColor(MUTED);
      doc.text(`Puebla, Pue.; a ${longDateEs(a.createdAt ?? new Date()).toLowerCase()}`, M, 66, { width: W, align: 'right' });

      doc.font('Helvetica-Bold').fontSize(18).fillColor(INK).text('ADDENDUM / CARTA INSTRUCCIÓN', M, 146, { width: W, align: 'center' });

      let y = 204;
      const row = ([label, value]: [string, string]) => {
        doc.font('Helvetica-Bold').fontSize(11).fillColor(INK).text(`${label}:`, M, y, { width: 92 });
        doc.font('Helvetica').fontSize(12);
        const text = safe(value) || ' ';
        const h = doc.heightOfString(text, { width: W - 100 });
        doc.text(text, M + 100, y - 1, { width: W - 100 });
        y += Math.max(h, 14) + 9;
        doc.moveTo(M, y).lineTo(M + W, y).lineWidth(0.5).strokeColor(LINE).stroke();
        y += 13;
      };
      const { main, bank } = letterRows(a, eventName);
      main.forEach(row);
      if (bank.length) {
        y += 18;
        doc.font('Helvetica-Bold').fontSize(11).fillColor(MUTED).text('DATOS BANCARIOS', M, y, { width: W });
        y += 28;
        bank.forEach(row);
      }
      if (a.authorizedBy?.fullName) {
        doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(`Autorizó: ${safe(a.authorizedBy.fullName)}`, M, y + 14, { width: W });
      }
      const footer = brand('arta-footer.png');
      if (footer) doc.image(footer, M, 792 - 64 - 48, { height: 48 });
      doc.end();
    });
  }
}
