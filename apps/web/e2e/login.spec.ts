import { expect, test, type Route } from '@playwright/test';

import { TEST_USER, mockApi } from './support/mock-api';

/**
 * El login de ARTA tiene 2FA TOTP forzado por organización
 * (ver `apps/api/test/auth-2fa-enforcement.e2e-spec.ts`). Aquí se cubre el
 * lado web de ese contrato: paso 1 credenciales → paso 2 código → panel.
 */
test.describe('Login del panel', () => {
  test('el reto 2FA lleva al usuario hasta el dashboard', async ({ page }) => {
    let loginCalls = 0;
    let verifyCalls = 0;

    await mockApi(page, {
      '/auth/login': async (route: Route) => {
        loginCalls += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ requires2fa: true, challengeId: 'chal-e2e-1' }),
        });
      },
      '/auth/2fa/verify-login': async (route: Route) => {
        verifyCalls += 1;
        const payload = route.request().postDataJSON() as {
          challengeId?: string;
          code?: string;
        };
        expect(payload.challengeId).toBe('chal-e2e-1');
        expect(payload.code).toBe('123456');
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ user: TEST_USER }),
        });
      },
      '/auth/me': { user: TEST_USER },
    });

    await page.goto('/login');

    // `arta.localhost` resuelve a la entidad ARTA en lib/domains.ts.
    await expect(page.getByRole('heading', { name: 'Panel Arta Producciones' })).toBeVisible();

    await page.locator('input[name="email"]').fill('e2e@arta.test');
    await page.locator('input[name="password"]').fill('contrasena-e2e');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Verificación en dos pasos' })).toBeVisible();
    expect(loginCalls).toBe(1);

    await page.getByLabel('Código de verificación').fill('123456');
    await page.getByRole('button', { name: 'Confirmar', exact: true }).click();

    await page.waitForURL('**/dashboard');
    // Minuta 09-12-2026: el Inicio son tres accesos y un saludo corto.
    await expect(page.getByText('Hola, Ana. ¿Qué quieres hacer?')).toBeVisible();
    expect(verifyCalls).toBe(1);
  });

  test('credenciales inválidas muestran error y no salen de /login', async ({ page }) => {
    await mockApi(page, {
      '/auth/login': async (route: Route) => {
        await route.fulfill({
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Credenciales inválidas' }),
        });
      },
    });

    await page.goto('/login');
    await page.locator('input[name="email"]').fill('nadie@arta.test');
    await page.locator('input[name="password"]').fill('incorrecta');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();

    // `.form-error` desambigua del route announcer de Next, que también es role=alert.
    await expect(page.locator('.form-error[role="alert"]')).toHaveText(
      'El correo o la contraseña no coinciden. Si no la recuerdas, pide a dirección una nueva.',
    );
    await expect(page.locator('input[name="password"]')).toHaveAttribute('aria-invalid', 'true');
    expect(new URL(page.url()).pathname).toBe('/login');
  });

  test('si el servidor falla no culpa a la contraseña', async ({ page }) => {
    await mockApi(page, {
      '/auth/login': async (route: Route) => {
        await route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
      },
    });

    await page.goto('/login');
    await page.locator('input[name="email"]').fill('e2e@arta.test');
    await page.locator('input[name="password"]').fill('contrasena-e2e');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();

    await expect(page.locator('.form-error[role="alert"]')).toHaveText(
      'No pudimos conectar con el panel. Revisa tu internet e inténtalo otra vez.',
    );
    await expect(page.locator('input[name="password"]')).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('enviar vacío dice qué falta junto a cada campo, sin burbujas del navegador', async ({ page }) => {
    let calls = 0;
    await mockApi(page, {
      '/auth/login': async (route: Route) => {
        calls += 1;
        await route.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
      },
    });

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Panel Arta Producciones' })).toBeVisible();
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();

    await expect(page.getByText('Escribe tu correo.')).toBeVisible();
    await expect(page.getByText('Escribe tu contraseña.')).toBeVisible();
    await expect(page.locator('input[name="email"]')).toBeFocused();
    await page.locator('input[name="email"]').fill('e2e@arta.test');
    await page.locator('input[name="password"]').fill('123');
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByText('La contraseña tiene al menos 6 caracteres.')).toBeVisible();
    expect(calls).toBe(0);

    // «Mostrar» está junto al campo y no forma parte de su nombre.
    await expect(page.getByLabel('Contraseña', { exact: true })).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
    await expect(page.getByLabel('Contraseña', { exact: true })).toHaveAttribute('type', 'text');
  });
});
