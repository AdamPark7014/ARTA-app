import { expect, test } from '@playwright/test';

import { mockApi, seedSession, TEST_USER } from './support/mock-api';

/** Adam, 01-01-2027: el botón del chat vive abajo del menú izquierdo y no tapa nada de la pantalla. */
for (const [name, width] of [
  ['escritorio', 1366],
  ['tableta', 820],
] as const) {
  test(`chat abajo del menú en ${name}: abre la ventana, se cierra con Esc y no invade el contenido`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 800 });
    await seedSession(page, baseURL!);
    await mockApi(page, { '/auth/me': { user: TEST_USER } });
    await page.goto('/dashboard');

    const button = page.locator('.sidebar').getByRole('button', { name: /^Chat/ });
    await expect(button).toBeVisible();
    const menu = (await page.locator('.sidebar').boundingBox())!;
    const box = (await button.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(menu.x + menu.width);

    await button.click();
    const win = page.getByRole('region', { name: 'Chat' });
    await expect(win).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    const at = (await win.boundingBox())!;
    expect(at.x).toBeGreaterThanOrEqual(menu.x + menu.width);
    expect(at.x + at.width).toBeLessThanOrEqual(width);
    expect(at.y).toBeGreaterThanOrEqual(0);

    await button.click();
    await expect(win).toBeHidden();
    await button.click();
    await button.press('Escape');
    await expect(win).toBeHidden();
  });
}
