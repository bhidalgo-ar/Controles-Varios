// desdeLaAnterior.spec.js — Al correr de nuevo el mismo mes: corregidos, siguen y nuevos (D-136).
import { test, expect } from '@playwright/test';
import { guardarCorridaBrutos } from './helpers/corridaBrutos.js';
import { abrirCorrida, cierre, planilla } from './helpers/resultados.js';

const SEGUNDA = { aumento: [], fijo: [20, 21, 22, 23], doceavo: [], suelto: [41, 63] };

test('la primera corrida del mes no muestra la comparación', async ({ page }) => {
  await page.goto('/');
  await abrirCorrida(page, await guardarCorridaBrutos(page));
  await expect(cierre(page)).toBeVisible();
  await expect(page.locator('.cambio')).toHaveCount(0);
});

test('la segunda dice quién se corrigió, quién sigue y quién es nuevo', async ({ page }) => {
  await page.goto('/');
  const primera = await guardarCorridaBrutos(page);
  await abrirCorrida(page, await guardarCorridaBrutos(page, { casos: SEGUNDA }));
  await page.locator('details', { hasText: 'Contra la corrida anterior' }).locator('> summary').click();
  const bloque = page.locator('.cambio');
  await expect(bloque.locator('.cambio__frase')).toContainText('Se corrigieron 13, siguen 5 y apareció 1 con una diferencia nueva. Quedan 6 para mirar.');
  await expect(bloque.locator('.cambio__lista').first()).toContainText('1063');
  await expect(bloque.locator('.cambio__mapa .cambio__c')).toHaveCount(80);
  await expect(bloque.locator('.cambio__mapa .cambio__c--corregidos')).toHaveCount(13);

  await bloque.locator('[data-corrida="anterior"]').click();
  await expect(bloque.locator('.cambio__mapa .cambio__c--siguen')).toHaveCount(18);
  await expect(bloque.locator('a.rsm-link')).toHaveAttribute('href', primera.slice(1));

  await bloque.locator('[data-abrir="corregidos"]').click();
  await expect(bloque.locator('.cambio__lista--corregidos .cambio__caso')).toHaveCount(13);

  await bloque.locator('[data-caso="1063"]').click();
  await expect(planilla(page, 'brutos').locator('.table-search__input')).toHaveValue(/1063/);
});
