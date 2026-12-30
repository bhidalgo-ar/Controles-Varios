// formaYResumen.spec.js — El mapa y la radiografía de los motivos, y el texto para Teams (D-138 y D-235).
import { test, expect } from '@playwright/test';
import { guardarCorridaBrutos } from './helpers/corridaBrutos.js';
import { abrirCorrida, abrirPlanilla } from './helpers/resultados.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await abrirCorrida(page, await guardarCorridaBrutos(page));
});

test('el mapa y el gráfico siguen al motivo elegido', async ({ page }) => {
  await abrirPlanilla(page, 'brutos');
  const forma = page.locator('.planilla .forma');
  await forma.locator('summary').click();
  await expect(forma.locator('.forma__mapa .forma__c')).toHaveCount(80);
  await expect(forma.locator('.forma__c--on')).toHaveCount(9);
  await expect(forma.locator('[data-lectura-mapa]')).toContainText('Están juntos: los 9 de');

  await page.locator('.planilla .motivo').nth(1).click();
  await expect(forma.locator('.forma__c--on')).toHaveCount(4);
  await expect(forma.locator('[data-concepto][aria-pressed="true"]')).toHaveText('A cuenta de futuros aumentos');
  await expect(forma.locator('circle.forma__p--on')).toHaveCount(4);

  await page.locator('.planilla .motivo').nth(3).click();
  await expect(forma.locator('.forma__c--on')).toHaveCount(2);
  await expect(forma.locator('[data-lectura-mapa]')).toHaveText('');
});

test('tocar un punto busca ese legajo en la planilla', async ({ page }) => {
  await abrirPlanilla(page, 'brutos');
  await page.locator('.planilla .forma summary').click();
  await page.locator('.planilla circle[data-caso="1011"]').click();
  await expect(page.locator('.planilla .tabs__panel:not([hidden]) .table-search__input')).toHaveValue(/1011/);
});

/** Lo copia desde Exportar y devuelve lo que quedó copiado. */
async function copiar(page, context) {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('.app-header__primary').getByRole('button', { name: /Exportar/ }).first().click();
  await page.getByText('Texto para Teams').click();
  await expect(page.locator('body')).toContainText('Texto copiado. No lleva legajos, nombres ni importes.');
  return page.evaluate(() => navigator.clipboard.readText());
}

test('el texto para Teams se copia tal cual, y no lleva legajos ni importes', async ({ page, context }) => {
  expect(await copiar(page, context)).toBe(['Club Atlético Banfield, noviembre 2026',
    'Brutos: 18 de 80 legajos con diferencia, por 3 motivos y 2 casos sueltos.',
    'Estado: en revisión, todavía no se libera.'].join('\n'));
});

test('marcar la corrida como revisada cambia el texto para Teams', async ({ page, context }) => {
  await page.locator('.tablero [data-revisada]').click();
  await expect(page.locator('.tablero__veredicto')).toHaveText('Revisada');
  expect(await copiar(page, context)).toContain('Estado: revisada.');
});
