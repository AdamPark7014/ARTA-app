import { expect, test } from '@playwright/test';
import { mockApi, seedSession } from './support/mock-api';
import { RICH_STUBS, RICH_USER } from './support/rich-fixtures';
import CIERRE from './support/cierre-fixture.json';

/** Cierre profesional (Adam 12-12-2026): la liquidación se ve en barras y se captura por localidad. */
const STUBS = {
  ...RICH_STUBS,
  '/auth/me': { user: { ...RICH_USER, roleKey: 'dir_general' } },
  '/cierre/event/evt-rich-1': CIERRE,
} as never;

test.describe('Cierre del evento', () => {
  test.use({ viewport: { width: 1440, height: 2000 } });

  test('muestra la cascada, la taquilla, la liquidación de la boletera y los socios', async ({ page, baseURL }) => {
    await page.clock.setFixedTime(new Date(Date.now() + 36 * 3600_000));
    await seedSession(page, baseURL!);
    await mockApi(page, STUBS);
    await page.goto('/events/evt-rich-1');
    const card = page.getByRole('region', { name: 'Cierre del evento' });
    await expect(card).toBeVisible();
    await expect(card.getByLabel('De la venta al resultado')).toContainText('Comisión de la boletera');
    await expect(card).toContainText('Taquilla por localidad');
    await expect(card).toContainText('VIP');
    await expect(card).toContainText('La boletera deposita a ARTA');
    await expect(card).toContainText('Reparto entre socios');
    await expect(card.getByLabel('Indicadores')).toContainText('Punto de equilibrio');
    if (process.env.CIERRE_SHOTS) await card.screenshot({ path: '/tmp/cierre-1.png' });
  });

  test('captura la liquidación por localidad y la manda completa', async ({ page, baseURL }) => {
    await page.clock.setFixedTime(new Date(Date.now() + 36 * 3600_000));
    await seedSession(page, baseURL!);
    let body: Record<string, unknown> | null = null;
    await mockApi(page, STUBS);
    await page.route('**/cierre/event/evt-rich-1', async (route) => {
      if (route.request().method() === 'PUT') {
        body = route.request().postDataJSON();
        return route.fulfill({ json: CIERRE });
      }
      return route.fulfill({ json: CIERRE });
    });
    await page.goto('/events/evt-rich-1');
    await page.getByRole('button', { name: 'Editar liquidación' }).click();
    const dlg = page.getByRole('dialog', { name: 'Liquidación del evento' });
    await expect(dlg.getByLabel('Localidad', { exact: true }).first()).toHaveValue('VIP');
    await dlg.getByRole('button', { name: 'Agregar localidad' }).click();
    await dlg.getByLabel('Localidad', { exact: true }).last().fill('Gradas');
    await dlg.getByLabel('Vendidos', { exact: true }).last().fill('100');
    await dlg.getByLabel('Precio', { exact: true }).last().fill('300');
    if (process.env.CIERRE_SHOTS) await dlg.screenshot({ path: '/tmp/cierre-2.png' });
    await dlg.getByRole('button', { name: 'Guardar liquidación' }).click();
    await expect.poll(() => body).not.toBeNull();
    const detail = (body as unknown as { detail: { localidades: { name: string }[]; boleteraPct: number; socios: unknown[] } }).detail;
    expect(detail.localidades.map((l) => l.name)).toEqual(['VIP', 'Preferente', 'General', 'Gradas']);
    expect(detail.boleteraPct).toBe(8);
    expect(detail.socios).toHaveLength(2);
    expect((body as unknown as { ticketSales: number }).ticketSales).toBe(CIERRE.liquidacion.taquilla.gross + 30000);
  });
});
