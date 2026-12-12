import { expect, test } from '@playwright/test';
import type { Route } from '@playwright/test';

import { mockAuthenticatedApi, seedSession, openMenu } from './support/mock-api';

test.describe('Calendario de eventos', () => {
  test('nav + mes renderizan shows con startsAt', async ({ page, baseURL, isMobile }) => {
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page);

    if (isMobile) {
      // En teléfono el menú es un cajón: lo prueba mobile-shell.spec.ts.
      await page.goto('/calendar');
    } else {
      await page.goto('/dashboard');
      await openMenu(page);
      const nav = page.getByRole('navigation', { name: 'Módulos del panel' });
      await expect(nav.getByRole('link', { name: 'Calendario' })).toBeVisible();
      await nav.getByRole('link', { name: 'Calendario' }).click();
      await page.waitForURL('**/calendar');
    }

    await expect(page.getByRole('heading', { name: 'Calendario', level: 1 })).toBeVisible();

    // «Noche de Bandas» es de septiembre de 2026 (startsAt 2026-09-20T02:00Z, la
    // noche del 19 en Puebla) y el calendario abre en el mes de hoy: se camina
    // hasta ahí en la dirección que toque, sea cual sea la fecha de la corrida.
    const now = new Date();
    const months = (2026 - now.getFullYear()) * 12 + (8 - now.getMonth());
    const step = page.getByRole('button', { name: months < 0 ? 'Mes anterior' : 'Mes siguiente' });
    for (let i = 0; i < Math.abs(months); i += 1) await step.click();

    await expect(page.getByRole('heading', { name: /septiembre de 2026/i })).toBeVisible();
    // La barra del mes es el atajo del ratón (el lector y el teclado llegan por la agenda del día).
    await expect(page.locator('.mcal__bar', { hasText: 'Noche de Bandas' })).toHaveAttribute('href', '/events/evt-e2e-1');

    // Elegir el día abre su agenda al lado: el show con su hora y el enlace al evento.
    // El día local del show depende del huso del navegador (19 en Puebla, 20 en UTC).
    const local = await page.evaluate(() => {
      const d = new Date('2026-09-20T02:00:00Z');
      return { key: `2026-09-${String(d.getDate()).padStart(2, '0')}`, day: d.getDate() };
    });
    // En la esquina del número: el centro de la casilla lo ocupa la barra del show (abre el evento).
    await page.locator(`[data-day="${local.key}"]`).click({ position: { x: 12, y: 12 } });
    const agenda = page.getByRole('region', { name: new RegExp(` ${local.day} de septiembre`, 'i') });
    await expect(agenda.getByRole('link', { name: /Noche de Bandas/ })).toHaveAttribute('href', '/events/evt-e2e-1');
  });

  test('un show con arte sale como cartel en su día, con su nombre y hora encima (Adam, 12-12-2026)', async ({ page, baseURL, isMobile }) => {
    test.skip(isMobile, 'En el teléfono cada show es un punto; el cartel va en la agenda.');
    const day = '2030-03-14';
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    const at = (h: number, m: number) => new Date(2030, 2, 14, h, m).toISOString();
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page, {
      '/events': [
        { id: 'lc-1', name: 'LARA CAMPOS', status: 'PLANNED', entity: 'ARTA', startsAt: at(18, 30), posterUrl: png },
        { id: 'lc-2', name: 'LARA CAMPOS', status: 'PLANNED', entity: 'ARTA', startsAt: at(20, 0), posterUrl: png },
      ],
      '/calendar/notes': [],
    });
    await page.goto(`/calendar?date=${day}`);
    const cell = page.locator(`[data-day="${day}"]`);
    await expect(cell.locator('.mcal__art')).toHaveCount(2);
    await expect(cell.locator('.mcal__art').first()).toContainText('LARA CAMPOS · 18:30');
    await expect(cell.locator('.mcal__art').nth(1)).toContainText('LARA CAMPOS · 20:00');
    await expect(cell.locator('.mcal__art img')).toHaveCount(2);
    await expect(cell.locator('.mcal__art').first()).toHaveAttribute('href', '/events/lc-1');
    // Las notas del día siguen: el cartel no quita «Agregar nota».
    await expect(page.getByRole('region', { name: /jueves 14 de marzo/i }).getByRole('button', { name: 'Agregar nota' })).toBeVisible();
  });

  test('una nota se escribe en una ventana, se confirma y se quita solo si el servidor la borró', async ({ page, baseURL }) => {
    const day = '2030-03-14';
    const notes: Array<{ id: string; date: string; text: string; createdAt: string; updatedAt: string }> = [];
    let failDelete = true;
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page, {
      '/events': [],
      '/calendar/notes': async (route: Route) => {
        if (route.request().method() === 'POST') {
          const body = route.request().postDataJSON() as { date: string; text: string };
          const note = { id: 'n1', date: body.date, text: body.text, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
          notes.push(note);
          return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(note) });
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(notes) });
      },
      '/calendar/notes/n1': async (route: Route) => {
        if (failDelete) return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
        return route.fulfill({ status: 204, body: '' });
      },
    });
    await page.goto(`/calendar?date=${day}`);

    const agenda = page.getByRole('region', { name: /jueves 14 de marzo/i });
    await agenda.getByRole('button', { name: 'Agregar nota' }).click();
    const dialog = page.getByRole('dialog', { name: 'Nueva nota' });
    // Nada se escribe dentro de la casilla del día.
    await expect(page.locator(`[data-day="${day}"] textarea`)).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Guardar nota' }).click();
    await expect(dialog.getByText('Escribe la nota antes de guardar.')).toBeVisible();
    await dialog.getByLabel('Nota').fill('Corte de taquilla 12:00');
    await dialog.getByRole('button', { name: 'Guardar nota' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(/Nota guardada en el jue 14 mar/)).toBeVisible();
    await expect(agenda.getByText('Corte de taquilla 12:00')).toBeVisible();

    // Si el servidor no la borra, la nota sigue y se dice por qué.
    await agenda.getByRole('button', { name: /Editar nota: Corte de taquilla/ }).click();
    const edit = page.getByRole('dialog', { name: 'Editar nota' });
    await edit.getByRole('button', { name: 'Quitar nota' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Quitar nota' }).click();
    await expect(edit.getByText(/No pudimos quitar la nota/)).toBeVisible();
    failDelete = false;
    await edit.getByRole('button', { name: 'Quitar nota' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Quitar nota' }).click();
    await expect(edit).toHaveCount(0);
    await expect(agenda.getByText('Corte de taquilla 12:00')).toHaveCount(0);
  });

  test('si los shows no cargan lo dice y deja reintentar, sin pintar un mes vacío como si no hubiera nada', async ({ page, baseURL }) => {
    let fail = true;
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page, {
      '/events': async (route: Route) =>
        fail
          ? route.fulfill({ status: 500, contentType: 'application/json', body: '{}' })
          : route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
      '/calendar/notes': [],
    });
    await page.goto('/calendar');
    await expect(page.getByText('No pudimos cargar los eventos de este mes.')).toBeVisible();
    await expect(page.locator('.mcal__grid')).toBeVisible();
    fail = false;
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await expect(page.getByText('No pudimos cargar los eventos de este mes.')).toHaveCount(0);
  });
});

test.describe('Sitio público sin noticias inventadas', () => {
  test('/p/arta con news vacía muestra empty state (no slugs fake)', async ({ page }) => {
    await page.route('**/studio/public/ARTA', (route: Route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          pages: [
            {
              sectionKey: 'home_hero',
              contentJson: { headline: 'La experiencia del Show', sub: 'Producción en Puebla' },
            },
          ],
          slides: [],
          news: [],
        }),
      }),
    );

    await page.goto('/p/arta');
    await expect(page.locator('h1')).toContainText(/experiencia/i);
    await expect(page.locator('#noticias')).toHaveCount(0);
    await expect(page.locator('a[href*="/p/arta/noticias/"]')).toHaveCount(0);
  });
});
