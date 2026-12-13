import { test } from '@playwright/test';
import { mockApi, seedSession } from '../support/mock-api';
import { RICH_STUBS, RICH_USER } from '../support/rich-fixtures';
import CIERRE from '../support/cierre-fixture.json';

const OUT = process.env.CAP_OUT || 'e2e/.output/cierre';
const STUBS = {
  ...RICH_STUBS,
  '/auth/me': { user: { ...RICH_USER, roleKey: 'dir_general' } },
  '/cierre/event/evt-rich-1': CIERRE,
} as never;

for (const [w, h] of [[390, 844], [1536, 864]] as const) {
  test(`cierre ${w}`, async ({ page }) => {
    const baseURL = `http://127.0.0.1:${process.env.E2E_PORT || 3100}`;
    await page.setViewportSize({ width: w, height: h });
    await page.clock.setFixedTime(new Date(Date.now() + 36 * 3600_000));
    await seedSession(page, baseURL);
    await mockApi(page, STUBS);
    await page.goto(`${baseURL}/events/evt-rich-1`);
    const card = page.getByRole('region', { name: 'Cierre del evento' });
    await card.waitFor();
    await page.waitForTimeout(800);
    await card.screenshot({ path: `${OUT}/cierre-${w}.png` });
    await page.getByRole('button', { name: 'Editar liquidación' }).click();
    const dlg = page.getByRole('dialog', { name: 'Liquidación del evento' });
    await dlg.waitFor();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${OUT}/liquidacion-${w}.png`, fullPage: false });
    const cut = await page.evaluate(() =>
      [...document.querySelectorAll('[role=region][aria-label="Cierre del evento"] *, [role=dialog] *')]
        .filter((e) => e instanceof HTMLElement && e.children.length === 0 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible')
        .map((e) => `${e.tagName}.${(e as HTMLElement).className} «${(e.textContent || '').slice(0, 40)}»`),
    );
    console.log(`cortes ${w}:`, JSON.stringify(cut));
  });
}
