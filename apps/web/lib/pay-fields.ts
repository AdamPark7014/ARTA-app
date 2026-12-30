/** Datos de pago de una orden o un addendum. Las reglas mandan en la API (`purchase-orders/pay-data.ts`). */
export const PAY_METHODS = ['TRANSFERENCIA', 'DEPOSITO', 'EFECTIVO'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const PAY_METHOD_LABELS: Record<PayMethod, string> = {
  TRANSFERENCIA: 'Transferencia',
  DEPOSITO: 'Depósito',
  EFECTIVO: 'Efectivo',
};

export function isPayMethod(v: unknown): v is PayMethod {
  return typeof v === 'string' && (PAY_METHODS as readonly string[]).includes(v);
}

export type PayValue = { method: string; account: string; bank: string; reference: string };

export const onlyDigits = (v: string) => v.replace(/\D/g, '');

/** CLABE: 18 dígitos y el último es de control (pesos 3-7-1). */
export function isClabe(v: string): boolean {
  const d = onlyDigits(v);
  if (d.length !== 18) return false;
  const sum = [...d.slice(0, 17)].reduce((s, c, i) => s + ((Number(c) * [3, 7, 1][i % 3]) % 10), 0);
  return (10 - (sum % 10)) % 10 === Number(d[17]);
}

const BANKS: Record<string, string> = {
  '002': 'Banamex',
  '012': 'BBVA',
  '014': 'Santander',
  '021': 'HSBC',
  '030': 'BanBajío',
  '036': 'Inbursa',
  '042': 'Mifel',
  '044': 'Scotiabank',
  '058': 'Banregio',
  '062': 'Afirme',
  '072': 'Banorte',
  '127': 'Banco Azteca',
  '137': 'BanCoppel',
  '638': 'Nu México',
  '646': 'STP',
  '722': 'Mercado Pago',
};

/** Los tres primeros dígitos de la CLABE dicen el banco: un campo menos que escribir. */
export function bankOfClabe(v: string): string {
  const d = onlyDigits(v);
  return d.length >= 3 ? (BANKS[d.slice(0, 3)] ?? '') : '';
}

export type PayProblem = { field: 'account' | 'bank' | 'reference'; text: string } | null;

/** Lo primero que falta. Con carátula bancaria (addendum) la cuenta puede ir en la imagen. */
export function payProblem(v: PayValue, opts: { reference: boolean; hasFile?: boolean }): PayProblem {
  if (v.method !== 'TRANSFERENCIA' && v.method !== 'DEPOSITO') return null;
  const digits = onlyDigits(v.account);
  if (opts.hasFile && !digits) return null;
  if (v.method === 'DEPOSITO') {
    return digits.length < 8 || digits.length > 20 ? { field: 'account', text: 'Escribe el número de cuenta' } : null;
  }
  if (digits.length !== 18) return { field: 'account', text: 'La CLABE lleva 18 dígitos' };
  if (!isClabe(digits)) return { field: 'account', text: 'Un dígito de la CLABE no cuadra: revísala' };
  if (!v.bank.trim()) return { field: 'bank', text: 'Escribe el banco' };
  if (opts.reference && !v.reference.trim()) return { field: 'reference', text: 'Escribe el concepto de la transferencia' };
  return null;
}
