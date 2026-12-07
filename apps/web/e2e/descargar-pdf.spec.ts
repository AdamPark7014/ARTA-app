import { expect, test, type Page } from '@playwright/test';

import { mockAuthenticatedApi, seedSession } from './support/mock-api';

/**
 * «Descargar PDF» de una orden de compra, en todas partes (07-12-2026).
 *
 * Adam, literal: «le puse descargar pdf y no se descargó, esas cosas no deberían
 * pasar». Fue en la app del iPhone: el PDF se arma en el navegador y se bajaba
 * con un enlace `blob:`, que WKWebView (iPhone) y el WebView de Android no
 * saben bajar. En el navegador sigue igual; dentro de las apps el PDF se sube a
 * `POST /api/files/handoff` y se abre la URL que devuelve, que las dos apps ya
 * muestran con su vista previa del sistema.
 */

const EVENT = { id: 'evt-e2e-1', name: 'Pasaje Siniestro', entity: 'ARTA', status: 'ACTIVE' };

// La de la captura de Adam: pagada, sin proveedor, $320.
const PO = {
  id: 'po-1',
  eventId: EVENT.id,
  eventName: EVENT.name,
  event: EVENT,
  rubro: 'audio',
  vendorName: null,
  status: 'PAID',
  paymentMethod: 'TRANSFERENCIA',
  amount: 320,
  ageDays: 0,
  description: 'Audio del pasaje',
  lines: [{ id: 'l-1', concept: 'Microfonía', qty: 1, unitPrice: 320 }],
  proofs: [],
  createdById: 'usr-e2e-logi',
  createdBy: { fullName: 'Beto Sandoval' },
  createdAt: '2026-09-07T16:00:00.000Z',
  authorizedBy: { fullName: 'Ana Robles' },
  authorizedAt: '2026-09-08T16:00:00.000Z',
  paidAt: '2026-09-09T16:00:00.000Z',
};

const APP_UA_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 ArtaApp/1.0.6 (iOS 18.1; iPhone)';
const APP_UA_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36 ArtaApp/1.0.7 (Android 14; test)';

async function setup(page: Page, baseURL: string) {
  await seedSession(page, baseURL);
  await mockAuthenticatedApi(page, {
    '/analytics/purchase-orders': { orders: [PO] },
    [`/purchase-orders/event/${EVENT.id}`]: [PO],
    [`/purchase-orders/${PO.id}`]: PO,
    [`/purchase-orders/${PO.id}/history`]: [],
  });
}

test.describe('Descargar PDF de la orden · navegador', () => {
  test('baja el PDF directo, con nombre de la orden, sin pasar por el servidor', async ({ page, baseURL }) => {
    await setup(page, baseURL!);
    let uploaded = false;
    await page.route('**/api/files/handoff', (route) => {
      uploaded = true;
      return route.abort();
    });
    await page.goto(`/purchase-orders/${PO.id}`);
    await expect(page.getByRole('heading', { name: 'Sin proveedor', level: 1 })).toBeVisible();

    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar PDF' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('OC-Pasaje-Siniestro-proveedor.pdf');
    const bytes = await streamBytes(file);
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
    expect(uploaded).toBe(false);
    await expect(page.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
  });
});

for (const [platform, ua] of [
  ['iPhone', APP_UA_IOS],
  ['Android', APP_UA_ANDROID],
] as const) {
  test.describe(`Descargar PDF de la orden · app de ${platform}`, () => {
    test.use({ userAgent: ua, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('sube el PDF y abre su URL del mismo dominio, que la app muestra', async ({ page, baseURL }) => {
      await setup(page, baseURL!);
      const sent: { body: Buffer; csrf: string | undefined; type: string | undefined }[] = [];
      const url = '/api/files/handoff/tok-e2e/OC-Pasaje-Siniestro-proveedor.pdf';
      await page.route('**/api/files/handoff', async (route) => {
        const req = route.request();
        sent.push({ body: req.postDataBuffer() ?? Buffer.alloc(0), csrf: req.headers()['x-csrf-token'], type: req.headers()['content-type'] });
        await route.fulfill({ json: { url, fileName: 'OC-Pasaje-Siniestro-proveedor.pdf' } });
      });
      const opened: string[] = [];
      await page.route('**/api/files/handoff/*/*', async (route) => {
        opened.push(new URL(route.request().url()).pathname);
        // Lo que hace el API de verdad: adjunto. En la app, la vista web lo intercepta.
        await route.fulfill({
          status: 200,
          contentType: 'application/pdf',
          headers: { 'Content-Disposition': 'attachment; filename="OC-Pasaje-Siniestro-proveedor.pdf"' },
          body: '%PDF-1.7\n%%EOF',
        });
      });

      await page.goto(`/purchase-orders/${PO.id}`);
      await expect(page.locator('html')).toHaveAttribute('data-shell', 'app');
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Descargar PDF' }).click();
      await download;

      expect(sent).toHaveLength(1);
      expect(sent[0].type).toMatch(/^multipart\/form-data/);
      expect(sent[0].body.includes('%PDF-')).toBe(true);
      expect(sent[0].body.toString('latin1')).toContain('OC-Pasaje-Siniestro-proveedor.pdf');
      expect(opened).toEqual([url]);
      // La página no se movió: sigue la orden, sin aviso de error.
      await expect(page).toHaveURL(new RegExp(`/purchase-orders/${PO.id}$`));
      await expect(page.getByRole('heading', { name: 'Sin proveedor', level: 1 })).toBeVisible();
      await expect(page.getByText(/descargar el PDF|No se pudo/i)).toHaveCount(0);
    });

    test('si el servidor falla lo dice, en vez de quedarse callado', async ({ page, baseURL }) => {
      await setup(page, baseURL!);
      await page.route('**/api/files/handoff', (route) => route.fulfill({ status: 503, json: { message: 'caído' } }));
      await page.goto(`/purchase-orders/${PO.id}`);
      await page.getByRole('button', { name: 'Descargar PDF' }).click();
      await expect(page.getByText(/descargar el PDF/i)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Descargar PDF' })).toBeEnabled();
    });
  });
}

async function streamBytes(file: import('@playwright/test').Download): Promise<Buffer> {
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(Buffer.from(c));
  return Buffer.concat(chunks);
}

/**
 * PDF que arma el servidor (boletera, documentos, hojas, checklists, testigos):
 * en el navegador se abre una pestaña en blanco dentro del clic (Safari). En la
 * app de Android `window.open('')` cargaba about:blank encima de la página y la
 * mataba a media generación; en las apps se navega en la misma vista.
 */
const TK_SETUP = {
  id: 'tk-e2e-1',
  boletera: 'Funticket',
  zonesJson: [{ zona: 'General', aforo: 500, precio: 450 }],
  createdAt: '2026-08-20T18:00:00.000Z',
  updatedAt: '2026-08-20T18:00:00.000Z',
};
const TK_EVENT = {
  id: 'evt-e2e-1',
  name: 'Noche de Bandas',
  artist: 'Los Ecos',
  promoter: 'Arta Producciones',
  venue: 'Auditorio Arema',
  city: 'Puebla',
  status: 'ACTIVE',
  entity: 'ARTA',
  campaignType: 'INTERNAL',
  startsAt: '2026-09-20T02:00:00.000Z',
  endsAt: null,
  notes: '',
  checklists: [],
  purchaseOrders: [],
  financeRuns: [],
  campaign: null,
  ticketingSetups: [TK_SETUP],
  files: [],
  tasks: [],
  sponsors: [],
};

for (const [platform, ua] of [
  ['iPhone', APP_UA_IOS],
  ['Android', APP_UA_ANDROID],
] as const) {
  test(`PDF del servidor en la app de ${platform}: sin pestaña en blanco, se abre en la misma vista`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ userAgent: ua, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page, {
      '/events/evt-e2e-1': TK_EVENT,
      '/documents/event/evt-e2e-1': [],
      '/vendor/event/evt-e2e-1': [],
      '/ticketing/tk-e2e-1/pdf': { url: '/uploads/boletera-e2e.pdf' },
    });
    const opened: string[] = [];
    await page.route('**/uploads/boletera-e2e.pdf', async (route) => {
      opened.push(new URL(route.request().url()).pathname);
      await route.fulfill({ status: 200, contentType: 'application/pdf', headers: { 'Content-Disposition': 'attachment' }, body: '%PDF-1.7\n%%EOF' });
    });
    let popups = 0;
    context.on('page', () => (popups += 1));

    await page.goto('/events/evt-e2e-1?tab=ticketing');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar PDF' }).click();
    await download;

    expect(popups).toBe(0); // ninguna pestaña nueva
    expect(opened).toEqual(['/uploads/boletera-e2e.pdf']);
    await expect(page).toHaveURL(/\/events\/evt-e2e-1\?tab=ticketing$/);
    await context.close();
  });
}
