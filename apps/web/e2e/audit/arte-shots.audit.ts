import { test } from '@playwright/test';
import { mockAuthenticatedApi, seedSession } from '../support/mock-api';

const OUT = process.env.CAP_OUT || 'e2e/.output/arte';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

for (const [w, h] of [[390, 844], [1536, 864]] as const) {
  test(`arte al crear ${w}`, async ({ page }) => {
    const baseURL = `http://127.0.0.1:${process.env.E2E_PORT || 3100}`;
    await page.setViewportSize({ width: w, height: h });
    await seedSession(page, baseURL);
    await mockAuthenticatedApi(page);
    await page.goto(`${baseURL}/events/new`);
    const drop = page.locator('.poster-drop');
    await drop.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/vacio-${w}.png`, fullPage: true });
    await page.locator('.poster-drop input[type=file]').setInputFiles({ name: 'cartel-noche-de-boleros.png', mimeType: 'image/png', buffer: PNG });
    await page.waitForTimeout(400);
    await drop.screenshot({ path: `${OUT}/con-arte-${w}.png` });
  });
}
