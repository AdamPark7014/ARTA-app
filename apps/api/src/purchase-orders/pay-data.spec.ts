import { adendumData, effectiveMethod, isClabe, payData, signatureData, signedHash } from './pay-data';

/** Formas de pago (minuta del 14-12-2026): las mismas reglas que la web, Android y iPhone. */
describe('pay-data', () => {
  const clabe = '002010077777777771';
  const wire = { payAccount: clabe, payBank: 'Banamex', payReference: 'Audio' };

  it('la CLABE lleva 18 dígitos y el último cuadra', () => {
    expect(isClabe('002 010 0777 7777 7771')).toBe(true);
    expect(isClabe('002010077777777772')).toBe(false);
    expect(isClabe('0020100777777777')).toBe(false);
  });

  it('efectivo no guarda cuenta, depósito pide la cuenta y transferencia pide todo', () => {
    expect(payData('EFECTIVO', wire)).toEqual({ payAccount: null, payBank: null, payReference: null });
    expect(payData('DEPOSITO', { payAccount: '1234 5678' })).toEqual({ payAccount: '12345678', payBank: null, payReference: null });
    expect(() => payData('DEPOSITO', { payAccount: '1234567' })).toThrow('número de cuenta');
    expect(payData('TRANSFERENCIA', wire)).toEqual(wire);
    expect(() => payData('TRANSFERENCIA', { ...wire, payAccount: '123' })).toThrow('CLABE');
    expect(() => payData('TRANSFERENCIA', { ...wire, payBank: ' ' })).toThrow('banco');
    expect(() => payData('TRANSFERENCIA', { ...wire, payReference: '' })).toThrow('concepto');
  });

  it('un addendum lleva su propia forma de pago; el de las apps 1.1.0 sigue entrando como transferencia', () => {
    const cash = adendumData('ADENDUM', { adendumPerson: 'Trío', adendumMethod: 'EFECTIVO', adendumAccount: clabe });
    expect(cash).toMatchObject({ adendumMethod: 'EFECTIVO', adendumAccount: null });
    const old = adendumData('ADENDUM', { adendumPerson: 'Trío', adendumAccount: 'BBVA 123' });
    expect(old).toMatchObject({ adendumMethod: null, adendumAccount: 'BBVA 123' });
    expect(effectiveMethod({ paymentMethod: 'ADENDUM', adendumMethod: null })).toBe('TRANSFERENCIA');
    expect(() => adendumData('ADENDUM', { adendumPerson: 'Trío', adendumMethod: 'CHEQUE' })).toThrow('efectivo');
    expect(() => adendumData('ADENDUM', { adendumPerson: 'Trío', adendumMethod: 'TRANSFERENCIA', adendumAccount: clabe })).toThrow('banco');
    // La carátula bancaria puede traer la cuenta.
    expect(
      adendumData('ADENDUM', { adendumPerson: 'Trío', adendumMethod: 'TRANSFERENCIA', adendumFileUrl: '/uploads/a.png' }),
    ).toMatchObject({ adendumAccount: null, adendumFileUrl: '/uploads/a.png' });
    expect(() => adendumData('ADENDUM', { adendumPerson: 'T', adendumMethod: 'EFECTIVO', adendumFileUrl: 'https://x.mx/a' })).toThrow('Archivo');
  });

  it('la firma pide nombre y trazo, y deja de valer si cambia lo firmado', () => {
    expect(() => signatureData(undefined)).toThrow('Firma de entregado');
    expect(() => signatureData({ signerName: 'Ana', imageDataUrl: 'data:image/svg+xml;base64,AAAA' })).toThrow('vuelve a firmar');
    const base = { eventId: 'e', vendorName: 'V', amount: 10, concept: 'c', paymentMethod: 'EFECTIVO' };
    expect(signedHash({ ...base, amount: '10.00' })).toBe(signedHash(base));
    expect(signedHash({ ...base, amount: 11 })).not.toBe(signedHash(base));
    expect(signedHash({ ...base, payAccount: '1' })).not.toBe(signedHash(base));
  });
});
