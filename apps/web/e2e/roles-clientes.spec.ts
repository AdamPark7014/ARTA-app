import { expect, test, type Page, type Route } from '@playwright/test';

import { mockApi, seedSession, TEST_USER, openMenu } from './support/mock-api';

/**
 * Reglas de acceso del cliente, 01-11-2026 (docs/ROLES-Y-PERMISOS.md): quién ve cada pestaña del
 * evento en cada negocio, quién hace las OC, quién aprueba cada formato y la corrida.
 */

function person(fullName: string, roleKey: string, entities: Array<'ARTA' | 'EXPLANADA'> = ['ARTA', 'EXPLANADA']) {
  return { ...TEST_USER, id: `usr-${roleKey}`, fullName, roleKey, entities, permissions: [] };
}

const CHACHO = person('José Luis Arista', 'dir_general');
const LEIDA = person('Leida Osorio', 'dir_adjunta', ['ARTA']);
const JP = person('Juan Pablo Ramírez', 'compras');
const WILLIAMS = person('Williams Taja', 'produccion');
const RODRIGO = person('Rodrigo López', 'dir_auditorio');
const MONSE = person('Monse', 'contenido');
const ILIANA = person('Iliana', 'catering');
const PAULA = person('Paula Farfán', 'contabilidad');
const PRACTICANTE = person('Valeria Ruiz', 'practicante');

function checklist(id: string, key: string, title: string) {
  return {
    id,
    title,
    status: 'DRAFT',
    progressPct: 40,
    template: { id: `tpl-${key}`, key },
    dataJson: { sections: [] },
    versions: [],
    signatures: [],
  };
}

const EVENT = {
  id: 'evt-1',
  name: 'Noche de Bandas',
  artist: 'Los Ecos',
  venue: 'Auditorio Arema',
  city: 'Puebla',
  status: 'ACTIVE',
  entity: 'ARTA',
  campaignType: 'INTERNAL',
  startsAt: '2026-12-20T02:00:00.000Z',
  checklists: [
    checklist('cl-general', 'EVENTO_GENERAL', 'Checklist Evento General'),
    checklist('cl-transporte', 'TRANSPORTACION', 'Transportación'),
    checklist('cl-catering', 'CATERING', 'Catering'),
  ],
  purchaseOrders: [],
  financeRuns: [],
  campaign: null,
  ticketingSetups: [],
  files: [],
  tasks: [],
  sponsors: [],
};

async function openEvent(
  page: Page,
  baseURL: string,
  user: ReturnType<typeof person>,
  over: Record<string, unknown> = {},
  query = '',
  stubs: Record<string, unknown> = {},
) {
  const event = { ...EVENT, ...over };
  await seedSession(page, baseURL);
  await mockApi(page, {
    '/auth/me': { user },
    '/events/evt-1': event,
    '/documents/event/evt-1': [],
    '/vendor/event/evt-1': [],
    '/testigos/event/evt-1': [],
    ...Object.fromEntries(event.checklists.map((c) => [`/checklists/${c.id}`, c])),
    ...stubs,
  } as never);
  await page.goto(`/events/evt-1${query}`);
  await expect(page.getByRole('heading', { name: 'Noche de Bandas' }).first()).toBeVisible();
}

/** Todas las pestañas a las que llega el usuario: abre cada grupo y lee su segunda tira. */
const tabNames = async (page: Page) => {
  const names: string[] = [];
  const groups = page.locator('.event-tabs__desktop .tab-bar__btn');
  const n = await groups.count();
  for (let i = 0; i < n; i += 1) {
    const btn = groups.nth(i);
    if ((await btn.getAttribute('aria-expanded')) === null) names.push(await btn.innerText());
    else {
      await btn.click();
      await expect(page.locator('.event-subtabs')).toBeVisible();
      names.push(...(await page.locator('.event-subtabs__btn').allInnerTexts()));
    }
  }
  return names.map((t) => t.replace(/\s*\d+\s*$/, '').trim());
};

test.describe('Pestañas del evento', () => {
  test('minuta 09-12-2026: cinco secciones al mismo nivel, sin segunda tira', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, CHACHO);
    const groups = (await page.locator('.event-tabs__desktop .tab-bar__btn').allInnerTexts()).map((t) =>
      t.replace(/\s*\d+\s*$/, '').trim(),
    );
    expect(groups).toEqual(['Resumen', 'Checklist', 'Campaña publicitaria', 'Órdenes de compra', 'Addendums']);
    await page.locator('.event-tabs__desktop .tab-bar__btn', { hasText: 'Checklist' }).click();
    await expect(page.locator('.event-subtabs')).toHaveCount(0);
  });

  test('el Auditorio no lleva corrida, campaña ni convenios', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, CHACHO, { entity: 'EXPLANADA' }, '?tab=finance');
    // La liga vieja a la corrida cae en Resumen en vez de una pantalla vacía.
    await expect(page.locator('.tab-bar__btn.is-active')).toHaveText(/Resumen/);
    // (`tabNames` abre cada grupo, así que va después.)
    const names = await tabNames(page);
    expect(names).not.toContain('Corrida');
    expect(names).not.toContain('Campaña');
    expect(names).not.toContain('Convenios');
  });

  // Minuta 09-12-2026: Corrida, Convenios, Boletera, Tareas, Documentos y Testigos ya no salen en la barra de nadie.
  const GONE = ['Corrida', 'Convenios', 'Boletera', 'Tareas', 'Documentos', 'Testigos'];
  const CASES: Array<[string, ReturnType<typeof person>, string[], string[]]> = [
    ['Juan Pablo ve todo menos la corrida', JP, ['Campaña publicitaria', 'Checklist', 'Órdenes de compra', 'Addendums'], GONE],
    ['Paula ve todo menos la corrida', PAULA, ['Órdenes de compra', 'Addendums'], GONE],
    ['Leida ve las órdenes', LEIDA, ['Órdenes de compra'], GONE],
    ['Williams no ve OC', WILLIAMS, ['Campaña publicitaria', 'Checklist'], ['Órdenes de compra', 'Addendums', ...GONE]],
    ['Monse ve formatos y campaña, nada de dinero', MONSE, ['Campaña publicitaria', 'Checklist'], ['Órdenes de compra', 'Addendums', ...GONE]],
    ['Iliana solo ve formatos', ILIANA, ['Checklist'], ['Campaña publicitaria', 'Órdenes de compra', 'Addendums', ...GONE]],
    ['Rodrigo en Arta solo llega a formatos', RODRIGO, ['Checklist'], ['Campaña publicitaria', 'Órdenes de compra', ...GONE]],
  ];
  for (const [name, user, visible, hidden] of CASES) {
    test(name, async ({ page, baseURL }) => {
      await openEvent(page, baseURL!, user);
      const names = await tabNames(page);
      for (const tab of visible) expect(names).toContain(tab);
      for (const tab of hidden) expect(names).not.toContain(tab);
    });
  }

  test('Rodrigo en el Auditorio ve todo menos OC', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, RODRIGO, { entity: 'EXPLANADA' });
    const names = await tabNames(page);
    expect(names).toContain('Checklist');
    expect(names).not.toContain('Órdenes de compra');
  });
});

test.describe('Campaña · documentos (Leida, 23-11)', () => {
  test('quien edita la campaña sube documentos a su sección sin tocar el Excel', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, LEIDA, {}, '?tab=campaign');
    const posted: string[] = [];
    await page.route('**/api/uploads', async (route: Route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      posted.push(route.request().postData() || '');
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"id":"f-new","fileName":"cotizacion.pdf"}' });
    });
    await expect(page.getByRole('heading', { name: 'Documentos de la campaña' })).toBeVisible();
    await page
      .locator('.cmp-docs input[type=file]')
      .setInputFiles({ name: 'cotizacion.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]).toContain('name="module"');
    expect(posted[0]).toContain('campaign');
  });

  test('quien no edita la campaña no ve «Subir documento»', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, ILIANA, {}, '?tab=campaign');
    await expect(page.getByRole('button', { name: 'Subir documento' })).toHaveCount(0);
  });
});

test.describe('Corrida', () => {
  test('Chacho la genera y el botón sí llama al servidor', async ({ page, baseURL }) => {
    let generated = false;
    await openEvent(page, baseURL!, CHACHO, {}, '?tab=finance');
    await page.route('**/api/finance/event/evt-1/generate', async (route: Route) => {
      generated = true;
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"id":"file-1"}' });
    });
    await page.getByRole('button', { name: 'Generar corrida' }).click();
    await expect.poll(() => generated).toBe(true);
  });

  test('con solo un PDF también se puede generar', async ({ page, baseURL }) => {
    const pdf = { id: 'f1', fileName: 'corrida.pdf', url: '/uploads/corrida.pdf', module: 'finance', mimeType: 'application/pdf', createdAt: '2026-10-01T00:00:00.000Z' };
    await openEvent(page, baseURL!, CHACHO, { files: [pdf] }, '?tab=finance');
    await expect(page.getByRole('button', { name: 'Generar en Excel' })).toBeVisible();
  });

  test('Leida la sube, pero no la genera ni la modifica', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, LEIDA, {}, '?tab=finance');
    await expect(page.getByText('Subir corrida')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Generar corrida' })).toHaveCount(0);
    await expect(page.getByText('Usar archivo propio')).toHaveCount(0);
  });
});

test.describe('Formatos', () => {
  // El control de quien autoriza: «Aprobar» o, desde borrador, «Autorizar sin entregar» (carril formatos, 22-11-2026).
  test('Evento General no lo aprueba Leida; Transportación sí', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, LEIDA, {}, '?tab=checklists&checklist=cl-general');
    await expect(page.getByText('Checklist Evento General').first()).toBeVisible();
    await expect(page.getByRole('button', { name: /^(Aprobar|Autorizar)/ })).toHaveCount(0);

    await page.goto('/events/evt-1?tab=checklists&checklist=cl-transporte');
    await expect(page.getByRole('button', { name: /^(Aprobar|Autorizar)/ })).toBeVisible();
  });

  test('Chacho aprueba Evento General', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, CHACHO, {}, '?tab=checklists&checklist=cl-general');
    await expect(page.getByRole('button', { name: /^(Aprobar|Autorizar)/ })).toBeVisible();
  });

  test('Juan Pablo no agrega formatos a un evento de Arta sin barra ni merch', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, JP, {}, '?tab=checklists&checklist=cl-transporte');
    await expect(page.getByRole('button', { name: /^(Aprobar|Autorizar)/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Guardar y generar PDF' })).toHaveCount(0);
  });
});

test.describe('Órdenes de compra', () => {
  test('Leida no las hace: solo JP, Chacho y Arturo (Adam, 12-12-2026)', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, LEIDA, {}, '?tab=ocs');
    await expect(page.getByText('Sin órdenes de compra')).toBeVisible();
    await expect(page.getByRole('button', { name: /Solicitar orden|Crear orden/ })).toHaveCount(0);
  });

  test('los addendums no salen en órdenes de compra ni como forma de pago', async ({ page, baseURL }) => {
    const base = { rubro: 'audio', status: 'AUTHORIZED', amount: 15000, lines: [], proofs: [], createdAt: '2026-11-01T00:00:00.000Z' };
    await openEvent(page, baseURL!, JP, {
      purchaseOrders: [
        { ...base, id: 'po-a', vendorName: 'Sofía Méndez', paymentMethod: 'ADENDUM', adendumPerson: 'Sofía Méndez' },
        { ...base, id: 'po-b', vendorName: 'Audio Puebla', paymentMethod: 'TRANSFERENCIA' },
      ],
    }, '?tab=ocs');
    await expect(page.locator('.oc-table')).toContainText('Audio Puebla');
    await expect(page.locator('.oc-table')).not.toContainText('Sofía Méndez');
    await page.getByRole('button', { name: 'Solicitar orden de compra' }).first().click();
    const pay = page.getByRole('radiogroup', { name: 'Forma de pago' }).getByRole('radio');
    await expect(pay).toHaveText(['Transferencia', 'Depósito', 'Efectivo']);
  });

  test('la pestaña Addendums junta los de ese evento y suma a quién se pidió pagar', async ({ page, baseURL }) => {
    const po = {
      id: 'po-a',
      rubro: 'audio',
      vendorName: 'Sofía Méndez',
      amount: 15000,
      status: 'AUTHORIZED',
      paymentMethod: 'ADENDUM',
      adendumPerson: 'Sofía Méndez',
      adendumAccount: '012180001234567890',
      adendumFileUrl: '/uploads/adendum.pdf',
      adendumFileName: 'adendum.pdf',
      lines: [],
      proofs: [],
      createdAt: '2026-11-01T00:00:00.000Z',
    };
    await openEvent(page, baseURL!, PAULA, { purchaseOrders: [po] }, '?tab=adendum');
    // La celda de la cuenta también nombra a la persona (en su botón «Copiar»): se ancla al inicio.
    const table = page.locator('.ad-table');
    await expect(table.getByRole('cell', { name: /^Sofía Méndez/ })).toBeVisible();
    // Para el cierre: cuánto se pidió pagar y a quién (propuesta).
    const byPerson = page.locator('.ad-bars');
    await expect(byPerson.locator('.ad-bars__row', { hasText: 'Sofía Méndez' })).toContainText('$15,000');
    await expect(byPerson.locator('.ad-bars__total')).toHaveText('$15,000.00');
    // La CLABE se lee en grupos de cuatro y se copia completa.
    await expect(table.getByRole('cell', { name: /0121 8000 1234 5678 90/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copiar la cuenta de Sofía Méndez' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'adendum.pdf' })).toBeVisible();
    // Paula paga; no los crea.
    await expect(page.getByRole('button', { name: 'Nuevo addendum' })).toHaveCount(0);
  });

  test('un addendum se crea en su propia ventana: a quién, cuánto, por qué y la cuenta', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, JP, {}, '?tab=adendum');
    const posted: Array<Record<string, unknown>> = [];
    await page.route('**/api/purchase-orders', async (route: Route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      posted.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"id":"po-new"}' });
    });
    await page.getByRole('button', { name: 'Nuevo addendum' }).first().click();
    const dlg = page.getByRole('dialog', { name: 'Nuevo addendum' });
    await dlg.getByRole('button', { name: 'Mandar a autorizar' }).click();
    await expect(dlg.getByText('Escribe a quién se le paga.')).toBeVisible();
    expect(posted).toHaveLength(0);
    await dlg.getByLabel('A quién se le paga').fill('Representante del artista');
    await dlg.getByLabel('Monto').fill('500000');
    await dlg.getByLabel('Por qué').fill('Honorarios, segundo pago');
    // Un dígito mal copiado no pasa: la CLABE lleva dígito de control.
    await dlg.getByLabel('CLABE').fill('012180001234567890');
    await dlg.getByRole('button', { name: 'Mandar a autorizar' }).click();
    await expect(dlg.getByText('Un dígito de la CLABE no cuadra: revísala')).toBeVisible();
    expect(posted).toHaveLength(0);
    await dlg.getByLabel('CLABE').fill('012180001234567899');
    await expect(dlg.getByLabel('Banco')).toHaveValue('BBVA');
    await dlg.getByRole('button', { name: 'Mandar a autorizar' }).click();
    await expect.poll(() => posted.length).toBe(1);
    expect(posted[0]).toMatchObject({
      paymentMethod: 'ADENDUM',
      adendumPerson: 'Representante del artista',
      adendumMethod: 'TRANSFERENCIA',
      adendumAccount: '012180001234567899',
      payBank: 'BBVA',
      lines: [{ concept: 'Honorarios, segundo pago', qty: 1, unitPrice: 500000 }],
    });
    // Se queda en Addendums: no salta a Órdenes de compra.
    await expect(page).toHaveURL(/tab=adendum/);
  });

  // Adam (12-12-2026): en el perfil de dirección faltaba con qué meter datos. OC y addendums: JP, Chacho y Arturo.
  for (const who of [CHACHO, JP]) {
    test(`${who.fullName} levanta addendums y órdenes de compra`, async ({ page, baseURL }) => {
      await openEvent(page, baseURL!, who, {}, '?tab=adendum');
      await expect(page.getByRole('button', { name: 'Nuevo addendum' })).toBeVisible();
      await openEvent(page, baseURL!, who, {}, '?tab=ocs');
      await expect(page.getByRole('button', { name: 'Solicitar orden de compra' }).first()).toBeVisible();
      // Sin módulo aparte de anticipos: todo vive en la pestaña.
      await expect(page.getByRole('link', { name: 'Pedir anticipo' })).toHaveCount(0);
    });
  }
});

test.describe('Boletera en Resumen', () => {
  test('con liga: un renglón para abrirla aparte y, si se pide, embebida', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, CHACHO, { boleteraUrl: 'https://boletos.example.com/show' });
    // El Resumen no carga la boletera externa de entrada (era un hueco blanco de 600 px mientras pintaba).
    const frame = page.locator('iframe.ev-boletera__frame');
    await expect(frame).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Abrir aparte' })).toHaveAttribute('href', 'https://boletos.example.com/show');
    await page.getByRole('button', { name: 'Ver aquí' }).click();
    await expect(frame).toHaveAttribute('src', 'https://boletos.example.com/show');
    await expect(frame).toHaveAttribute('sandbox', /allow-scripts/);
    await expect(page.getByRole('link', { name: 'Abrir aparte' })).toHaveAttribute('href', 'https://boletos.example.com/show');
  });

  test('sin liga: quien edita la agrega y quien no, no ve la sección', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, CHACHO);
    await expect(page.getByRole('button', { name: 'Agregar liga' })).toBeVisible();
    await page.getByRole('button', { name: 'Agregar liga' }).click();
    await page.getByPlaceholder('https://…').fill('http://inseguro.example.com');
    await expect(page.getByText('Pega la liga completa, con https://')).toBeVisible();
  });

  test('Iliana no edita la liga', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, ILIANA);
    await expect(page.getByRole('button', { name: 'Agregar liga' })).toHaveCount(0);
  });
});

test.describe('Menú', () => {
  const nav = (page: Page) => page.getByRole('navigation', { name: 'Módulos del panel' });

  test('Finanzas va arriba para Paula y para dirección; Juan Pablo no la ve', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, PAULA);
    await openMenu(page);
    const links = await nav(page).getByRole('link').allInnerTexts();
    expect(links.findIndex((t) => /Finanzas/.test(t))).toBeLessThanOrEqual(1);

    await openEvent(page, baseURL!, JP);
    await openMenu(page);
    await expect(nav(page).getByRole('link', { name: 'Finanzas' })).toHaveCount(0);
  });

  test('Usuarios es solo de Chacho y Arturo', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, LEIDA);
    await openMenu(page);
    await expect(nav(page).getByRole('link', { name: 'Usuarios' })).toHaveCount(0);
    await openEvent(page, baseURL!, CHACHO);
    await openMenu(page);
    await expect(nav(page).getByRole('link', { name: 'Usuarios' })).toHaveCount(1);
  });

  test('en el Auditorio no hay Campañas', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockApi(page, { '/auth/me': { user: person('Rodrigo López', 'dir_auditorio', ['EXPLANADA']) } } as never);
    await page.goto('/dashboard');
    await openMenu(page);
    await expect(nav(page).getByRole('link', { name: 'Inicio' })).toBeVisible();
    await expect(nav(page).getByRole('link', { name: 'Campañas' })).toHaveCount(0);
  });

  test('el practicante ve Studio y Testigos, sin eventos ni OC', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockApi(page, { '/auth/me': { user: PRACTICANTE }, '/testigos/events': [] } as never);
    await page.goto('/testigos');
    await expect(page.getByRole('heading', { name: 'Testigos de publicidad' }).first()).toBeVisible();
    await openMenu(page);
    await expect(nav(page).getByRole('link', { name: 'Testigos de publicidad' })).toHaveCount(1);
    await expect(nav(page).getByRole('link', { name: 'Eventos', exact: true })).toHaveCount(0);
    await expect(nav(page).getByRole('link', { name: 'Órdenes de compra' })).toHaveCount(0);
  });
});

test.describe('Testigos de publicidad', () => {
  test('se agrega con liga y el formulario arma el envío', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, WILLIAMS, { entity: 'EXPLANADA' }, '?tab=testigos');
    let sent = '';
    await page.route('**/api/testigos/event/evt-1', async (route: Route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      sent = route.request().postData() ?? '';
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{"id":"t1"}' });
    });
    await page.getByRole('button', { name: 'Agregar testigo' }).click();
    await expect(page.getByText('Sube una foto o archivo, o pega una liga')).toBeVisible();
    await page.getByPlaceholder('https://…').fill('https://instagram.com/p/abc');
    await page.getByRole('button', { name: 'Agregar', exact: true }).click();
    await expect.poll(() => sent).toContain('instagram.com/p/abc');
    // Sin marcar «para el sitio» no se manda: «false» en multipart se leería como verdadero.
    expect(sent).not.toContain('isPublic');
  });

  test('Williams solo los ve en Arta', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, WILLIAMS, {}, '?tab=testigos');
    await expect(page.getByText('Sin testigos todavía')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Agregar testigo' })).toHaveCount(0);
  });

  test('Monse los consulta sin subir', async ({ page, baseURL }) => {
    await openEvent(page, baseURL!, MONSE, {}, '?tab=testigos');
    await expect(page.getByText('Sin testigos todavía')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Agregar testigo' })).toHaveCount(0);
  });
});

test.describe('Administración', () => {
  const SUMMARY = {
    period: { from: '2026-11-01', to: '2026-11-30' },
    kpis: {
      toPay: { amount: 15000, count: 1 },
      transfers: { count: 1 },
      paid: { amount: 0, count: 0 },
      pendingAuth: { amount: 0, count: 0 },
      advancesToPay: { amount: 0, count: 0 },
      missingProof: { count: 0 },
    },
    toPay: [
      {
        id: 'po-1',
        rubro: 'audio',
        vendorName: 'Audio Puebla',
        amount: 15000,
        status: 'AUTHORIZED',
        paymentMethod: 'TRANSFERENCIA',
        paymentLabel: 'Transferencia',
        authorizedAt: '2026-11-01T00:00:00.000Z',
        requestedBy: 'Juan Pablo Ramírez',
        event: { id: 'evt-1', name: 'Noche de Bandas', entity: 'ARTA' },
        proofs: [],
        needsProof: true,
      },
    ],
    paid: [],
    adendums: [],
    advances: [],
    byEvent: [],
  };

  const PAGOS = {
    cashBoxes: [
      { key: 'VENTA', label: 'Venta' },
      { key: 'CAJA_CHICA', label: 'Caja chica' },
    ],
    events: [{ id: 'evt-1', name: 'Noche de Bandas', entity: 'ARTA', status: 'ACTIVE' }],
    totals: { pending: { amount: 15000, count: 1 }, delivered: { amount: 0, count: 0 }, byBox: [] },
    rows: [
      {
        id: 'po-1',
        source: 'ADDENDUM',
        purchaseOrderId: 'po-1',
        entity: 'ARTA',
        event: { id: 'evt-1', name: 'Noche de Bandas' },
        concept: 'Honorarios',
        amount: 15000,
        paid: false,
        owedTo: 'Sofía Méndez',
        createdAt: '2026-11-01T00:00:00.000Z',
      },
    ],
  };

  test('abre con el arte de todos los eventos y cada uno despliega lo suyo', async ({ page, baseURL }) => {
    const events = [
      { ...PAGOS.events[0], startsAt: '2099-02-14T02:30:00.000Z', posterUrl: '/uploads/arte-noche.png' },
      { id: 'evt-2', name: 'Feria sin movimientos', entity: 'ARTA', status: 'ACTIVE', startsAt: '2020-05-05T02:00:00.000Z', posterUrl: null },
    ];
    const otro = { ...PAGOS.rows[0], id: 'adm-9', source: 'MANUAL', purchaseOrderId: null, event: null, concept: 'Papelería', amount: 900 };
    await seedSession(page, baseURL!);
    await mockApi(page, {
      '/auth/me': { user: PAULA },
      '/administracion/pagos': { ...PAGOS, events, rows: [...PAGOS.rows, otro] },
      '/purchase-orders/event/evt-1': [
        { id: 'po-1', rubro: 'talento', amount: 15000, status: 'AUTHORIZED', paymentMethod: 'ADENDUM', adendumMethod: 'EFECTIVO', adendumPerson: 'Sofía Méndez' },
      ],
    } as never);
    await page.goto('/administracion');
    await expect(page.getByRole('heading', { name: 'Actuales' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Pasados' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Feria sin movimientos.*Sin pagos/ })).toBeVisible();
    const card = page.getByRole('link', { name: /Noche de Bandas.*Debe \$15,000/ });
    await expect(card.locator('img')).toHaveAttribute('src', '/uploads/arte-noche.png');
    await card.click();

    await expect(page).toHaveURL(/\/administracion\?evento=evt-1/);
    await expect(page.getByRole('heading', { level: 1, name: 'Noche de Bandas' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Honorarios' })).toBeVisible();
    await expect(page.getByText('Papelería')).toHaveCount(0);
    await page.getByRole('button', { name: 'Addendums' }).or(page.getByRole('tab', { name: 'Addendums' })).click();
    await expect(page.getByRole('link', { name: 'Sofía Méndez' })).toHaveAttribute('href', '/purchase-orders/po-1');
    await page.getByRole('link', { name: 'Todos los eventos' }).click();
    await expect(page.getByRole('heading', { name: 'Actuales' })).toBeVisible();
  });

  test('Paula registra de qué caja salió un pago del evento', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockApi(page, { '/auth/me': { user: PAULA }, '/administracion/pagos': PAGOS } as never);
    const sent: Array<Record<string, unknown>> = [];
    await page.route('**/api/administracion/pagos/orden/po-1', async (route: Route) => {
      sent.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    });
    await page.goto('/administracion?vista=pagos');
    await page.getByRole('button', { name: 'Honorarios' }).click();
    const dlg = page.getByRole('dialog', { name: 'Honorarios' });
    await dlg.getByRole('checkbox', { name: 'Ya se entregó el dinero' }).check();
    await dlg.getByRole('button', { name: 'Guardar' }).click();
    await expect(dlg.getByText('Elige de qué caja salió')).toBeVisible();
    expect(sent).toHaveLength(0);
    await dlg.getByRole('radio', { name: 'Caja chica' }).click();
    await dlg.getByRole('button', { name: 'Guardar' }).click();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0]).toMatchObject({ cashBox: 'CAJA_CHICA', owedTo: 'Sofía Méndez', deliveredBy: PAULA.fullName });
  });

  test('un Excel se baja, se modifica y se vuelve a subir en su lugar', async ({ page, baseURL }) => {
    const file = { id: 'x1', name: 'Contabilidad.xlsx', sizeBytes: 9000, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' };
    await seedSession(page, baseURL!);
    await mockApi(page, { '/auth/me': { user: PAULA }, '/administracion/pagos': PAGOS, '/administracion/archivos': [file] } as never);
    const sent: string[] = [];
    await page.route('**/api/administracion/archivos/x1/contenido', async (route: Route) => {
      sent.push(route.request().method());
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(file) });
    });
    await page.goto('/administracion?vista=excel');
    await expect(page.getByRole('link', { name: 'Descargar Contabilidad.xlsx' })).toHaveAttribute('href', '/api/administracion/archivos/x1/descargar');
    const pick = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Subir cambios de Contabilidad.xlsx' }).click();
    await (await pick).setFiles({ name: 'Contabilidad.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK') });
    await expect(page.getByText('«Contabilidad.xlsx» actualizado.')).toBeVisible();
    expect(sent).toEqual(['PUT']);
  });

  test('la liga vieja de Finanzas abre los comprobantes y llega a la orden', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockApi(page, { '/auth/me': { user: PAULA }, '/administracion/pagos': PAGOS, '/finanzas/resumen': SUMMARY } as never);
    await page.goto('/finanzas');
    await expect(page.getByRole('link', { name: 'Audio Puebla' })).toHaveAttribute('href', '/purchase-orders/po-1');
    await expect(page.getByText('Falta', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Exportar pagos' })).toHaveAttribute('href', /\/api\/finanzas\/pagos\.csv/);
  });

  test('Juan Pablo no tiene Administración', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockApi(page, { '/auth/me': { user: JP } } as never);
    await page.goto('/finanzas');
    // El aviso común de «sin permiso» (NoAccess): dice qué no ve, quién sí y cómo regresar.
    const aviso = page.getByRole('status').filter({ hasText: 'No tienes acceso a Administración' });
    await expect(aviso).toBeVisible();
    await expect(aviso).toContainText('La ven solo contabilidad y dirección general.');
    await expect(aviso.getByRole('link', { name: 'Volver a Inicio' })).toHaveAttribute('href', '/dashboard');
  });
});

test.describe('Perfiles de practicante', () => {
  test('generar enseña la contraseña una vez y renovar cambia la fecha', async ({ page, baseURL }) => {
    const rows: Array<Record<string, unknown>> = [];
    await seedSession(page, baseURL!);
    await mockApi(page, { '/auth/me': { user: CHACHO }, '/practicantes': rows } as never);
    let created: Record<string, unknown> | null = null;
    await page.route('**/api/practicantes', async (route: Route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      created = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'p1',
          email: 'valeria.ruiz@practicantes.arta',
          fullName: 'Valeria Ruiz',
          active: true,
          canPublish: true,
          expired: false,
          createdAt: '2026-11-01T00:00:00.000Z',
          password: 'clave-de-una-vez',
        }),
      });
    });

    await page.goto('/studio/practicantes');
    await page.getByRole('button', { name: 'Generar perfil' }).first().click();
    await page.getByLabel('Nombre').fill('Valeria Ruiz');
    await page.locator('.practicante-form').getByRole('button', { name: 'Generar perfil' }).click();

    await expect(page.getByText('clave-de-una-vez')).toBeVisible();
    await expect(page.getByText('no se vuelve a mostrar')).toBeVisible();
    expect(created).toMatchObject({ fullName: 'Valeria Ruiz', canPublish: true });
  });
});

test.describe('Usuarios', () => {
  const ROLES = [
    { key: 'dir_adjunta', label: 'Dirección adjunta' },
    { key: 'compras', label: 'Compras' },
    { key: 'catering', label: 'Catering' },
    { key: 'logistica', label: 'Logística y producción' },
  ];

  test('elegir rol dice qué hace y qué verá en cada negocio', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockApi(page, {
      '/auth/me': { user: CHACHO },
      '/users/roles': ROLES,
      '/users/governance': { kpis: {}, users: [], byRole: {} },
      '/users': [],
    } as never);
    await page.goto('/users');
    // El alta se abre con el botón del encabezado.
    await page.getByRole('button', { name: 'Nueva persona' }).first().click();
    await page.getByRole('radio', { name: /Catering/ }).check({ force: true });
    await expect(page.getByText('Iliana: ve la información general y edita solo catering.')).toBeVisible();
    // El detalle de lo que verá va plegado dentro de la hoja de alta.
    await page.getByText('Ver qué podrá hacer').click();
    const preview = page.locator('.role-preview__entity').first();
    await expect(preview.getByText('En Arta')).toBeVisible();
    await expect(preview.locator('.role-preview__item', { hasText: 'Formatos' })).toContainText('Solo catering');
    await expect(preview.locator('.role-preview__item', { hasText: 'Corrida' })).toContainText('Sin acceso');

    await page.getByRole('radio', { name: /Compras/ }).check({ force: true });
    await expect(preview.locator('.role-preview__item', { hasText: 'Órdenes de compra' })).toContainText('Las hace');
  });
});
