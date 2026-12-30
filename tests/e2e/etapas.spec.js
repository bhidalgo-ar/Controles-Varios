// etapas.spec.js — La lista por pre nómina, nómina y post nómina, y qué se lee al entrar a un control (D-219 y D-235).
// Datos 100% inventados.
import { test, expect } from '@playwright/test';
import { guardarCorridaPorEtapa } from './helpers/corridaPorEtapa.js';
import { abrirControl, abrirCorrida, abrirPlanilla } from './helpers/resultados.js';

const etapa = (page, id) => page.locator(`[data-etapa-tablero="${id}"]`);
const linea = (page, id) => page.locator(`.tablero__linea[data-abrir="${id}"]`);

async function abrir(page, opciones) {
  await page.goto('/');
  await abrirCorrida(page, await guardarCorridaPorEtapa(page, opciones));
}

test('cada etapa muestra los suyos, y la que no se corrió no aparece', async ({ page }) => {
  await abrir(page);
  await expect(etapa(page, 'post')).toHaveCount(0);
  await etapa(page, 'pre').click();
  await expect(linea(page, 'm4p_dotacion')).toBeVisible();
  await expect(linea(page, 'm4p_netos')).toHaveCount(0);
  // El que cerró no se pierde: está plegado al final de su etapa.
  await expect(linea(page, 'm4p_vencimientos')).toBeHidden();
  await page.locator('[data-pliegue="bien"] > summary').click();
  await expect(linea(page, 'm4p_vencimientos')).toBeVisible();

  await etapa(page, 'nomina').click();
  await expect(linea(page, 'm4p_netos')).toBeVisible();
  await expect(linea(page, 'm4p_dotacion')).toHaveCount(0);
});

test('adentro de un control el aviso se lee una vez y las notas van detrás del «?»', async ({ page }) => {
  await abrir(page);
  await abrirControl(page, 'm4p_aportes');
  const control = page.locator('#js-resultados');
  await expect(control.getByText('Corrió con menos')).toHaveCount(1);
  await expect(control.getByText('Regímenes especiales')).toBeHidden();
  await control.getByRole('button', { name: 'Qué compara' }).click();
  await control.getByText('Cómo se calculó').click();
  await expect(control.locator('.ayuda-notas li')).toHaveCount(6);
  await expect(control.getByText('Regímenes especiales')).toBeVisible();
});

test('al volver a la corrida, el control sigue abierto donde estaba', async ({ page }) => {
  await abrir(page, { conPost: true });
  const ficha = await abrirPlanilla(page, 'm4p_acreditacion');
  const url = page.url();
  await page.goto('/#/');
  await expect(page.locator('.home-table__row').first()).toBeVisible();
  await page.goto(url);
  await expect(ficha).toBeVisible();
});
