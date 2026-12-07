import { BadRequestException, NotFoundException } from '@nestjs/common';
import { FileHandoffController } from './file-handoff.controller';
import {
  FileHandoffStore,
  HANDOFF_MAX_PER_USER,
  HANDOFF_TTL_MS,
  handoffFileName,
  looksLikePdf,
} from './file-handoff.store';

/**
 * PDF hechos en el navegador que la vista web de las apps (iPhone y Android)
 * no puede bajar como `blob:`: la web los sube y navega a una URL normal.
 */
describe('FileHandoff', () => {
  const pdf = Buffer.from('%PDF-1.7\n1 0 obj<<>>endobj\n%%EOF');
  const ana = { user: { id: 'u-ana' } };
  const beto = { user: { id: 'u-beto' } };

  function fakeRes() {
    const headers: Record<string, string> = {};
    let body: Buffer | undefined;
    return {
      headers,
      get body() {
        return body;
      },
      setHeader: (k: string, v: string) => {
        headers[k.toLowerCase()] = v;
      },
      send: (b: Buffer) => {
        body = b;
      },
    };
  }

  function setup() {
    let now = 1_000_000;
    const store = new FileHandoffStore(() => now);
    const ctrl = new FileHandoffController(store);
    return { store, ctrl, advance: (ms: number) => (now += ms) };
  }

  function upload(ctrl: FileHandoffController, req = ana, fileName = 'OC · Sin proveedor — Pasaje Siniestro.pdf') {
    return ctrl.create(req, { buffer: pdf, originalname: 'blob' } as Express.Multer.File, { fileName });
  }

  function tokenOf(url: string) {
    return url.split('/')[4];
  }

  it('sube el PDF y lo devuelve como adjunto con su nombre, con extensión .pdf en la ruta', () => {
    const { ctrl } = setup();
    const { url, fileName } = upload(ctrl);
    expect(fileName).toBe('OC · Sin proveedor — Pasaje Siniestro.pdf');
    expect(url).toMatch(/^\/api\/files\/handoff\/[A-Za-z0-9_-]{32}\/.+\.pdf$/);
    expect(decodeURIComponent(url.split('/').pop()!)).toBe(fileName);

    const res = fakeRes();
    ctrl.read(ana, res as any, tokenOf(url));
    expect(res.body?.equals(pdf)).toBe(true);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="OC  Sin proveedor  Pasaje Siniestro\.pdf"/);
    expect(res.headers['content-disposition']).toContain(`filename*=UTF-8''${encodeURIComponent(fileName)}`);
    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  it('se puede pedir más de una vez mientras no venza (iPhone lo pide dos veces)', () => {
    const { ctrl } = setup();
    const token = tokenOf(upload(ctrl).url);
    ctrl.read(ana, fakeRes() as any, token);
    const again = fakeRes();
    ctrl.read(ana, again as any, token);
    expect(again.body?.length).toBe(pdf.length);
  });

  it('otra persona no lo puede bajar', () => {
    const { ctrl } = setup();
    const token = tokenOf(upload(ctrl).url);
    expect(() => ctrl.read(beto, fakeRes() as any, token)).toThrow(NotFoundException);
  });

  it('vence a los 10 minutos', () => {
    const { ctrl, store, advance } = setup();
    const token = tokenOf(upload(ctrl).url);
    advance(HANDOFF_TTL_MS - 1);
    expect(store.get(token, 'u-ana')).not.toBeNull();
    advance(1);
    expect(() => ctrl.read(ana, fakeRes() as any, token)).toThrow(NotFoundException);
    expect(store.size).toBe(0);
  });

  it('guarda pocos por persona: los más viejos se van', () => {
    const { ctrl, store } = setup();
    const tokens = Array.from({ length: HANDOFF_MAX_PER_USER + 2 }, () => tokenOf(upload(ctrl).url));
    upload(ctrl, beto);
    expect(store.get(tokens[0], 'u-ana')).toBeNull();
    expect(store.get(tokens[1], 'u-ana')).toBeNull();
    expect(store.get(tokens[tokens.length - 1], 'u-ana')).not.toBeNull();
    expect(store.size).toBe(HANDOFF_MAX_PER_USER + 1);
  });

  it('rechaza lo que no es PDF y las subidas vacías', () => {
    const { ctrl } = setup();
    const html = { buffer: Buffer.from('<html><script>alert(1)</script>'), originalname: 'x.pdf' } as Express.Multer.File;
    expect(() => ctrl.create(ana, html, { fileName: 'x.pdf' })).toThrow(BadRequestException);
    expect(() => ctrl.create(ana, undefined, {})).toThrow(BadRequestException);
  });

  it('limpia el nombre: sin rutas ni caracteres raros, siempre .pdf', () => {
    expect(handoffFileName('../../etc/passwd')).toBe('.. .. etc passwd.pdf');
    expect(handoffFileName('a"b<c>.PDF')).toBe('a b c.pdf');
    expect(handoffFileName('')).toBe('documento.pdf');
    expect(handoffFileName('x'.repeat(300)).length).toBe(124);
    expect(looksLikePdf(Buffer.from('%PDF-1.4'))).toBe(true);
    expect(looksLikePdf(Buffer.from('PK\u0003\u0004'))).toBe(false);
  });
});
