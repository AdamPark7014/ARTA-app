import { expect, test, type Route } from '@playwright/test';

import { mockAuthenticatedApi, seedSession, TEST_OVERVIEW } from './support/mock-api';

/**
 * Órdenes de compra: en efectivo no hay comprobante.
 *
 * Lo que pidió Arta, literal: «que solo se pida comprobante cuando no es en
 * efectivo, en efectivo no hay». Y lo que hacía falta para que se entendiera:
 * el panel enseñaba «Marcar pagado» apagado con el motivo metido en un `title`
 * —que el navegador no muestra en botones deshabilitados—, así que quedaba un
 * botón muerto sin ninguna explicación.
 */

const BASE_EVENT = {
  id: 'evt-e2e-1',
  name: 'Noche de Bandas',
  artist: 'Los Ecos',
  venue: 'Auditorio Arema',
  city: 'Puebla',
  status: 'ACTIVE',
  entity: 'ARTA',
  campaignType: 'INTERNAL',
  startsAt: '2026-09-20T02:00:00.000Z',
  checklists: [],
  financeRuns: [],
  campaign: null,
  ticketingSetups: [],
  files: [],
  tasks: [],
  sponsors: [],
};

function po(over: Record<string, unknown>) {
  return {
    id: 'po-1',
    rubro: 'audio',
    vendorName: 'Audio Puebla',
    description: 'Consola y monitores',
    amount: 18000,
    status: 'AUTHORIZED',
    paymentMethod: 'TRANSFERENCIA',
    lines: [{ id: 'l1', concept: 'Consola', qty: 1, unitPrice: 18000, total: 18000 }],
    proofs: [],
    ...over,
  };
}

async function openOcs(
  page: import('@playwright/test').Page,
  baseURL: string,
  orders: Array<Record<string, unknown>>,
) {
  await seedSession(page, baseURL);
  await mockAuthenticatedApi(page, {
    '/events/evt-e2e-1': { ...BASE_EVENT, purchaseOrders: orders },
    '/documents/event/evt-e2e-1': [],
    '/vendor/event/evt-e2e-1': [],
  });
  await page.goto('/events/evt-e2e-1?tab=ocs');
}

test.describe('Órdenes de compra · el comprobante', () => {
  // Junta 23-10-2026: el estado dice qué falta («Por pagar sin comprobante»),
  // no solo «Por pagar». Sin `state` del API, el panel lo arma con el estatus.
  test('en efectivo no se pide comprobante y se puede pagar', async ({ page, baseURL }) => {
    await openOcs(page, baseURL!, [po({ paymentMethod: 'EFECTIVO' })]);

    await expect(page.getByRole('cell', { name: 'Por pagar' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Marcar pagada' })).toBeEnabled();
  });

  test('por transferencia sin comprobante NO se puede pagar, y se dice por qué', async ({
    page,
    baseURL,
  }) => {
    await openOcs(page, baseURL!, [po({ paymentMethod: 'TRANSFERENCIA' })]);

    await expect(page.getByRole('cell', { name: 'Por pagar sin comprobante' })).toBeVisible();
    // El botón no está: antes estaba deshabilitado y sin motivo a la vista.
    await expect(page.getByRole('button', { name: 'Marcar pagada' })).toHaveCount(0);
    // Al abrirla, el detalle dice qué falta y qué hacer.
    await page.getByRole('button', { name: 'Subir comprobante' }).click();
    await expect(page.getByText(/Falta el comprobante: súbelo/i)).toBeVisible();
  });

  test('con el comprobante arriba ya se puede pagar', async ({ page, baseURL }) => {
    await openOcs(page, baseURL!, [
      po({
        paymentMethod: 'TRANSFERENCIA',
        proofs: [{ id: 'pf-1', fileUrl: '/uploads/spei.pdf', label: 'SPEI', amount: 18000 }],
      }),
    ]);

    await expect(page.getByRole('cell', { name: 'Por pagar' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Marcar pagada' })).toBeEnabled();
  });

  test('mientras no la autoricen, la orden espera', async ({ page, baseURL }) => {
    await openOcs(page, baseURL!, [po({ status: 'PENDING_AUTH' })]);

    await expect(page.getByRole('cell', { name: 'Por autorizar' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Marcar pagada' })).toHaveCount(0);
  });

  test('el texto del API manda: fuera de día de cobro se dice tal cual', async ({ page, baseURL }) => {
    await openOcs(page, baseURL!, [
      po({
        paymentMethod: 'EFECTIVO',
        state: {
          key: 'off_pay_day',
          label: 'Fuera de día de cobro',
          missing: 'Se paga mañana',
          hint: 'Lista para pagar. En efectivo no se pide comprobante; hoy no es día de cobro: se marca pagada mañana.',
          tone: 'waiting',
          section: 'pay',
        },
      }),
    ]);

    await expect(page.getByRole('cell', { name: 'Fuera de día de cobro' })).toBeVisible();
  });

  test('chips por estado con su cuenta, y filtran', async ({ page, baseURL }) => {
    await openOcs(page, baseURL!, [
      po({ id: 'po-1', vendorName: 'Audio Puebla', paymentMethod: 'TRANSFERENCIA' }),
      po({ id: 'po-2', vendorName: 'Luces Centro', paymentMethod: 'TRANSFERENCIA' }),
      po({
        id: 'po-3',
        vendorName: 'Catering Sol',
        paymentMethod: 'TRANSFERENCIA',
        proofs: [{ id: 'pf-1', fileUrl: '/uploads/spei.pdf', label: 'SPEI', amount: 18000 }],
      }),
    ]);

    const chips = page.getByRole('group', { name: 'Filtrar por lo que le falta' });
    await expect(chips.getByRole('button', { name: /Por pagar sin comprobante\s*2/ })).toBeVisible();
    await chips.getByRole('button', { name: /^Por pagar\s*1/ }).click();
    await expect(page.getByRole('button', { name: /^Catering Sol/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Audio Puebla/ })).toHaveCount(0);
  });
});

test.describe('Órdenes de compra · torre', () => {
  const row = (over: Record<string, unknown>) => ({
    id: 'po-1',
    eventId: 'evt-e2e-1',
    eventName: 'Noche de Bandas',
    eventStatus: 'ACTIVE',
    rubro: 'audio',
    vendorName: 'Audio Puebla',
    paymentMethod: 'TRANSFERENCIA',
    proofCount: 0,
    status: 'AUTHORIZED',
    amount: 18000,
    ageDays: 2,
    ...over,
  });

  test('?estado= abre la torre filtrada por lo que falta', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page, {
      '/analytics/purchase-orders': {
        orders: [
          row({ id: 'po-1', vendorName: 'Audio Puebla' }),
          row({ id: 'po-2', vendorName: 'Luces Centro', proofCount: 1 }),
          row({ id: 'po-3', vendorName: 'Catering Sol', status: 'PENDING_AUTH' }),
        ],
      },
    });
    await page.goto('/purchase-orders?estado=no_proof');

    await expect(page.getByRole('button', { name: /Por pagar sin comprobante\s*1/, pressed: true })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Audio Puebla/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /^Luces Centro/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /^Catering Sol/ })).toHaveCount(0);
  });
  // Megapasada 22: los mosaicos son el filtro, la acción de fila es la que el botón nombra
  // y la falla nunca se pinta como lista vacía.
  const mixed = [
    row({ id: 'po-1', vendorName: 'Audio Puebla' }),
    row({ id: 'po-2', vendorName: 'Luces Centro', proofCount: 1 }),
    row({ id: 'po-3', vendorName: 'Catering Sol', status: 'PENDING_AUTH', ageDays: 9 }),
  ];

  test('los mosaicos son el filtro y la fila trae «Subir comprobante»', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page, { '/analytics/purchase-orders': { orders: mixed } });
    await page.goto('/purchase-orders');

    await expect(page.getByRole('button', { name: /^Por autorizar/, pressed: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Autorizar la orden de Catering Sol' })).toBeVisible();
    // Ya no hay pestañas que repitan los mosaicos.
    await expect(page.getByRole('tablist', { name: 'Secciones de órdenes de compra' })).toHaveCount(0);

    await page.getByRole('button', { name: /^Por pagar/ }).click();
    await expect(page.getByRole('button', { name: /^Por pagar/, pressed: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Subir comprobante de la orden de Audio Puebla' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Marcar pagada la orden de Luces Centro' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Autorizar la orden/ })).toHaveCount(0);
  });

  test('autorizar dice qué orden y qué sigue', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page, {
      '/analytics/purchase-orders': { orders: mixed },
      '/purchase-orders/po-3/status': { id: 'po-3', status: 'AUTHORIZED' },
    });
    await page.goto('/purchase-orders');

    await page.getByRole('button', { name: 'Autorizar la orden de Catering Sol' }).click();
    await expect(page.getByText(/Autorizaste la orden de Catering Sol\. Ya está en «Por pagar»/)).toBeVisible();
  });

  test('si la lista no carga, lo dice y deja reintentar (nunca «Sin órdenes»)', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page, {
      '/analytics/purchase-orders': (route: Route) =>
        route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Internal server error' }) }),
    });
    await page.goto('/purchase-orders');

    await expect(page.getByText('No pudimos cargar las órdenes de compra')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
    await expect(page.getByText('Sin órdenes de compra')).toHaveCount(0);
    await expect(page.getByText(/Internal server error/)).toHaveCount(0);
  });
});

test.describe('Anticipos', () => {
  test('si la bandeja no carga, no dice «Nada pendiente»', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page, {
      '/finance/advances/pending': (route: Route) =>
        route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Internal server error' }) }),
    });
    await page.goto('/advances');

    await expect(page.getByText('No pudimos cargar los anticipos')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
    await expect(page.getByText('Nada pendiente')).toHaveCount(0);
    await expect(page.getByText('Nada por resolver')).toHaveCount(0);
  });
});

test.describe('Órdenes de compra · crear', () => {
  /** Cuenta los POST de alta: el botón no se apaga para validar, así que lo que importa es que no se mande nada. */
  async function countCreates(page: import('@playwright/test').Page) {
    const posted: Array<Record<string, unknown>> = [];
    await page.route('**/api/purchase-orders', async (route: Route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      posted.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"id":"po-new"}' });
    });
    return posted;
  }

  const open = async (page: import('@playwright/test').Page) => {
    await page.getByRole('button', { name: 'Solicitar orden de compra' }).first().click();
    return page.getByRole('dialog', { name: 'Solicitar orden de compra' });
  };

  test('vacía no se manda y dice qué falta', async ({ page, baseURL }) => {
    await openOcs(page, baseURL!, []);
    const posted = await countCreates(page);
    const dlg = await open(page);
    await dlg.getByRole('button', { name: 'Mandar a autorizar' }).click();
    await expect(dlg.getByText('Escribe a quién se le paga')).toBeVisible();
    await expect(dlg.getByLabel('A quién se le paga')).toBeFocused();
    expect(posted).toHaveLength(0);
  });

  test('transferencia: pide CLABE, banco y concepto, y no sale sin firma de entregado', async ({ page, baseURL }) => {
    await openOcs(page, baseURL!, []);
    const posted = await countCreates(page);
    const dlg = await open(page);
    const send = dlg.getByRole('button', { name: 'Mandar a autorizar' });
    await dlg.getByLabel('A quién se le paga').fill('Transportes Puebla');
    await dlg.getByLabel('Cantidad').fill('7500');
    await dlg.getByLabel('Concepto del pago').fill('Transportación');
    await send.click();
    await expect(dlg.getByText('La CLABE lleva 18 dígitos')).toBeVisible();
    await dlg.getByLabel('CLABE').fill('0121 8000 1234 5678 99');
    await expect(dlg.getByLabel('Banco')).toHaveValue('BBVA');
    await expect(dlg.getByLabel('Concepto de la transferencia')).toHaveValue('Transportación');
    await send.click();
    await expect(dlg.getByText('Falta la firma de entregado')).toBeVisible();
    expect(posted).toHaveLength(0);
    await dlg.getByRole('button', { name: 'Firmar con mi nombre' }).click();
    await dlg.getByRole('button', { name: 'Firmar entregado' }).click();
    await expect(dlg.getByText('Entregado, firmado')).toBeVisible();
    await send.click();
    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]).toMatchObject({
      vendorName: 'Transportes Puebla',
      rubro: 'transporte',
      paymentMethod: 'TRANSFERENCIA',
      payAccount: '012180001234567899',
      payBank: 'BBVA',
      payReference: 'Transportación',
      lines: [{ concept: 'Transportación', qty: 1, unitPrice: 7500 }],
    });
    expect((posted[0].signature as { imageDataUrl: string }).imageDataUrl).toMatch(/^data:image\/png;base64,/);
  });

  test('depósito pide cuenta; efectivo no pide nada; cambiar algo quita la firma', async ({ page, baseURL }) => {
    await openOcs(page, baseURL!, []);
    const posted = await countCreates(page);
    const dlg = await open(page);
    await dlg.getByRole('radio', { name: 'Depósito' }).click();
    await expect(dlg.getByLabel('Número de cuenta')).toBeVisible();
    await dlg.getByRole('radio', { name: 'Efectivo' }).click();
    await expect(dlg.getByLabel('Número de cuenta')).toHaveCount(0);
    await expect(dlg.getByText(/no se pide cuenta ni comprobante/i)).toBeVisible();
    await dlg.getByLabel('A quién se le paga').fill('Carga y descarga');
    await dlg.getByLabel('Concepto del pago').fill('Rider');
    await dlg.getByLabel('Cantidad').fill('1200');
    await dlg.getByRole('button', { name: 'Firmar con mi nombre' }).click();
    await dlg.getByRole('button', { name: 'Firmar entregado' }).click();
    await dlg.getByLabel('Cantidad').fill('1300');
    await expect(dlg.getByText('Entregado, firmado')).toHaveCount(0);
    await dlg.getByRole('button', { name: 'Firmar con mi nombre' }).click();
    await dlg.getByRole('button', { name: 'Firmar entregado' }).click();
    await dlg.getByRole('button', { name: 'Mandar a autorizar' }).click();
    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]).toMatchObject({ paymentMethod: 'EFECTIVO', lines: [{ unitPrice: 1300 }] });
    expect(posted[0]).not.toHaveProperty('payAccount');
  });
});

test.describe('Órdenes de compra · inicio', () => {
  // Minuta 09-12-2026: el Inicio ya no lleva el tablero «Esperan tu visto bueno» (solo tres accesos). Lo que espera a
  // dirección le llega por la campana; la torre de órdenes sigue en /purchase-orders y se prueba arriba.
  test('el Inicio ya no lleva tablero de órdenes: solo los tres accesos', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page);
    await page.goto('/dashboard');
    await expect(page.locator('section[aria-labelledby="home-approvals"]')).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Accesos' }).getByRole('link')).toHaveCount(3);
  });
});
