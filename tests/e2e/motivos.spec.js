// motivos.spec.js — La pantalla de resultados junta las diferencias que se repiten (D-134).
import { test, expect } from '@playwright/test';
import { guardarCorridaBrutos } from './helpers/corridaBrutos.js';
import { abrirEnElResumen } from './helpers/solapaResumen.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await abrirEnElResumen(page, await guardarCorridaBrutos(page));
  await expect(page.locator('.rsm-verdict__title')).toBeVisible();
});

test('el veredicto dice cuántos motivos hay, y el bloque los ordena de mayor a menor', async ({ page }) => {
  await expect(page.locator('.rsm-verdict__subline')).toHaveText(
    '18 de 80 legajos con diferencia, pero son 3 motivos y 2 casos sueltos. El motivo más grande explica 9.');

  const motivos = page.locator('#js-hero .motivo');
  await expect(motivos).toHaveCount(4);
  await expect(motivos.nth(0)).toContainText('el Reporte trae 12,00 % más que el Tabulado');
  await expect(motivos.nth(1)).toContainText('el Reporte trae 45.000,00 más que el Tabulado');
  await expect(motivos.nth(2)).toContainText('el Reporte trae 8,33 % menos que el Tabulado');
  await expect(motivos.nth(3)).toContainText('Casos sueltos');
});

test('elegir un motivo muestra sus legajos con el total, y tocar uno lo busca en el Detalle', async ({ page }) => {
  await page.locator('#js-hero .motivo').nth(1).click();
  const tabla = page.locator('#js-hero .motivos__tabla');
  await expect(tabla.locator('tbody tr')).toHaveCount(4);
  await expect(tabla.locator('tfoot')).toContainText('Total · 4 filas');
  await expect(tabla.locator('tfoot td').last()).toHaveText('-180.000,00');

  await tabla.getByRole('button', { name: '1021' }).click();
  await expect(page.locator('#js-tab-detalle')).toBeVisible();
  await expect(page.locator('.tabs__panel:not([hidden]) .table-search__input')).toHaveValue(/1021/);
});

test('en el Detalle los motivos están arriba de las solapas del control', async ({ page }) => {
  await page.locator('[role="tab"]', { hasText: /^Detalle$/ }).first().click();
  await page.locator('.control-card__summary').click();
  const plegado = page.locator('.control-card__motivos');
  await expect(plegado.locator('> summary')).toHaveText('3 motivos y 2 casos sueltos');
  await plegado.locator('> summary').click();
  await expect(plegado.locator('.motivo')).toHaveCount(4);
});
