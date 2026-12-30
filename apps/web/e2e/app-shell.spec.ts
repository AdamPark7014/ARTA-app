import { expect, test } from '@playwright/test';

import { mockAuthenticatedApi, mockApi, seedSession, TEST_USER, openMenu } from './support/mock-api';

/**
 * Smoke del AppShell.
 *
 * Junta 2026-08-28: el menú deja de desglosar cada check. Solo lista Dashboard,
 * las cuatro entradas de eventos y la administración; las vistas de portafolio
 * (Corridas, Plantillas…) solo aparecen al buscar. Finanzas sí va arriba (01-11-2026).
 */
test.describe('App shell', () => {
  // El evento de prueba es del 20-09-2026: con el reloj real ya sería pasado.
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-09-15T12:00:00-06:00'));
  });

  test('sin sesión el middleware devuelve a /login conservando el destino', async ({ page }) => {
    await mockApi(page);

    await page.goto('/dashboard');

    const url = new URL(page.url());
    expect(url.pathname).toBe('/login');
    expect(url.searchParams.get('next')).toBe('/dashboard');
  });

  test('con sesión renderiza navegación, identidad y dashboard', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page);

    await page.goto('/dashboard');
    await openMenu(page);

    const nav = page.getByRole('navigation', { name: 'Módulos del panel' });
    await expect(nav).toBeVisible();
    // Minuta 09-12-2026: el menú queda en Inicio, Tareas, Calendario y la administración.
    await expect(nav.getByRole('link', { name: 'Inicio' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Tareas' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Calendario' })).toBeVisible();
    for (const gone of ['Finanzas', 'Nuevo evento', 'Eventos pasados', 'Órdenes de compra', 'Campañas', 'Boletera', 'Conexiones', 'Resúmenes', 'Chat']) {
      await expect(nav.getByRole('link', { name: gone, exact: true })).toHaveCount(0);
    }
    // Las herramientas transversales quedan fuera del menú por defecto.
    await expect(nav.getByRole('link', { name: 'Plantillas' })).toHaveCount(0);

    // Inicio: solo tres accesos.
    const accesos = page.getByRole('navigation', { name: 'Accesos' });
    await expect(accesos.getByRole('link', { name: /Crear evento/ })).toHaveAttribute('href', '/events/new');
    await expect(accesos.getByRole('link', { name: /Eventos actuales/ })).toHaveAttribute('href', '/events?scope=active');
    await expect(accesos.getByRole('link', { name: /Eventos pasados/ })).toHaveAttribute('href', '/events?scope=past');
    await expect(page.getByText('Hola, Ana. ¿Qué quieres hacer?')).toBeVisible();
    // El chat vive en una ventana flotante abajo; en el teléfono, en la barra inferior.
    const phone = (page.viewportSize()?.width ?? 1280) <= 768;
    await expect(phone ? page.locator('.bnav').getByRole('link', { name: /^Chat/ }) : page.getByRole('button', { name: /^Chat/ })).toBeVisible();
    await expect(page.getByText('Ana Robles').first()).toBeVisible();
  });

  test('el buscador del sidebar alcanza las vistas de portafolio ocultas', async ({
    page,
    baseURL,
    isMobile,
  }) => {
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page);

    await page.goto('/dashboard');
    const nav = page.getByRole('navigation', { name: 'Módulos del panel' });
    // En teléfono el menú es un cajón modal: mientras está abierto la barra de arriba queda inerte
    // (Safari lo respeta), así que ahí se busca con el cajón cerrado.
    if (!isMobile) {
      await openMenu(page);
      await expect(nav.getByRole('link', { name: 'Tareas', exact: true })).toBeVisible();
    }

    await page.getByLabel('Buscar en ARTA').fill('plantillas');

    const results = page.getByRole('listbox', { name: 'Resultados' });
    await expect(results.getByRole('option', { name: /Plantillas/ })).toBeVisible();
    // El menú no se mueve mientras se busca.
    if (!isMobile) await expect(nav.getByRole('link', { name: 'Tareas', exact: true })).toBeVisible();

    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/checklists/);
  });

  test('desde Inicio se llega a los eventos actuales, como boletera', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page);

    await page.goto('/dashboard');
    await page.getByRole('navigation', { name: 'Accesos' }).getByRole('link', { name: /Eventos actuales/ }).click();

    await page.waitForURL('**/events?scope=active');
    await expect(page.getByText('Noche de Bandas').first()).toBeVisible();
    await expect(page.getByText('Festival Explanada').first()).toBeVisible();
    // Adam, 12-12-2026: la hora de la función va junto a la fecha en cada tarjeta.
    await expect(page.locator('.cartel__time').first()).toHaveText(/· \d{2}:\d{2}$/);
  });

  test('un rol de convenios conserva Carpetas generales en el menú', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    // Leida / Marisol: su trabajo son carpetas y patrocinios, no la operación
    // del show. Si el menú les deja solo las cuatro entradas de eventos se
    // quedan sin su herramienta de todos los días.
    await mockAuthenticatedApi(page, {
      '/auth/me': {
        user: {
          ...TEST_USER,
          id: 'usr-e2e-conv',
          fullName: 'Leida Osorio',
          roleKey: 'convenios',
          permissions: ['checklist.edit', 'finance.view', 'campaign.view', 'folders.edit'],
        },
      },
    });

    await page.goto('/dashboard');
    await openMenu(page);

    const nav = page.getByRole('navigation', { name: 'Módulos del panel' });
    await expect(nav.getByRole('link', { name: 'Carpetas generales' })).toBeVisible();
    // Y sigue sin ver la administración, que no le toca
    await expect(nav.getByRole('link', { name: 'Usuarios' })).toHaveCount(0);
  });

  test('sin «Más herramientas»: el menú solo trae lo que la minuta conserva', async ({ page, baseURL, isMobile }) => {
    test.skip(isMobile, 'barra lateral de escritorio');
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page);

    await page.goto('/dashboard');
    await openMenu(page);

    const nav = page.getByRole('navigation', { name: 'Módulos del panel' });
    await expect(nav.getByRole('button', { name: /Más herramientas/ })).toHaveCount(0);
    for (const name of ['Hospedaje', 'Plantillas', 'Corridas', 'Notificaciones', 'Inventario de limpieza']) {
      await expect(nav.getByRole('link', { name })).toHaveCount(0);
    }
    // «Ver sitio» va al dominio principal, en otra pestaña (Adam, 12-12-2026).
    const ver = nav.getByRole('link', { name: 'Ver sitio Arta' });
    await expect(ver).toHaveAttribute('href', /^https:\/\/[^/]*artaproducciones\.com\/p\/arta$/);
    await expect(ver).toHaveAttribute('target', '_blank');
  });

  test('el menú lateral está siempre a la vista, marca dónde se está y se contrae a iconos', async ({
    page,
    baseURL,
    isMobile,
  }) => {
    test.skip(isMobile, 'en teléfono el menú es un cajón (mobile-shell.spec.ts)');
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page);

    await page.goto('/dashboard');

    const menu = page.getByRole('navigation', { name: 'Módulos del panel' });
    // Sin abrir nada: el menú ya está ahí, con Inicio encendido.
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('link', { name: 'Inicio' })).toHaveAttribute('aria-current', 'page');
    // Ya no hay barra en píldora ni «Más» arriba.
    await expect(page.getByRole('navigation', { name: 'Navegación rápida' })).toHaveCount(0);

    await menu.getByRole('link', { name: 'Tareas', exact: true }).click();
    await page.waitForURL('**/tasks');
    await expect(menu.getByRole('link', { name: 'Tareas', exact: true })).toHaveAttribute('aria-current', 'page');

    // Contraer: riel de iconos que se recuerda al volver.
    await page.getByRole('button', { name: 'Contraer el menú' }).click();
    await expect(page.locator('.shell')).toHaveClass(/shell--rail/);
    // El ancho se anima 0.2 s: se mide cuando termina.
    await expect.poll(async () => (await page.locator('#app-sidebar').boundingBox())!.width).toBeLessThan(100);
    await page.reload();
    await expect(page.locator('.shell')).toHaveClass(/shell--rail/);
    // «[» lo vuelve a abrir.
    await page.locator('body').press('[');
    await expect(page.locator('.shell')).not.toHaveClass(/shell--rail/);
  });

  test('las secciones del menú se pliegan como en el Finder, menos la de la pantalla abierta', async ({
    page,
    baseURL,
    isMobile,
  }) => {
    test.skip(isMobile, 'barra lateral de escritorio');
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page);
    await page.goto('/dashboard');

    const menu = page.getByRole('navigation', { name: 'Módulos del panel' });
    const control = menu.getByRole('button', { name: 'Admin' });
    await control.click();
    await expect(control).toHaveAttribute('aria-expanded', 'false');
    await expect(menu.getByRole('link', { name: 'Auditoría' })).toBeHidden();
    // Se recuerda al recargar.
    await page.reload();
    await expect(menu.getByRole('link', { name: 'Auditoría' })).toBeHidden();

    // La sección de la pantalla abierta no se esconde.
    await menu.getByRole('button', { name: 'Hoy' }).click();
    await expect(menu.getByRole('link', { name: 'Inicio' })).toBeVisible();
  });

  test('el botón «+» crea tarea o evento desde cualquier pantalla y «n» abre la tarea nueva', async ({
    page,
    baseURL,
  }) => {
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page);

    await page.goto('/dashboard');
    await page.getByRole('button', { name: 'Crear', exact: true }).click();
    const menu = page.getByRole('menu', { name: 'Crear' });
    await expect(menu.getByRole('menuitem', { name: /Crear evento/ })).toHaveAttribute('href', '/events/new');
    await expect(menu.getByRole('menuitem', { name: /Nueva tarea/ })).toHaveAttribute('href', '/tasks?nueva=1');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);

    await page.locator('#contenido').focus();
    await page.keyboard.press('n');
    await page.waitForURL('**/tasks?nueva=1');
  });

  test('«Eventos pasados» deja fuera los shows que aún no ocurren', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page);

    await page.goto('/events?scope=past');

    // Ambos fixtures tienen fecha futura y estatus abierto: el archivo va vacío.
    await expect(page.getByRole('heading', { name: 'Eventos pasados' }).first()).toBeVisible();
    await expect(page.getByText('Noche de Bandas')).toHaveCount(0);
  });

  test('el buscador encuentra eventos y personas sin acentos, y lleva a ellos', async ({ page, baseURL }) => {
    await seedSession(page, baseURL!);
    await mockAuthenticatedApi(page, {
      '/events': [
        { id: 'evt-a', name: 'Gira Sinfónica', venue: 'Auditorio Arema', startsAt: '2030-01-10T02:00:00.000Z', status: 'ACTIVE' },
        { id: 'evt-b', name: 'Noche de Bandas', venue: 'Teatro', startsAt: '2030-02-10T02:00:00.000Z', status: 'ACTIVE' },
      ],
      '/users/directory': [{ id: 'usr-beto', fullName: 'Beto Sandoval', title: 'Logística' }],
      // El chat abre el directo con `POST /chat/dm` y se queda en `?channel=<id>`.
      '/chat/dm': { id: 'dm-beto', kind: 'DIRECT', name: 'Beto Sandoval', isGroupDm: false },
    });
    await page.goto('/dashboard');

    const search = page.getByLabel('Buscar en ARTA');
    const results = page.getByRole('listbox', { name: 'Resultados' });

    // Antes de teclear: lo que viene.
    await search.click();
    await expect(results.getByText('Próximos eventos')).toBeVisible();
    await expect(results.getByRole('option', { name: /Noche de Bandas/ })).toBeVisible();

    await search.fill('sinfonica');
    await expect(results.getByRole('option', { name: /Gira Sinfónica/ })).toBeVisible();
    await expect(results.getByRole('option', { name: /Noche de Bandas/ })).toHaveCount(0);

    await search.fill('beto');
    await results.getByRole('option', { name: /Beto Sandoval/ }).click();
    // El chat solo abre un directo con `with=dm:<id>`; con el id pelón caía en «Elige una conversación».
    // Al llegar, pide el directo y se queda en su conversación.
    await expect(page).toHaveURL(/\/chat\?channel=dm-beto/);
  });
});
