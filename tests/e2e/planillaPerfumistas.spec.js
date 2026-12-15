// planillaPerfumistas.spec.js — La pantalla de la Planilla Sindicato Perfumistas (COTY)
//
// Fixture con datos inventados (tests/e2e/fixtures/planillaPerfumistas.html). Mira lo que
// no se afirma leyendo el código: que el Resumen diga cuántos legajos entran, liste los
// tres avisos y muestre los totales de control cerrando, que la Planilla tenga una fila
// por legajo ordenada por legajo, sin la fila de Viajantes, y que no haya errores en
// consola. El .xls se prueba en tests/planillaPerfumistasControl.test.js.

import { test, expect } from '@playwright/test';

async function abrir(page) {
  const errores = [];
  page.on('pageerror', e => errores.push(String(e.message)));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (/favicon/.test(m.location()?.url || '')) return;
    errores.push(m.text());
  });
  await page.goto('/tests/e2e/fixtures/planillaPerfumistas.html');
  return errores;
}

test('el Resumen cuenta los legajos, lista los avisos y cierra los totales', async ({ page }) => {
  const errores = await abrir(page);

  await expect(page.locator('.rb-verdict').first()).toContainText('Planilla Sindicato Perfumistas Noviembre 2026: 4 legajos');
  await expect(page.locator('.rb-tile')).toHaveCount(5);

  await expect(page.locator('.rb-issue')).toHaveCount(3);
  await expect(page.locator('.rb-issues')).toContainText('Cuota sobre el aguinaldo');
  await expect(page.locator('.rb-issues')).toContainText('2806');
  await expect(page.locator('.rb-issues')).toContainText('FALCIONI JULIO CESAR');

  // Cuota sindical de Perfumistas: 20 + 5 + 40 + 60; el 999 de Viajantes no entra.
  await expect(page.locator('.rb-checks')).toContainText('Cuota sindical (600000)');
  await expect(page.locator('.rb-checks')).toContainText('125,00');
  expect(await page.evaluate(() => window.__results.totales.cuotaSindical)).toBe(125);
  expect(errores).toEqual([]);
});

test('la Planilla: una fila por legajo, ordenada, y la categoría que falta queda vacía', async ({ page }) => {
  const errores = await abrir(page);
  await page.locator('[role="tab"]', { hasText: 'Planilla' }).first().click();

  const tabla = page.locator('table.rb-rubro:visible').first();
  await expect(tabla).toBeVisible();
  const filas = tabla.locator('tbody tr');
  await expect(filas).toHaveCount(4);
  const legajos = await filas.locator('td:first-child').allInnerTexts();
  expect(legajos.map(t => t.trim())).toEqual(['2', '3', '4', '7']);
  await expect(tabla).not.toContainText('LUCCHETTI');
  await expect(filas.nth(1)).toContainText('—');
  expect(errores).toEqual([]);
});
