import { BadRequestException } from '@nestjs/common';
import * as ExcelJS from 'exceljs';

/** Excel de Administración: caben en la base, que se respalda cada noche, y nunca quedan en un enlace público. */
export const MAX_ADMIN_FILE = 10 * 1024 * 1024;
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** «Pagos  enero/2027.XLSX» → «Pagos enero 2027.xlsx». */
export function excelName(raw: string | undefined | null): string {
  const base = (raw ?? '')
    .normalize('NFC')
    .trim()
    .replace(/\.xlsx$/i, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  if (!base) throw new BadRequestException('Escribe el nombre del Excel');
  return `${base}.xlsx`;
}

/** Multer lee el nombre en latin1: «Póliza» llegaba como «PÃ³liza». */
export function uploadedName(raw: string): string {
  const utf8 = Buffer.from(raw, 'latin1').toString('utf8');
  return utf8.includes('\uFFFD') ? raw : utf8;
}

/** Un xlsx de verdad: abre con exceljs. Uno con contraseña o renombrado se rechaza antes de reemplazar al bueno. */
export async function assertExcel(buffer: Buffer | undefined): Promise<void> {
  if (!buffer?.length) throw new BadRequestException('Elige un archivo de Excel');
  if (buffer.length > MAX_ADMIN_FILE) throw new BadRequestException('El Excel pesa más de 10 MB');
  try {
    if (buffer.readUInt32BE(0) !== 0x504b0304) throw new Error('no es zip');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as never);
    if (!wb.worksheets.length) throw new Error('sin hojas');
  } catch {
    throw new BadRequestException('Ese archivo no es un Excel (.xlsx) que se pueda abrir');
  }
}

/** Excel nuevo con los encabezados del control de pagos, listo para llenar. */
export async function blankWorkbook(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Pagos', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'Evento', width: 32 },
    { header: 'Concepto', width: 36 },
    { header: 'Monto', width: 16, style: { numFmt: '"$"#,##0.00' } },
    { header: 'De qué caja salió', width: 20 },
    { header: 'A quién se le debe', width: 28 },
    { header: 'Quién entregó', width: 24 },
    { header: 'Fecha de entrega', width: 18, style: { numFmt: 'dd/mm/yyyy' } },
  ];
  ws.getRow(1).font = { bold: true };
  return Buffer.from(await wb.xlsx.writeBuffer());
}
