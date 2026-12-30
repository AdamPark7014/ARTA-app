import { BadRequestException } from '@nestjs/common';
import { createHash } from 'crypto';

/**
 * Cómo se paga una solicitud (minuta del 14-12-2026, confirmada por Adam el 30-12-2026): efectivo, transferencia
 * o depósito. Cheque, tarjeta y otro solo quedan en órdenes viejas.
 *  - Efectivo no pide cuenta.
 *  - Depósito pide el número de cuenta.
 *  - Transferencia pide CLABE, banco y concepto.
 */
export const PAY_METHODS = ['EFECTIVO', 'TRANSFERENCIA', 'DEPOSITO'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

export function isPayMethod(v: unknown): v is PayMethod {
  return typeof v === 'string' && (PAY_METHODS as readonly string[]).includes(v);
}

/** Cómo sale el dinero de verdad: en un addendum manda `adendumMethod` (los viejos eran transferencia). */
export function effectiveMethod(po: { paymentMethod?: string | null; adendumMethod?: string | null }): string {
  if (po.paymentMethod === 'ADENDUM') return po.adendumMethod || 'TRANSFERENCIA';
  return po.paymentMethod || 'TRANSFERENCIA';
}

export function needsProof(po: { paymentMethod?: string | null; adendumMethod?: string | null }): boolean {
  return effectiveMethod(po) !== 'EFECTIVO';
}

export const onlyDigits = (v?: string | null) => (v ?? '').replace(/\D/g, '');

/** CLABE mexicana: 18 dígitos y el último es de control (pesos 3-7-1). Atrapa un dígito mal copiado. */
export function isClabe(v?: string | null): boolean {
  const d = onlyDigits(v);
  if (d.length !== 18) return false;
  const sum = [...d.slice(0, 17)].reduce((s, c, i) => s + ((Number(c) * [3, 7, 1][i % 3]) % 10), 0);
  return (10 - (sum % 10)) % 10 === Number(d[17]);
}

const text = (v: string | null | undefined, max: number) => v?.trim().slice(0, max) || null;

export type PayFields = {
  payAccount?: string | null;
  payBank?: string | null;
  payReference?: string | null;
};

/** Cuenta, banco y concepto de una solicitud nueva, ya revisados. En efectivo no se guarda nada. */
export function payData(method: PayMethod, f: PayFields) {
  if (method === 'EFECTIVO') return { payAccount: null, payBank: null, payReference: null };
  if (method === 'DEPOSITO') {
    return { payAccount: depositAccount(f.payAccount), payBank: text(f.payBank, 80), payReference: null };
  }
  const payBank = text(f.payBank, 80);
  const payReference = text(f.payReference, 120);
  const payAccount = clabe(f.payAccount);
  if (!payBank) throw new BadRequestException('Escribe el banco de la transferencia');
  if (!payReference) throw new BadRequestException('Escribe el concepto de la transferencia');
  return { payAccount, payBank, payReference };
}

function clabe(v?: string | null): string {
  if (!isClabe(v)) throw new BadRequestException('La CLABE no es válida: son 18 dígitos, revísala con quien te la dio');
  return onlyDigits(v);
}

function depositAccount(v?: string | null): string {
  const d = onlyDigits(v);
  if (d.length < 8 || d.length > 20) throw new BadRequestException('Escribe el número de cuenta para el depósito');
  return d;
}

export type AdendumFields = {
  adendumPerson?: string | null;
  adendumAccount?: string | null;
  adendumFileUrl?: string | null;
  adendumFileName?: string | null;
  adendumMethod?: string | null;
  payBank?: string | null;
};

const NO_ADENDUM = {
  adendumPerson: null,
  adendumAccount: null,
  adendumFileUrl: null,
  adendumFileName: null,
  adendumMethod: null,
};

/**
 * Datos del addendum según el formato «Addendum / Carta instrucción» que mandó el cliente: nombre, banco y CLABE,
 * o la carátula bancaria en su lugar. En otra forma de pago no se guardan.
 */
export function adendumData(paymentMethod: string | null | undefined, body: AdendumFields) {
  if (paymentMethod !== 'ADENDUM') return NO_ADENDUM;
  const person = text(body.adendumPerson, 160);
  if (!person) throw new BadRequestException('El addendum necesita el nombre de quien recibe el pago');
  const fileUrl = body.adendumFileUrl?.trim() || null;
  if (fileUrl && !/^\/uploads\/[\w./-]+$/.test(fileUrl)) throw new BadRequestException('Archivo del addendum no válido');
  const adendumFileName = text(body.adendumFileName, 200);
  const base = { adendumPerson: person, adendumFileUrl: fileUrl, adendumFileName };
  // Las apps 1.1.0 no mandan la forma de pago: su cuenta se acepta como venía.
  if (!body.adendumMethod) {
    const account = text(body.adendumAccount, 80);
    if (!account) throw new BadRequestException('El addendum necesita la cuenta de quien recibe el pago');
    return { ...base, adendumAccount: account, adendumMethod: null };
  }
  if (!isPayMethod(body.adendumMethod)) {
    throw new BadRequestException('El addendum se paga en efectivo, transferencia o depósito');
  }
  const method = body.adendumMethod;
  if (method === 'EFECTIVO') return { ...base, adendumAccount: null, adendumMethod: method, payBank: null };
  const payBank = text(body.payBank, 80);
  if (!onlyDigits(body.adendumAccount) && fileUrl) return { ...base, adendumAccount: null, adendumMethod: method, payBank };
  const adendumAccount = method === 'TRANSFERENCIA' ? clabe(body.adendumAccount) : depositAccount(body.adendumAccount);
  if (method === 'TRANSFERENCIA' && !payBank) throw new BadRequestException('Escribe el banco del addendum');
  return { ...base, adendumAccount, adendumMethod: method, payBank };
}

/** Huella de lo que se firma de entregado: si algo de esto cambia, la firma vieja ya no vale. */
export function signedHash(o: {
  eventId: string;
  vendorName?: string | null;
  amount: unknown;
  concept?: string | null;
  paymentMethod?: string | null;
  payAccount?: string | null;
  payBank?: string | null;
  payReference?: string | null;
}): string {
  const data = [
    o.eventId,
    o.vendorName?.trim() ?? '',
    Number(o.amount).toFixed(2),
    o.concept?.trim() ?? '',
    o.paymentMethod ?? '',
    o.payAccount ?? '',
    o.payBank ?? '',
    o.payReference ?? '',
  ];
  return createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

/** Firma dibujada o con nombre, como la manda el panel: PNG o SVG en data URL, con tope. */
export function signatureData(sig: { signerName?: string; imageDataUrl?: string } | null | undefined) {
  const signerName = sig?.signerName?.trim();
  const imageDataUrl = sig?.imageDataUrl?.trim();
  if (!signerName || !imageDataUrl) throw new BadRequestException('Firma de entregado antes de mandarla a autorizar');
  if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(imageDataUrl) || imageDataUrl.length > 400_000) {
    throw new BadRequestException('La firma no es válida: vuelve a firmar');
  }
  return { signerName: signerName.slice(0, 160), imageDataUrl };
}
