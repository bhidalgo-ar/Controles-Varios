// parametrosVigencia.spec.js — «Parámetros con vigencia» dice dónde impacta cada parámetro y a qué legajos, y se responde uno por uno (D-243).
import { test, expect } from '@playwright/test';
import { guardarCorridaDeParametros } from './helpers/corridaDeParametros.js';

const casos = (page) => page.locator('.tablero__caso');
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.goto(await guardarCorridaDeParametros(page));
  await page.locator('.tablero__linea[data-abrir="m4p_parametros_vigencia"]').click();
  await expect(casos(page).first()).toBeVisible();
});

test('cada parámetro tiene su casilla y sus respuestas, y no hay una fila «Todos»', async ({ page }) => {
  await expect(casos(page)).toHaveCount(3);
  await expect(casos(page).locator('input[type="checkbox"]')).toHaveCount(3);
  await expect(page.locator('.casos__num', { hasText: 'Todos' })).toHaveCount(0);
  await casos(page).filter({ hasText: '649' }).getByRole('button', { name: 'Está bien' }).click();
  await expect(casos(page)).toHaveCount(2);
});

test('al abrirlo dice qué concepto lo usa, para qué, y los legajos con su nombre', async ({ page }) => {
  await page.locator('.casos__legajo', { hasText: '649' }).click();
  await expect(page.locator('.impacto tbody tr')).toContainText(['Tope de 4902 Gastos sepelio declarados']);
  await expect(page.locator('.impacto__legajos li')).toHaveText(['1001 SANGUINETTI JAVIER', '1002 ALBELLA GUSTAVO', '1003 FALCIONI JULIO CESAR']);
});
