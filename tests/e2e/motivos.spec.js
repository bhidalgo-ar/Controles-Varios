// motivos.spec.js — La planilla de un control junta las diferencias que se repiten (D-134).
import { test, expect } from '@playwright/test';
import { guardarCorridaBrutos } from './helpers/corridaBrutos.js';
import { abrirCorrida, abrirPlanilla } from './helpers/resultados.js';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await abrirCorrida(page, await guardarCorridaBrutos(page));
  await abrirPlanilla(page, 'brutos');
});

test('el bloque dice cuántos motivos hay y los ordena de mayor a menor', async ({ page }) => {
  await expect(page.locator('[data-zona="planilla"] .planilla__plegado > summary').first()).toHaveText('3 motivos y 2 casos sueltos');
  const motivos = page.locator('[data-motivos-control] .motivo');
  await expect(motivos).toHaveCount(4);
  await expect(motivos.nth(0)).toContainText('el Reporte trae 12,00 % más que el Tabulado');
  await expect(motivos.nth(1)).toContainText('el Reporte trae 45.000,00 más que el Tabulado');
  await expect(motivos.nth(2)).toContainText('el Reporte trae 8,33 % menos que el Tabulado');
  await expect(motivos.nth(3)).toContainText('Casos sueltos');
});

test('elegir un motivo muestra sus legajos con el total, y tocar uno lo busca en la planilla', async ({ page }) => {
  await page.locator('[data-motivos-control] .motivo').nth(1).click();
  const tabla = page.locator('[data-motivos-control] .motivos__tabla');
  await expect(tabla.locator('tbody tr')).toHaveCount(4);
  await expect(tabla.locator('tfoot')).toContainText('Total · 4 filas');
  await expect(tabla.locator('tfoot td').last()).toHaveText('-180.000,00');

  await tabla.getByRole('button', { name: '1021' }).click();
  await expect(page.locator('.planilla .tabs__panel:not([hidden]) .table-search__input')).toHaveValue(/1021/);
});
