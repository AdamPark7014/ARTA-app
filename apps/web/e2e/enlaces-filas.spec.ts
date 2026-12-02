import { expect, test, type Page } from '@playwright/test';
import { mockApi, seedSession } from './support/mock-api';
import { RICH_STUBS, RICH_USER } from './support/rich-fixtures';

/**
 * Enlaces profundos (02-12-2026). Adam: «debería haber más interacción dinámica entre
 * páginas y botones, como la mayoría de los sistemas súper profesionales».
 *
 * - Una fila con `data-href` se abre tocándola en cualquier parte, no solo en el nombre.
 * - Un botón dentro de la fila sigue siendo suyo: no navega.
 * - La ficha de una persona (`/users?user=`) y una carpeta (`/folders?folder=`) tienen liga.
 */
async function open(page: Page, baseURL: string, path: string) {
  await seedSession(page, baseURL);
  await mockApi(page, { ...RICH_STUBS, '/auth/me': { user: RICH_USER } } as never);
  await page.goto(path);
}

test.describe('Enlaces · filas que abren su elemento', () => {
  test('Boletera: tocar la cifra de vendidos abre la boletera del evento', async ({ page, baseURL }) => {
    await open(page, baseURL!, '/ticketing');
    const row = page.locator('tr[data-href]').first();
    const href = await row.getAttribute('data-href');
    expect(href).toMatch(/\/events\/.+\?tab=ticketing/);
    await row.locator('td').nth(1).click();
    await expect(page).toHaveURL(new RegExp(href!.replace(/[?]/g, '\\?') + '$'));
  });

  test('Boletera: el botón PDF de la fila no navega', async ({ page, baseURL }) => {
    await open(page, baseURL!, '/ticketing');
    const pdf = page.locator('tr[data-href]').getByRole('button', { name: 'PDF' }).first();
    await pdf.click();
    await expect(page).toHaveURL(/\/ticketing$/);
  });

  test('Usuarios: ?user= abre la ficha de esa persona y la URL la sigue', async ({ page, baseURL }) => {
    await open(page, baseURL!, '/users?user=usr-rich-beto');
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('bernardo.sandoval@arta.test');
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/users$/);
  });
});
