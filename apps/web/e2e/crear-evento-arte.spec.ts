import { expect, test } from '@playwright/test';
import type { Route } from '@playwright/test';
import { mockAuthenticatedApi, seedSession } from './support/mock-api';

/** Adam 13-12-2026: al crear el evento se sube su arte (arrastrar y soltar, o elegir de archivos en el teléfono). */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAMAAAAECAIAAADETxJQAAAAEklEQVR4nGNk+M+AARgxRYYIAMLgAQnHTCKqAAAAAElFTkSuQmCC',
  'base64',
);

async function setup(page: import('@playwright/test').Page, baseURL: string) {
  const posted: Array<Record<string, unknown>> = [];
  const uploads: string[] = [];
  await seedSession(page, baseURL);
  await mockAuthenticatedApi(page, {
    '/events': (route: Route) => {
      if (route.request().method() === 'POST') {
        posted.push(JSON.parse(route.request().postData() || '{}'));
        return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: 'ev-arte' }) });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    },
    '/uploads': (route: Route) => {
      uploads.push(route.request().postData() || '');
      return route.fulfill({ status: 201, contentType: 'application/json', body: '{"url":"/uploads/x.png"}' });
    },
  });
  return { posted, uploads };
}

test.describe('Crear evento con su arte', () => {
  test('pide funciones y hora; el arte se sube al evento ya creado', async ({ page, baseURL }) => {
    const { posted, uploads } = await setup(page, baseURL!);
    await page.goto('/events/new');
    await page.getByPlaceholder('Artista o nombre del evento').fill('FINDE');
    await page.getByLabel('Fecha del evento').fill('2027-02-19');
    await page.getByRole('button', { name: 'Crear evento' }).click();
    await expect(page.getByText('Pon la hora del show.')).toBeVisible();
    expect(posted).toHaveLength(0);

    await page.getByLabel('Horario', { exact: true }).fill('20:30');
    if (process.env.ARTE_SHOTS) await page.locator('.poster-drop').screenshot({ path: '/tmp/arte-vacio.png' });
    await page.getByLabel('Arte del evento', { exact: true }).setInputFiles({ name: 'finde.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.getByAltText('Vista previa del arte')).toBeVisible();
    await expect(page.getByText('finde.png')).toBeVisible();
    if (process.env.ARTE_SHOTS) await page.screenshot({ path: `/tmp/arte-${page.viewportSize()!.width}.png`, fullPage: true });
    await page.getByRole('button', { name: 'Crear evento' }).click();
    await expect.poll(() => uploads.length).toBe(1);
    expect(posted[0]).toMatchObject({ name: 'FINDE', functions: 1 });
    expect(uploads[0]).toContain('ev-arte');
    expect(uploads[0]).toContain('poster');
  });

  test('rechaza archivos que no son imagen', async ({ page, baseURL }) => {
    await setup(page, baseURL!);
    await page.goto('/events/new');
    await page.getByLabel('Arte del evento', { exact: true }).setInputFiles({ name: 'contrato.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') });
    await expect(page.getByRole('alert').filter({ hasText: 'JPG, PNG o WebP' })).toBeVisible();
  });

  test.describe('teléfono', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    test('se elige de archivos, sin texto de arrastrar', async ({ page, baseURL }) => {
      await setup(page, baseURL!);
      await page.goto('/events/new');
      await expect(page.getByText('Elígelo de tus fotos o archivos.')).toBeVisible();
      await expect(page.getByText('Arrastra aquí el cartel')).toBeHidden();
      if (process.env.ARTE_SHOTS) {
        await page.getByLabel('Arte del evento', { exact: true }).setInputFiles({ name: 'finde.png', mimeType: 'image/png', buffer: PNG });
        await page.getByText('Arte del evento', { exact: true }).scrollIntoViewIfNeeded();
        await page.screenshot({ path: '/tmp/arte-tel.png' });
      }
    });
  });
});
