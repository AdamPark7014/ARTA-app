import { expect, test, type Page } from '@playwright/test';

import { mockAuthenticatedApi, seedSession } from './support/mock-api';

/**
 * Cada orden de compra tiene su página (02-12-2026).
 *
 * Adam, literal: «le pico a una orden de compra y no se ve solo esa orden… las
 * notificaciones te llevan a todas las órdenes, no a la específica». Antes el toque
 * desplegaba el detalle debajo de la fila (fuera de la pantalla si era la última) y el
 * aviso abría la lista. Ahora la fila entera lleva a `/purchase-orders/<id>` y `?po=`
 * (avisos, apps del teléfono, ligas viejas) redirige ahí.
 */

const EVENT = { id: 'evt-e2e-1', name: 'Pasaje Siniestro', entity: 'ARTA', status: 'ACTIVE' };

const ROWS = [
  { id: 'po-1', eventId: EVENT.id, eventName: EVENT.name, rubro: 'audio', vendorName: 'Audio Puebla', status: 'PENDING_AUTH', amount: 18000, ageDays: 2 },
  { id: 'po-2', eventId: EVENT.id, eventName: EVENT.name, rubro: 'audio', vendorName: 'Luces del Centro', status: 'AUTHORIZED', paymentMethod: 'TRANSFERENCIA', proofCount: 0, amount: 9500, ageDays: 1 },
  { id: 'po-3', eventId: EVENT.id, eventName: EVENT.name, rubro: 'escenografia', vendorName: 'Blackticket', status: 'PAID', paymentMethod: 'EFECTIVO', amount: 200, ageDays: 0 },
];

function full(r: (typeof ROWS)[number]) {
  return {
    ...r,
    eventId: EVENT.id,
    event: EVENT,
    description: 'Montaje el viernes',
    paymentMethod: r.paymentMethod ?? 'TRANSFERENCIA',
    lines: [{ id: `l-${r.id}`, concept: 'Consola y monitores', qty: 1, unitPrice: r.amount }],
    proofs: [],
    createdById: 'usr-e2e-logi',
    createdBy: { fullName: 'Beto Sandoval' },
    createdAt: '2026-11-28T16:00:00.000Z',
    authorizedBy: r.status === 'PENDING_AUTH' ? null : { fullName: 'Ana Robles' },
    authorizedAt: r.status === 'PENDING_AUTH' ? null : '2026-11-29T16:00:00.000Z',
    paidAt: r.status === 'PAID' ? '2026-11-30T16:00:00.000Z' : null,
  };
}

const HISTORY = [
  { id: 'h2', action: 'po.authorize', at: '2026-11-29T16:00:00.000Z', user: { id: 'usr-e2e-super', fullName: 'Ana Robles' }, meta: {} },
  { id: 'h1', action: 'po.create', at: '2026-11-28T16:00:00.000Z', user: { id: 'usr-e2e-logi', fullName: 'Beto Sandoval' }, meta: { amount: 9500 } },
];

async function setup(page: Page, baseURL: string) {
  await seedSession(page, baseURL);
  const stubs: Record<string, unknown> = {
    '/analytics/purchase-orders': { orders: ROWS },
    [`/purchase-orders/event/${EVENT.id}`]: ROWS.map(full),
  };
  for (const r of ROWS) {
    stubs[`/purchase-orders/${r.id}`] = full(r);
    stubs[`/purchase-orders/${r.id}/history`] = r.id === 'po-2' ? HISTORY : [];
  }
  await mockAuthenticatedApi(page, stubs);
}

test.describe('Órdenes de compra · cada orden en su página', () => {
  test('tocar cualquier parte de la fila abre la orden', async ({ page, baseURL }) => {
    await setup(page, baseURL!);
    await page.goto('/purchase-orders?seccion=all');
    // El monto, no el nombre: la fila entera es la liga.
    await page.getByRole('row', { name: /Luces del Centro/ }).getByText('$9,500.00').click();
    await expect(page).toHaveURL(/\/purchase-orders\/po-2$/);
    await expect(page.getByRole('heading', { name: 'Luces del Centro', level: 1 })).toBeVisible();
    await expect(page.getByText('Autorizó la orden')).toBeVisible();
    await expect(page.getByText('Pidió la orden por $9,500.00')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Pasaje Siniestro' }).first()).toHaveAttribute('href', /\/events\/evt-e2e-1/);
  });

  test('el aviso con ?po= abre esa orden, no la lista', async ({ page, baseURL }) => {
    await setup(page, baseURL!);
    await page.goto('/purchase-orders?po=po-3');
    await expect(page).toHaveURL(/\/purchase-orders\/po-3$/);
    await expect(page.getByRole('heading', { name: 'Blackticket', level: 1 })).toBeVisible();
    await expect(page.getByText('No aplica (efectivo)')).toBeVisible();
  });

  test('salta a las otras órdenes del evento', async ({ page, baseURL }) => {
    await setup(page, baseURL!);
    await page.goto('/purchase-orders/po-2');
    await expect(page.getByText('2 de 3')).toBeVisible();
    await page.getByRole('region', { name: 'Otras órdenes del evento' }).getByText('Audio Puebla').click();
    await expect(page).toHaveURL(/\/purchase-orders\/po-1$/);
    await expect(page.getByRole('button', { name: 'Autorizar', exact: true })).toBeVisible();
    await expect(page.getByText('1 de 3')).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page).toHaveURL(/\/purchase-orders\/po-2$/);
  });

  test('una orden que no existe dice qué pasó y regresa a la lista', async ({ page, baseURL }) => {
    await setup(page, baseURL!);
    await page.route('**/api/purchase-orders/po-x', (route) =>
      route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ message: 'OC no encontrada' }) }),
    );
    await page.goto('/purchase-orders/po-x');
    await expect(page.getByText('No encontramos esta orden')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Ver todas las órdenes' })).toBeVisible();
  });
});
