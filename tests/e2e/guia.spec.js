// guia.spec.js — La Guía se abre encima de la pantalla y no molesta a la de atrás.
//
// Va contra un fixture que sirve Dexie desde node_modules, así corre también donde no
// llega el CDN. Los textos y los dibujos de cada control los mira tests/guide.test.js.

import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/e2e/fixtures/guia.html');
  await expect(page.locator('body')).toHaveAttribute('data-listo', '1');
});

test('abre en el control pedido, reproduce, pausa y salta de paso', async ({ page }) => {
  await page.click('#abrir-control');
  await expect(page.locator('.g-head h3')).toHaveText('Rendimiento vs Tabulado');
  const count = page.locator('.g-count');
  await expect(count).toHaveText(/^1 de /);
  await page.click('.g-cover');
  await expect(page.locator('.g-cover')).toBeHidden();
  await expect(page.locator('.g-ctl--main')).toHaveAttribute('aria-label', 'Pausar');
  await page.click('.g-ctl--main');
  await expect(page.locator('.g-ctl--main')).toHaveAttribute('aria-label', 'Reproducir');
  await page.locator('.g-steps button').nth(3).click();
  await expect(count).toHaveText(/^4 de /);
  await expect(page.locator('.g-steps .is-now')).toHaveCount(1);
});

test('las teclas adentro de la Guía no llegan a la pantalla de atrás, y Escape la cierra', async ({ page }) => {
  await page.click('#abrir-control');
  await page.locator('.g-ctl--main').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.g-count')).toHaveText(/^2 de /);
  await expect(page.locator('#teclas')).toHaveText('0');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog.guide')).toHaveCount(0);
  await expect(page.locator('#abrir-control')).toBeFocused();
});

test('busca en controles y en dudas, y muestra la respuesta', async ({ page }) => {
  await page.click('#abrir-lista');
  await page.fill('.g-search', 'sin comparar');
  await expect(page.locator('.g-item[data-faq="sin-comparar-y-sin-controlar"]')).toBeVisible();
  await page.click('.g-item[data-faq="sin-comparar-y-sin-controlar"]');
  await expect(page.locator('.g-answer p').first()).toBeVisible();
  await page.fill('.g-search', 'xyzzy');
  await expect(page.locator('.g-empty')).toBeVisible();
});
