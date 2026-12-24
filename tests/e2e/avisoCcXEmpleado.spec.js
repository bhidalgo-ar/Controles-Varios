// avisoCcXEmpleado.spec.js — El casillero de CC x Empleado avisa ANTES de ejecutar.
//
// Rendimiento vs Asiento reparte los centros "por persona" (Directores, centro
// 13) con el listado de CC x Empleado. El casillero decía "opcional" y el
// analista se enteraba recién en los resultados, con el centro entero como
// "sólo en CONTA". Lo que cubre este test y los unitarios no: que el renglón
// del Paso 2 muestre el aviso, y que se vaya solo si el analista saca el centro
// de la lista (ahí el listado vuelve a ser opcional de verdad).

import { test, expect } from '@playwright/test';
import { desdeElMenu } from './helpers/desdeElMenu.js';

test('con un centro por persona, el casillero de CC x Empleado avisa que hace falta', async ({ page }) => {
  await page.goto('/');
  await page.locator('#js-first-client-btn, #js-new-client-btn').first().click();
  await page.fill('#js-client-name', 'Banfield Aviso E2E');
  await page.locator('details', { has: page.locator('#js-client-code') }).locator('summary').click();
  await page.fill('#js-client-code', 'MARVAL');
  await page.click('#js-confirm-create');
  await desdeElMenu(page, 'Banfield Aviso E2E', '.js-run-btn');

  await page.locator('#js-control-rows [data-ctrl="rend_vs_asiento"]').click();
  await page.getByRole('button', { name: /Siguiente/ }).first().click();

  const row = page.locator('.optional-row', { hasText: 'CC x Empleado' });
  await expect(row).toBeVisible();
  await expect(row).toHaveClass(/optional-row--warn/);
  await expect(row).toContainText('hace falta');
  await expect(row).toContainText('El centro 13 se reparte persona por persona');
  await expect(row).toContainText('sólo los legajos de ese centro');

  // Sin centros por persona el listado es opcional de verdad: vuelve la frase de siempre.
  const porPersona = page.locator('[data-rva-por-persona]');
  await porPersona.fill('');
  await porPersona.dispatchEvent('change');
  await expect(row).not.toHaveClass(/optional-row--warn/);
  await expect(row).toContainText('opcional');
  await expect(row).toContainText('sale del asiento contable');
});
