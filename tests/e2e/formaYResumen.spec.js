// formaYResumen.spec.js — El mapa, la radiografía y el resumen para pegar en la pantalla de resultados (D-138).
import { test, expect } from '@playwright/test';
import { guardarCorridaBrutos } from './helpers/corridaBrutos.js';
import { abrirEnElResumen } from './helpers/solapaResumen.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await abrirEnElResumen(page, await guardarCorridaBrutos(page));
  await expect(page.locator('.rsm-verdict__title')).toBeVisible();
});

test('el mapa y el gráfico siguen al motivo elegido', async ({ page }) => {
  const forma = page.locator('#js-hero .forma');
  await forma.locator('summary').click();
  await expect(forma.locator('.forma__mapa .forma__c')).toHaveCount(80);
  await expect(forma.locator('.forma__c--on')).toHaveCount(9);
  await expect(forma.locator('[data-lectura-mapa]')).toContainText('Están juntos: los 9 de');

  await page.locator('#js-hero .motivo').nth(1).click();
  await expect(forma.locator('.forma__c--on')).toHaveCount(4);
  await expect(forma.locator('[data-concepto][aria-pressed="true"]')).toHaveText('A cuenta de futuros aumentos');
  await expect(forma.locator('circle.forma__p--on')).toHaveCount(4);

  await page.locator('#js-hero .motivo').nth(3).click();
  await expect(forma.locator('.forma__c--on')).toHaveCount(2);
  await expect(forma.locator('[data-lectura-mapa]')).toHaveText('');
});

test('tocar un punto busca ese legajo en el Detalle', async ({ page }) => {
  await page.locator('#js-hero .forma summary').click();
  await page.locator('#js-hero circle[data-caso="1011"]').click();
  await expect(page.locator('#js-tab-detalle')).toBeVisible();
  await expect(page.locator('.tabs__panel:not([hidden]) .table-search__input')).toHaveValue(/1011/);
});

test('el resumen se copia tal cual, y no lleva legajos ni importes', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('.pegar summary').click();
  await page.getByRole('button', { name: 'Copiar el resumen' }).click();
  await expect(page.locator('.pegar [role="status"]')).toHaveText('Copiado.');
  const texto = await page.evaluate(() => navigator.clipboard.readText());
  expect(texto).toBe(['Club Atlético Banfield, noviembre 2026',
    'Brutos: 18 de 80 legajos con diferencia, por 3 motivos y 2 casos sueltos.',
    'Estado: en revisión, todavía no se libera.'].join('\n'));
});

test('marcar la corrida como revisada cambia el resumen', async ({ page }) => {
  await page.getByRole('button', { name: /Marcar como revisado/ }).first().click();
  await page.locator('.pegar summary').click();
  await expect(page.locator('.pegar__texto')).toContainText('Estado: revisada.');
});
